import { p256 } from '@noble/curves/p256';
import { sha256 } from '@noble/hashes/sha2';
import { randomBytes } from '@noble/hashes/utils';
import type { PollarApiClient } from '../api/client';
import { isRecord, stringField } from '../api/error-fields';
import { base64urlEncode } from '../lib/base64url';
import type {
  CosignDevicesContent,
  CosignRelayContent,
  CosignRelayPath,
  PasskeyRegistration,
  RecoveryPasskeyCeremony,
  RecoveryState,
} from '../types';
import { PollarApiError } from '../types';
import { apiError, content } from './api-content';
import { bytesToHex, encodeStamp } from './encoding';

/**
 * The ways back into a co-signed or self-custody wallet without this device, and the export of
 * its key. A wallet signs nothing but its own setup until one exists (sdk-api
 * answers SDK_WALLET_RECOVERY_REQUIRED). Three methods count: a passkey, a
 * second device, and an email confirmed with an OTP code.
 *
 * OTP codes go through the signing provider's auth proxy, straight from the device: Pollar
 * never sees the code. A passkey ceremony is injected by the runtime layer
 * (`@pollar/react` uses the browser's), since core never touches
 * `navigator.credentials` itself.
 */

const AUTH_PROXY_URL = 'https://authproxy.turnkey.com';
/**
 * The wait between two codes to the same address. The signing provider caps the codes it
 * sends per address and answers 400 past that, for a window it does not state;
 * spacing the sends keeps a user who taps "send" again from reaching the cap.
 */
export const RECOVERY_CODE_COOLDOWN_MS = 60_000;
const OTP_CAP_MESSAGE = /max number of otps/i;
const OTP_INVALID_MESSAGE = /invalid otp code/i;
const API_KEY_CURVE = 'API_KEY_CURVE_P256';
const SCHEME = 'SIGNATURE_SCHEME_TK_API_P256';

export interface CosignRecoveryDeps {
  api: PollarApiClient;
  /** The public half of this device's enrolled key. */
  publicKeyHex: () => Promise<string>;
  /** Forward a signing request this device stamps, through sdk-api. */
  relay: (path: CosignRelayPath, body: Record<string, unknown>) => Promise<CosignRelayContent>;
  /** Forward a body already stamped by another credential (a passkey, an OTP session), byte for byte. */
  relayStamped: (
    path: CosignRelayPath,
    body: string,
    stamp: string,
    stampHeader: 'X-Stamp' | 'X-Stamp-WebAuthn',
  ) => Promise<CosignRelayContent>;
  devices: () => Promise<CosignDevicesContent>;
  passkey?: RecoveryPasskeyCeremony;
  /** PollarClientConfig.fetch; the global `fetch` when unset. */
  fetch?: typeof fetch;
  /** The signing provider's crypto helpers, loaded on first use; overridable for tests. */
  signerCrypto?: () => Promise<SignerCrypto>;
  /** Asks the user before the recovery phrase is revealed; rejects when they decline. */
  confirmExport?: () => Promise<void>;
}

interface SignerCrypto {
  encryptOtpCodeToBundle: (code: string, targetBundle: string, publicKey: string) => Promise<string>;
  decryptExportBundle: (params: {
    exportBundle: string;
    embeddedKey: string;
    organizationId: string;
    returnMnemonic: boolean;
  }) => Promise<string>;
}

const loadSignerCrypto = async (): Promise<SignerCrypto> => (await import('@turnkey/crypto')) as unknown as SignerCrypto;

/**
 * A throwaway P-256 key: the session an OTP login opens, or the target an export is encrypted to. The private half
 * stays in bytes so {@link discard} can overwrite it; a string would stay in memory until collected.
 */
interface EphemeralKey {
  privateKey: Uint8Array;
  publicKeyHex: string;
  publicKeyUncompressedHex: string;
}

function ephemeralKey(): EphemeralKey {
  const privateKey = p256.utils.randomPrivateKey();
  return {
    privateKey,
    publicKeyHex: bytesToHex(p256.getPublicKey(privateKey, true)),
    publicKeyUncompressedHex: bytesToHex(p256.getPublicKey(privateKey, false)),
  };
}

function discard(key: EphemeralKey): void {
  key.privateKey.fill(0);
}

/** ECDSA P-256 over SHA-256 of the UTF-8 message: `r || s` hex, or the `X-Stamp` an API key makes. */
function signRaw(key: EphemeralKey, message: string): string {
  return p256.sign(sha256(new TextEncoder().encode(message)), key.privateKey).toCompactHex();
}
function stampWith(key: EphemeralKey, body: string): string {
  const der = p256.sign(sha256(new TextEncoder().encode(body)), key.privateKey).toDERHex();
  return encodeStamp({ publicKey: key.publicKeyHex, scheme: SCHEME, signature: der });
}

/** The claims of an Auth Proxy verification token (a JWT): its id and the key it is bound to. */
function verificationClaims(token: string): { id: string; publicKey: string } {
  const payload = token.split('.')[1];
  if (!payload) throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { reason: 'malformed verification token' });
  const json = atob(
    payload
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(payload.length / 4) * 4, '='),
  );
  const claims = JSON.parse(json) as { id?: unknown; public_key?: unknown };
  if (typeof claims.id !== 'string' || typeof claims.public_key !== 'string') {
    throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { reason: 'verification token without id or key' });
  }
  return { id: claims.id, publicKey: claims.public_key };
}

const TRANSPORTS: Record<string, string> = {
  usb: 'AUTHENTICATOR_TRANSPORT_USB',
  nfc: 'AUTHENTICATOR_TRANSPORT_NFC',
  ble: 'AUTHENTICATOR_TRANSPORT_BLE',
  internal: 'AUTHENTICATOR_TRANSPORT_INTERNAL',
  hybrid: 'AUTHENTICATOR_TRANSPORT_HYBRID',
};

/** The challenge a passkey signs for a signing request: the hex SHA-256 of the body, as bytes. */
export function webauthnChallenge(body: string): Uint8Array {
  return new TextEncoder().encode(bytesToHex(sha256(new TextEncoder().encode(body))));
}

function relayActivity(result: CosignRelayContent): Record<string, unknown> {
  const activity = isRecord(result.body) && isRecord(result.body.activity) ? result.body.activity : null;
  if (!activity || stringField(activity, 'status') !== 'ACTIVITY_STATUS_COMPLETED') {
    throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { status: result.status, body: result.body });
  }
  return activity;
}

export class CosignRecovery {
  private deps: CosignRecoveryDeps;
  /** The OTP an email flow is waiting a code for. */
  private otp: { otpId: string; targetBundle: string; email: string; purpose: 'confirm' | 'recover' } | null = null;
  /** A passkey the user created to sign in, until a wallet takes it as a recovery method. */
  private held: PasskeyRegistration | null = null;
  private registering: Promise<RecoveryState> | null = null;
  /** When each address (lowercased) may get its next code. */
  private nextCodeAt = new Map<string, number>();

  constructor(deps: CosignRecoveryDeps) {
    this.deps = deps;
  }

  /** Install the runtime's passkey ceremony when the client was built without one. */
  setDefaultPasskey(ceremony: RecoveryPasskeyCeremony): void {
    if (!this.deps.passkey) this.deps.passkey = ceremony;
  }

  /** Whether passkey methods can run here (the runtime gave a ceremony). */
  get passkeyAvailable(): boolean {
    return !!this.deps.passkey;
  }

  /** Whether the wallet can be recovered without this device, and the methods it has. */
  async status(): Promise<RecoveryState> {
    const state = await this.read();
    // A read that lands while the passkey is being added waits for it: answering
    // "no method" then would open the recovery modal for nothing.
    if (this.registering) return this.registering;
    if (!this.held || !state.required || !state.subOrgId || !state.endUserId) return state;
    this.registering = this.registerHeld(state.subOrgId, state.endUserId, state).finally(() => {
      this.registering = null;
    });
    return this.registering;
  }

  /**
   * Keep the passkey the user signs in with, so the next {@link status} that
   * finds a co-signed or self-custody wallet adds it as a way to recover it,
   * with no second prompt. It waits here because the wallet may not exist yet:
   * an app can create it on demand. `null` drops it.
   */
  holdPasskey(registration: PasskeyRegistration | null): void {
    this.held = registration;
  }

  private async read(): Promise<RecoveryState> {
    return content(await this.deps.api.GET('/cosign/recovery'), 'SDK_COSIGN_UPSTREAM_ERROR');
  }

  /** One attempt: if it fails the wallet still has no method, and the recovery modal asks for one. */
  private async registerHeld(subOrgId: string, endUserId: string, state: RecoveryState): Promise<RecoveryState> {
    const held = this.held;
    this.held = null;
    if (!held || state.passkeys.some((p) => p.credentialId === held.credentialId)) return state;
    try {
      await this.registerPasskey(subOrgId, endUserId, held, 'Passkey');
    } catch {
      return state;
    }
    return this.read();
  }

  private async registerPasskey(
    subOrgId: string,
    endUserId: string,
    passkey: PasskeyRegistration,
    name: string,
  ): Promise<void> {
    const { challenge, credentialId, clientDataJson, attestationObject } = passkey;
    const transports = passkey.transports.map((t) => TRANSPORTS[t]).filter((t): t is string => !!t);
    const result = await this.deps.relay('/public/v1/submit/create_authenticators', {
      type: 'ACTIVITY_TYPE_CREATE_AUTHENTICATORS_V2',
      timestampMs: String(Date.now()),
      organizationId: subOrgId,
      parameters: {
        userId: endUserId,
        authenticators: [
          {
            authenticatorName: name,
            challenge,
            attestation: { credentialId, clientDataJson, attestationObject, transports },
          },
        ],
      },
    });
    relayActivity(result);
  }

  private async requireWallet(): Promise<RecoveryState & { subOrgId: string; endUserId: string }> {
    const state = await this.status();
    if (!state.required || !state.subOrgId || !state.endUserId) {
      throw new PollarApiError('SDK_COSIGN_REQUEST_NOT_FOUND', { reason: 'this user has no co-signed wallet' });
    }
    return state as RecoveryState & { subOrgId: string; endUserId: string };
  }

  /** The ceremony the runtime gave, for the signer that asks for a passkey on each signature. */
  get ceremony(): RecoveryPasskeyCeremony | undefined {
    return this.deps.passkey;
  }

  private requirePasskey(): RecoveryPasskeyCeremony {
    if (!this.deps.passkey) {
      throw new PollarApiError('SDK_COSIGN_PASSKEY_UNAVAILABLE', {
        reason: 'no passkey ceremony configured on this client (PollarClientConfig.recoveryPasskey)',
      });
    }
    return this.deps.passkey;
  }

  // --- Passkey --------------------------------------------------------------

  /** Register a passkey (synced by the platform, iCloud or Google) as a way back in. */
  async addPasskey(options?: { name?: string }): Promise<RecoveryState> {
    const { subOrgId, endUserId } = await this.requireWallet();
    const challenge = base64urlEncode(randomBytes(32));
    const attestation = await this.requirePasskey().create({ challenge, userName: options?.name ?? 'Pollar wallet' });
    await this.registerPasskey(subOrgId, endUserId, { challenge, ...attestation }, options?.name ?? 'Passkey');
    return this.status();
  }

  async removePasskey(authenticatorId: string): Promise<RecoveryState> {
    const { subOrgId, endUserId } = await this.requireWallet();
    await this.deps
      .relay('/public/v1/submit/delete_authenticators', {
        type: 'ACTIVITY_TYPE_DELETE_AUTHENTICATORS',
        timestampMs: String(Date.now()),
        organizationId: subOrgId,
        parameters: { userId: endUserId, authenticatorIds: [authenticatorId] },
      })
      .then(relayActivity);
    return this.status();
  }

  /**
   * On a device that lost access: one of the user's passkeys adds this device's
   * key to their identity at the signing provider. The user is signed in to the app here, but this
   * device is not one of their credentials yet.
   */
  async recoverWithPasskey(): Promise<RecoveryState> {
    const { subOrgId, endUserId, passkeys } = await this.requireWallet();
    if (passkeys.length === 0)
      throw new PollarApiError('SDK_WALLET_RECOVERY_REQUIRED', { reason: 'no passkey to recover with' });
    const body = JSON.stringify(await this.addThisDeviceBody(subOrgId, endUserId, 'Recovered with a passkey'));
    const assertion = await this.requirePasskey().get({
      challenge: base64urlEncode(webauthnChallenge(body)),
      allowCredentials: passkeys.map((p) => p.credentialId),
    });
    const stamp = JSON.stringify({
      authenticatorData: assertion.authenticatorData,
      clientDataJson: assertion.clientDataJson,
      credentialId: assertion.credentialId,
      signature: assertion.signature,
    });
    await this.relayStamped('/public/v1/submit/create_api_keys', body, stamp, 'X-Stamp-WebAuthn');
    return this.status();
  }

  // --- Email OTP (the signing provider's auth proxy) ---------------------------------------

  private async authProxy<T>(configId: string, path: string, body: Record<string, unknown>): Promise<T> {
    const doFetch = this.deps.fetch ?? fetch;
    const res = await doFetch(`${AUTH_PROXY_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Auth-Proxy-Config-Id': configId },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json) {
      const message = stringField(json, 'message') ?? `The signing provider answered ${res.status}`;
      const code = OTP_CAP_MESSAGE.test(message)
        ? 'SDK_COSIGN_OTP_RATE_LIMITED'
        : OTP_INVALID_MESSAGE.test(message)
          ? 'SDK_COSIGN_OTP_INVALID'
          : res.status === 429
            ? 'RATE_LIMITED'
            : 'SDK_COSIGN_SIGNER_REJECTED';
      throw new PollarApiError(code, { signerStatus: res.status, message });
    }
    return json as T;
  }

  /** When `email` may get another code (epoch ms); 0 when it may now. */
  codeAvailableAt(email: string): number {
    const at = this.nextCodeAt.get(email.trim().toLowerCase()) ?? 0;
    return at > Date.now() ? at : 0;
  }

  private async sendCode(email: string, purpose: 'confirm' | 'recover'): Promise<void> {
    const key = email.trim().toLowerCase();
    const retryAt = this.codeAvailableAt(key);
    if (retryAt) throw new PollarApiError('SDK_COSIGN_OTP_RATE_LIMITED', { retryAt });
    const { authProxyConfigId } = await this.requireWallet();
    if (!authProxyConfigId) throw new PollarApiError('SDK_COSIGN_NOT_CONFIGURED', { reason: 'no Auth Proxy config' });
    try {
      const init = await this.authProxy<{ otpId: string; otpEncryptionTargetBundle: string }>(
        authProxyConfigId,
        '/v1/otp_init_v2',
        { otpType: 'OTP_TYPE_EMAIL', contact: email },
      );
      this.otp = { otpId: init.otpId, targetBundle: init.otpEncryptionTargetBundle, email, purpose };
      this.nextCodeAt.set(key, Date.now() + RECOVERY_CODE_COOLDOWN_MS);
    } catch (err) {
      if (err instanceof PollarApiError && err.code === 'SDK_COSIGN_OTP_RATE_LIMITED')
        this.nextCodeAt.set(key, Date.now() + RECOVERY_CODE_COOLDOWN_MS);
      throw err;
    }
  }

  /** Verify the code the signing provider emailed; the token is bound to `key`, which the caller holds. */
  private async verifyCode(code: string, key: EphemeralKey, purpose: 'confirm' | 'recover'): Promise<string> {
    const otp = this.otp;
    if (!otp || otp.purpose !== purpose)
      throw new PollarApiError('SDK_COSIGN_REQUEST_NOT_FOUND', { reason: 'no code was sent' });
    const { authProxyConfigId } = await this.requireWallet();
    const { encryptOtpCodeToBundle } = await (this.deps.signerCrypto ?? loadSignerCrypto)();
    const encryptedOtpBundle = await encryptOtpCodeToBundle(code, otp.targetBundle, key.publicKeyHex);
    const { verificationToken } = await this.authProxy<{ verificationToken: string }>(authProxyConfigId!, '/v1/otp_verify_v2', {
      otpId: otp.otpId,
      encryptedOtpBundle,
    });
    this.otp = null;
    return verificationToken;
  }

  /** Email a code to confirm `email` as a way back in; {@link confirmEmail} finishes it. */
  async startEmail(email: string): Promise<void> {
    await this.sendCode(email, 'confirm');
  }

  /** Confirm the email with the code the signing provider sent; it counts as a recovery method from now on. */
  async confirmEmail(code: string): Promise<RecoveryState> {
    const email = this.otp?.email;
    const { subOrgId, endUserId, email: current } = await this.requireWallet();
    const bound = ephemeralKey();
    let verificationToken: string;
    try {
      verificationToken = await this.verifyCode(code, bound, 'confirm');
    } finally {
      discard(bound);
    }
    const same = !!email && !!current.address && current.address.toLowerCase() === email.toLowerCase();
    if (same && current.verified) return this.status();
    const updateEmail = (parameters: Record<string, unknown>) =>
      this.deps
        .relay('/public/v1/submit/update_user_email', {
          type: 'ACTIVITY_TYPE_UPDATE_USER_EMAIL',
          timestampMs: String(Date.now()),
          organizationId: subOrgId,
          parameters: { userId: endUserId, ...parameters },
        })
        .then(relayActivity);
    // The wallet may already carry this address unconfirmed (the sign-in email it was
    // created with), and the signing provider refuses to set an email it already holds: it is
    // cleared first, then set with the code's token, which is what confirms it.
    if (same) await updateEmail({ userEmail: '' });
    try {
      await updateEmail({ userEmail: email, verificationToken });
    } catch (err) {
      // Cleared and not set: the wallet would be left with no address at all. The one it had goes back,
      // unconfirmed as it was, and the failure is the caller's to show.
      if (same) await updateEmail({ userEmail: current.address }).catch(() => undefined);
      throw err;
    }
    return this.status();
  }

  /** On a device that lost access: email a code to the address the user confirmed. */
  async startEmailRecovery(): Promise<void> {
    const { email } = await this.requireWallet();
    if (!email.address || !email.verified) {
      throw new PollarApiError('SDK_WALLET_RECOVERY_REQUIRED', { reason: 'no confirmed email to recover with' });
    }
    await this.sendCode(email.address, 'recover');
  }

  /**
   * Finish an email recovery: the code logs a short session at the signing provider in, and
   * that session adds this device's key to the user's identity at the signing provider.
   */
  async recoverWithEmailCode(code: string): Promise<RecoveryState> {
    const { subOrgId, endUserId, authProxyConfigId } = await this.requireWallet();
    const session = ephemeralKey();
    try {
      const verificationToken = await this.verifyCode(code, session, 'recover');
      const claims = verificationClaims(verificationToken);
      const message = JSON.stringify({
        login: { publicKey: session.publicKeyHex },
        tokenId: claims.id,
        type: 'USAGE_TYPE_LOGIN',
      });
      await this.authProxy(authProxyConfigId!, '/v1/otp_login_v2', {
        verificationToken,
        publicKey: session.publicKeyHex,
        organizationId: subOrgId,
        clientSignature: {
          publicKey: claims.publicKey,
          scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256',
          message,
          signature: signRaw(session, message),
        },
      });
      const body = JSON.stringify(await this.addThisDeviceBody(subOrgId, endUserId, 'Recovered by email'));
      await this.relayStamped('/public/v1/submit/create_api_keys', body, stampWith(session, body), 'X-Stamp');
    } finally {
      discard(session);
    }
    return this.status();
  }

  // --- Second device --------------------------------------------------------

  /** On the new device: ask one of the user's enrolled devices to add this one. */
  async requestDeviceEnrollment(label?: string): Promise<{ id: string; expiresAt: string }> {
    return content(
      await this.deps.api.POST('/cosign/devices/enrollments', {
        body: { publicKey: await this.deps.publicKeyHex(), ...(label ? { label } : {}) },
      }),
      'SDK_COSIGN_UPSTREAM_ERROR',
    );
  }

  /** On an enrolled device: add the device that asked to join, by its request id. */
  async approveDevice(enrollmentId: string): Promise<CosignDevicesContent> {
    const current = await this.deps.devices();
    const enrollment = current.enrollments.find((e) => e.id === enrollmentId);
    if (!enrollment || !current.subOrgId || !current.endUserId) {
      throw new PollarApiError('SDK_COSIGN_REQUEST_NOT_FOUND', { enrollmentId });
    }
    await this.deps
      .relay('/public/v1/submit/create_api_keys', {
        type: 'ACTIVITY_TYPE_CREATE_API_KEYS_V2',
        timestampMs: String(Date.now()),
        organizationId: current.subOrgId,
        parameters: {
          userId: current.endUserId,
          apiKeys: [
            { apiKeyName: enrollment.label ?? 'Second device', publicKey: enrollment.publicKey, curveType: API_KEY_CURVE },
          ],
        },
      })
      .then(relayActivity);
    return this.deps.devices();
  }

  async rejectDevice(enrollmentId: string): Promise<void> {
    const res = await this.deps.api.POST('/cosign/devices/enrollments/{id}/reject', { params: { path: { id: enrollmentId } } });
    if (res.error) throw apiError(res.error, 'SDK_COSIGN_REQUEST_NOT_FOUND', res.response?.status);
  }

  // --- Export ---------------------------------------------------------------

  /**
   * The wallet's recovery phrase, decrypted on this device. The signing provider encrypts it
   * to a key that exists only here for this call; nothing readable crosses
   * sdk-api. Whoever holds the phrase controls every account of the wallet, so
   * the user is asked first, whatever the confirmation policy: a decline throws
   * `SDK_CONFIRMATION_DECLINED`, and with nothing to show the prompt the call
   * throws `SDK_CONFIRMATION_UNAVAILABLE`.
   */
  async exportWallet(): Promise<string> {
    const { subOrgId, walletId } = await this.requireWallet();
    if (!walletId) throw new PollarApiError('SDK_COSIGN_REQUEST_NOT_FOUND', { reason: 'no wallet to export' });
    if (!this.deps.confirmExport) {
      throw new PollarApiError('SDK_CONFIRMATION_UNAVAILABLE', { details: 'nothing asks the user before the export' });
    }
    await this.deps.confirmExport();
    const target = ephemeralKey();
    try {
      const result = await this.deps.relay('/public/v1/submit/export_wallet', {
        type: 'ACTIVITY_TYPE_EXPORT_WALLET',
        timestampMs: String(Date.now()),
        organizationId: subOrgId,
        parameters: { walletId, targetPublicKey: target.publicKeyUncompressedHex },
      });
      const activity = relayActivity(result);
      const exportBundle = stringField(
        isRecord(activity.result) ? activity.result.exportWalletResult : undefined,
        'exportBundle',
      );
      if (!exportBundle) throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { reason: 'the export carried no bundle' });
      const { decryptExportBundle } = await (this.deps.signerCrypto ?? loadSignerCrypto)();
      return await decryptExportBundle({
        exportBundle,
        // The provider's helper takes the key as hex: it is a string only for this call.
        embeddedKey: bytesToHex(target.privateKey),
        organizationId: subOrgId,
        returnMnemonic: true,
      });
    } finally {
      discard(target);
    }
  }

  // --- Helpers --------------------------------------------------------------

  private async addThisDeviceBody(subOrgId: string, endUserId: string, name: string) {
    return {
      type: 'ACTIVITY_TYPE_CREATE_API_KEYS_V2',
      timestampMs: String(Date.now()),
      organizationId: subOrgId,
      parameters: {
        userId: endUserId,
        apiKeys: [{ apiKeyName: name, publicKey: await this.deps.publicKeyHex(), curveType: API_KEY_CURVE }],
      },
    };
  }

  private async relayStamped(
    path: CosignRelayPath,
    body: string,
    stamp: string,
    stampHeader: 'X-Stamp' | 'X-Stamp-WebAuthn',
  ): Promise<void> {
    relayActivity(await this.deps.relayStamped(path, body, stamp, stampHeader));
  }
}

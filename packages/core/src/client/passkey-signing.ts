import type { PollarApiClient } from '../api/client';
import { isRecord } from '../api/error-fields';
import { content } from '../cosign/api-content';
import { base64urlEncode } from '../lib/base64url';
import { webauthnChallenge } from '../cosign/recovery';
import { PollarApiError, type PasskeySigningState, type RecoveryPasskeyCeremony, type SignInMethodsState } from '../types';

/**
 * The requests a user who signs with a passkey may have to approve; sdk-api
 * holds the rule and says so per request. One missing here is refused by the
 * server (`SDK_PASSKEY_SIGNATURE_REQUIRED`), never let through.
 */
const APPROVABLE =
  /^\/v\d+\/(tx\/(build-sign-submit|sign|sign-and-send|sign-auth-entry)|stellar\/sep53\/sign|wallet\/(transfer|solana\/transfer|signer\/(build|submit))|solana\/program-calls|bridge\/transfers|cards\/funding|ramps\/orders|cosign\/(custody\/(migration|step)|relay)|auth\/(identities(\/[^/]+)?|passkeys\/signing))$/;
/** Asked for even while signing is off: it is what turns it on. */
const TURNS_ON = /^\/v\d+\/auth\/passkeys\/signing$/;
/** The relay carries many requests; only the wallet's export takes an approval, the rest check their own stamp. */
const RELAY = /^\/v\d+\/cosign\/relay$/;
const EXPORT_PATH = '/public/v1/submit/export_wallet';

interface PasskeySigningDeps {
  api: () => PollarApiClient;
  /** The runtime's passkey prompt (the one wallet recovery uses). */
  ceremony: () => RecoveryPasskeyCeremony | undefined;
  onChange: (state: SignInMethodsState | null) => void;
}

/** Signing with a passkey instead of a click: whether this user does, and the prompt itself. */
export class PasskeyApprover {
  private known: SignInMethodsState | null = null;
  private reading: Promise<SignInMethodsState | null> | null = null;

  constructor(private readonly deps: PasskeySigningDeps) {}

  /** Keep what an answer said, or forget it: the next signature then asks the server. */
  remember(state: SignInMethodsState | null): void {
    this.reading = null;
    if (state === this.known) return;
    this.known = state;
    this.deps.onChange(state);
  }

  /** Null when it cannot be read: the request goes out, and the server refuses it if it needed a passkey. */
  async signIn(): Promise<SignInMethodsState | null> {
    if (this.known) return this.known;
    if (!this.reading) {
      const reading = this.read().then((state) => {
        // A sign-out in the meantime dropped this read: its answer is about someone else.
        if (this.reading !== reading) return null;
        this.remember(state);
        return state;
      });
      this.reading = reading;
    }
    return this.reading;
  }

  async state(): Promise<PasskeySigningState | null> {
    return (await this.signIn())?.passkeySigning ?? null;
  }

  private async read(): Promise<SignInMethodsState | null> {
    try {
      const state = content(await this.deps.api().GET('/auth/identities'), 'SDK_IDENTITY_NOT_FOUND');
      // The interface renders from this: an answer of another shape counts as not read.
      return Array.isArray(state.methods) && isRecord(state.passkeySigning) ? state : null;
    } catch {
      return null;
    }
  }

  /** The `x-pollar-passkey` value for a request, or null when it needs none. Prompts the user. */
  async approve(method: string, url: string, body: string): Promise<string | null> {
    const path = new URL(url).pathname;
    if (!APPROVABLE.test(path) || (RELAY.test(path) && !body.includes(EXPORT_PATH))) return null;
    if (!TURNS_ON.test(path) && !(await this.state())?.active) return null;
    const res = await this.deps.api().POST('/auth/passkeys/approval', {
      body: { method: method === 'DELETE' ? 'DELETE' : 'POST', path, body },
    });
    const approval = content(res, 'SDK_PASSKEY_APPROVAL_INVALID');
    if (!approval.required || !approval.challenge) return null;
    const answer = await this.prompt(approval.challenge, approval.credentialIds);
    return base64urlEncode(new TextEncoder().encode(JSON.stringify({ approvalId: approval.approvalId, ...answer })));
  }

  /** The `X-Stamp-WebAuthn` value for a signing request, or null when this user signs with the device's key. */
  async stamp(body: string): Promise<string | null> {
    const state = await this.state();
    if (!state?.active) return null;
    return JSON.stringify(await this.prompt(base64urlEncode(webauthnChallenge(body)), state.credentialIds));
  }

  private async prompt(challenge: string, allowCredentials: string[]) {
    const ceremony = this.deps.ceremony();
    if (!ceremony) {
      throw new PollarApiError('SDK_COSIGN_PASSKEY_UNAVAILABLE', {
        reason: 'this user signs with a passkey and no ceremony is configured (PollarClientConfig.recoveryPasskey)',
      });
    }
    try {
      const { credentialId, authenticatorData, clientDataJson, signature } = await ceremony.get({
        challenge,
        allowCredentials,
        userVerification: 'required',
      });
      return { credentialId, authenticatorData, clientDataJson, signature };
    } catch (err) {
      // What a browser answers when the user closes the prompt, lets it time out, or has no such passkey here.
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'AbortError') {
        throw new PollarApiError('SDK_PASSKEY_CANCELLED', { reason: 'the passkey prompt was closed' });
      }
      throw err;
    }
  }
}

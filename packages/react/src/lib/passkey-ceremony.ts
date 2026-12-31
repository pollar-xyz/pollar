import type { PasskeyCeremony, PasskeySigner, RecoveryPasskeyCeremony } from '@pollar/core';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

// hex -> base64url, for passing the raw auth digest as the WebAuthn challenge.
function hexToBase64url(hex: string): string {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// WebAuthn user.id must be a base64url string in the JSON options. It is a
// per-credential opaque handle (the authenticator stores it for the account
// picker); the server identifies users by credentialId, not this.
function randomUserId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Browser passkey ceremony of the passkey sign-in.
 *
 * `mode` is set explicitly by the caller's button, so there's no ambiguous
 * autodetect:
 *   - `'login'`    -> `get()` only (returning user - the OS shows the account
 *                    picker for discoverable credentials on this domain). A
 *                    failure here is surfaced as-is; it never falls through to
 *                    registration, so cancelling the prompt can't accidentally
 *                    open a second account.
 *   - `'register'` -> `create()` only (a new account, or one more way into the
 *                    signed-in one).
 *
 * rpId = the current page's hostname (the customer app's domain), which is what
 * the passkey is bound to - the anti-phishing guarantee.
 */
export const browserPasskeyCeremony: PasskeyCeremony = async ({ challenge, mode }) => {
  const rpId = window.location.hostname;

  if (mode === 'login') {
    const response = await startAuthentication({
      optionsJSON: { challenge, rpId, userVerification: 'required' },
    });
    return { kind: 'login', response };
  }

  const userId = randomUserId();
  const response = await startRegistration({
    optionsJSON: {
      challenge,
      rp: { id: rpId, name: rpId },
      user: { id: userId, name: rpId, displayName: rpId },
      // ES256: the one algorithm the sign-in and the wallet's signing provider both take.
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      attestation: 'none',
      timeout: 60_000,
    },
  });
  return { kind: 'register', response };
};

/**
 * Browser passkey signer for smart-wallet transactions. Runs a WebAuthn `get()`
 * whose challenge is the raw auth digest (the on-chain verifier checks
 * clientDataJSON.challenge === base64url(digest)), and returns the public
 * assertion fields (base64url) for the server to assemble into the Soroban auth
 * entry. The secp256r1 key never leaves the device.
 */
export const browserPasskeySigner: PasskeySigner = async ({ credentialId, challenge }) => {
  const rpId = window.location.hostname;
  const { response } = await startAuthentication({
    optionsJSON: {
      challenge: hexToBase64url(challenge),
      rpId,
      allowCredentials: [{ id: credentialId, type: 'public-key' }],
      userVerification: 'required',
    },
  });
  // @simplewebauthn/browser returns these as base64url strings.
  return {
    authenticatorData: response.authenticatorData,
    clientDataJSON: response.clientDataJSON,
    signature: response.signature,
  };
};

/**
 * Browser passkey ceremonies for a co-signed or self-custody wallet's recovery: register a
 * passkey as a way back in, and sign a signing request with one to add a new
 * device. rpId is the page's hostname, like the smart-wallet ceremony, so a
 * passkey made on the app's domain recovers the wallet on that domain.
 * `challenge` arrives base64url already: for `get()` it is what the signing provider checks
 * (the hex SHA-256 of the request body).
 */
export const browserRecoveryPasskey: RecoveryPasskeyCeremony = {
  async create({ challenge, userName }) {
    const rpId = window.location.hostname;
    const response = await startRegistration({
      optionsJSON: {
        challenge,
        rp: { id: rpId, name: rpId },
        user: { id: randomUserId(), name: userName, displayName: userName },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
        attestation: 'none',
        timeout: 60_000,
      },
    });
    return {
      credentialId: response.id,
      clientDataJson: response.response.clientDataJSON,
      attestationObject: response.response.attestationObject,
      transports: response.response.transports ?? [],
    };
  },
  async get({ challenge, allowCredentials, userVerification }) {
    const rpId = window.location.hostname;
    const response = await startAuthentication({
      optionsJSON: {
        challenge,
        rpId,
        allowCredentials: allowCredentials.map((id) => ({ id, type: 'public-key' as const })),
        // A signature asks for 'required': sdk-api refuses one whose authenticator did not verify the
        // user. A recovery asks for nothing, or a passkey of a device with no screen lock could not recover.
        userVerification: userVerification ?? 'preferred',
      },
    });
    return {
      credentialId: response.id,
      authenticatorData: response.response.authenticatorData,
      clientDataJson: response.response.clientDataJSON,
      signature: response.response.signature,
    };
  },
};

// @ts-expect-error -- optional peer dep, not installed where the SDK is built; the app's bundler resolves it.
import { Passkey as NativePasskey } from 'react-native-passkey';
import { base64urlEncode } from '../lib/base64url';
import type { PasskeyCeremony, RecoveryPasskeyCeremony } from '../types';

/**
 * Passkeys on iOS and Android via
 * [`react-native-passkey`](https://github.com/f-23/react-native-passkey), an
 * optional peer dependency (3.x). It needs a development build: Expo Go has no
 * native module for it.
 *
 * Imported statically, and only from this entry, for the reason given in
 * `expo-secure-store.ts`.
 */

/** The parts of the library this uses. Every binary field is base64url, in and out. */
interface PasskeyModule {
  isSupported(): boolean;
  create(request: object): Promise<{
    id: string;
    response: { clientDataJSON: string; attestationObject: string; transports?: string[] };
  }>;
  get(request: object): Promise<{
    id: string;
    response: { authenticatorData: string; clientDataJSON: string; signature: string };
  }>;
}
const native = NativePasskey as PasskeyModule;

export interface NativePasskeyOptions {
  /**
   * The domain the passkeys belong to, such as `app.example.com`. It is one of the
   * app's allowed origins in the Pollar dashboard, and it publishes the files that
   * tie it to this app: `apple-app-site-association` (`webcredentials`) for iOS and
   * `assetlinks.json` (`get_login_creds`) for Android. A passkey made on a website
   * at that domain works in the app, and the other way round.
   */
  rpId: string;
  /** Shown by the system's prompt. The domain when unset. */
  name?: string;
}

/** The library rejects with `{ error, message }`; the SDK reads a closed prompt by its WebAuthn name. */
async function prompt<T>(ceremony: () => Promise<T>): Promise<T> {
  try {
    return await ceremony();
  } catch (err) {
    const { error, message } = (err ?? {}) as { error?: unknown; message?: unknown };
    const text = typeof message === 'string' ? message : String(err);
    const closed = error === 'UserCancelled' || error === 'NoCredentials' || error === 'TimedOut' || error === 'Aborted';
    throw Object.assign(new Error(text), { name: closed ? 'NotAllowedError' : typeof error === 'string' ? error : 'Error' });
  }
}

/**
 * The passkey ceremonies for `PollarClientConfig`: sign in, sign, and recover a
 * wallet with the device's fingerprint, face or PIN. Spread the result into the
 * config. On a device without passkeys (iOS under 15, Android under 9) it is
 * empty, and the SDK offers none.
 */
export function createNativePasskeys({ rpId, name = rpId }: NativePasskeyOptions): {
  passkey?: PasskeyCeremony;
  recoveryPasskey?: RecoveryPasskeyCeremony;
} {
  if (!native.isSupported()) return {};
  const create = (challenge: string, userName: string) =>
    prompt(() =>
      native.create({
        challenge,
        rp: { id: rpId, name },
        user: { id: base64urlEncode(crypto.getRandomValues(new Uint8Array(16))), name: userName, displayName: userName },
        // ES256: the one algorithm the sign-in and the wallet's signing provider both take.
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        attestation: 'none',
        timeout: 60_000,
      }),
    );
  return {
    passkey: async ({ challenge, mode }) =>
      mode === 'register'
        ? { kind: 'register', response: await create(challenge, name) }
        : {
            kind: 'login',
            response: await prompt(() => native.get({ challenge, rpId, userVerification: 'required' })),
          },
    recoveryPasskey: {
      create: async ({ challenge, userName }) => {
        const { id, response } = await create(challenge, userName);
        return {
          credentialId: id,
          clientDataJson: response.clientDataJSON,
          attestationObject: response.attestationObject,
          transports: response.transports ?? [],
        };
      },
      get: async ({ challenge, allowCredentials, userVerification }) => {
        const { id, response } = await prompt(() =>
          native.get({
            challenge,
            rpId,
            allowCredentials: allowCredentials.map((credential) => ({ id: credential, type: 'public-key' })),
            userVerification: userVerification ?? 'preferred',
          }),
        );
        return {
          credentialId: id,
          authenticatorData: response.authenticatorData,
          clientDataJson: response.clientDataJSON,
          signature: response.signature,
        };
      },
    },
  };
}

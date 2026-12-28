import type { PollarApiClient } from '../api/client';
import { content } from '../cosign/api-content';
import { PollarApiError, type PasskeyCeremony, type PasskeyRegistration, type SignInMethod } from '../types';
import { registrationOf } from './auth/passkeyFlow';

interface SignInMethodsDeps {
  api: PollarApiClient;
  /** Resolves once the stored session is restored; rejects without one. */
  requireSession: () => Promise<void>;
  passkey: () => PasskeyCeremony | null;
  /** The new passkey, for the wallet to take it as a recovery method too. */
  onPasskeyCreated: (registration: PasskeyRegistration | null) => void;
}

/**
 * The ways the signed-in user can sign in. Whatever they use, it is the same
 * account and the same wallets. Every change answers with the new list.
 */
export class SignInMethods {
  /** The email waiting for its code. */
  private emailSession: string | null = null;

  constructor(private readonly deps: SignInMethodsDeps) {}

  /** Whether this device can create a passkey (the runtime gave a ceremony). */
  get passkeyAvailable(): boolean {
    return !!this.deps.passkey();
  }

  async list(): Promise<SignInMethod[]> {
    await this.deps.requireSession();
    return content(await this.deps.api.GET('/auth/identities'), 'SDK_IDENTITY_NOT_FOUND').methods;
  }

  private async newSession(): Promise<string> {
    await this.deps.requireSession();
    return content(await this.deps.api.POST('/auth/session'), 'SESSION_CREATE_FAILED').clientSessionId;
  }

  /** Create a passkey on this device and add it to the account. */
  async addPasskey(): Promise<SignInMethod[]> {
    const ceremony = this.deps.passkey();
    if (!ceremony) {
      throw new PollarApiError('SDK_COSIGN_PASSKEY_UNAVAILABLE', {
        reason: 'no passkey ceremony configured on this client (PollarClientConfig.passkey)',
      });
    }
    const clientSessionId = await this.newSession();
    const { challenge } = content(
      await this.deps.api.POST('/auth/passkeys/challenge', { body: { clientSessionId } }),
      'PASSKEY_CHALLENGE_MISSING',
    );
    const { response } = await ceremony({ challenge, mode: 'register' });
    const { methods } = content(
      await this.deps.api.POST('/auth/identities/passkey', {
        body: { clientSessionId, response: response as { [key: string]: unknown } },
      }),
      'PASSKEY_VERIFICATION_FAILED',
    );
    this.deps.onPasskeyCreated(registrationOf(challenge, response));
    return methods;
  }

  /** Email a code to `email`; {@link confirmEmail} adds the address to the account. */
  async startEmail(email: string): Promise<void> {
    const clientSessionId = await this.newSession();
    content(await this.deps.api.POST('/auth/email', { body: { clientSessionId, email } }), 'EMAIL_SEND_FAILED');
    this.emailSession = clientSessionId;
  }

  async confirmEmail(code: string): Promise<SignInMethod[]> {
    const clientSessionId = this.emailSession;
    if (!clientSessionId) throw new PollarApiError('NO_READY_CLIENT_ID', { reason: 'no code was sent' });
    content(await this.deps.api.POST('/auth/email/verify-code', { body: { clientSessionId, code } }), 'INVALID_EMAIL_CODE');
    this.emailSession = null;
    return content(await this.deps.api.POST('/auth/identities', { body: { clientSessionId } }), 'SDK_IDENTITY_IN_USE').methods;
  }

  /** Remove one. The last way in is never removed (`SDK_LAST_SIGN_IN_METHOD`). */
  async remove(id: string): Promise<SignInMethod[]> {
    await this.deps.requireSession();
    return content(
      await this.deps.api.DELETE('/auth/identities/{identityId}', { params: { path: { identityId: id } } }),
      'SDK_IDENTITY_NOT_FOUND',
    ).methods;
  }
}

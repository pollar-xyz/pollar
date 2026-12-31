import type { PollarApiClient } from '../api/client';
import { content } from '../cosign/api-content';
import { PollarApiError, type PasskeyCeremony, type PasskeyRegistration, type SignInMethodsState } from '../types';
import { registrationOf } from './auth/passkeyFlow';

interface SignInMethodsDeps {
  api: PollarApiClient;
  /** Resolves once the stored session is restored; rejects without one. */
  requireSession: () => Promise<void>;
  passkey: () => PasskeyCeremony | null;
  /** Runs the provider's page and resolves with the session that proves the account; null when none opened. */
  proveProvider: (provider: 'google' | 'github') => Promise<string | null>;
  /** Every answer, so the next signature knows whether it takes a passkey. */
  onState: (state: SignInMethodsState) => void;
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

  async list(): Promise<SignInMethodsState> {
    await this.deps.requireSession();
    return this.seen(content(await this.deps.api.GET('/auth/identities'), 'SDK_IDENTITY_NOT_FOUND'));
  }

  private seen(state: SignInMethodsState): SignInMethodsState {
    this.deps.onState(state);
    return state;
  }

  private async newSession(): Promise<string> {
    await this.deps.requireSession();
    return content(await this.deps.api.POST('/auth/session'), 'SESSION_CREATE_FAILED').clientSessionId;
  }

  /**
   * Create a passkey on this device and add it to the account. With `signs` the
   * user confirms signatures with it too; if another passkey signs already, that
   * one is asked to approve this.
   */
  async addPasskey(options?: { signs?: boolean }): Promise<SignInMethodsState> {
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
    const state = content(
      await this.deps.api.POST('/auth/identities/passkey', {
        body: {
          clientSessionId,
          response: response as { [key: string]: unknown },
          ...(options?.signs ? { signs: true } : {}),
        },
      }),
      'PASSKEY_VERIFICATION_FAILED',
    );
    this.deps.onPasskeyCreated(registrationOf(challenge, response));
    return this.seen(state);
  }

  /** Confirm signatures with this passkey (a {@link SignInMethod} id) instead of a click. Asks for it. */
  async signWithPasskey(id: string): Promise<SignInMethodsState> {
    await this.deps.requireSession();
    const body = { enabled: true as const, identityId: id };
    return this.seen(content(await this.deps.api.POST('/auth/passkeys/signing', { body }), 'SDK_IDENTITY_NOT_FOUND'));
  }

  /** Back to a click. Asks for a passkey that signs. */
  async signWithClick(): Promise<SignInMethodsState> {
    await this.deps.requireSession();
    const body = { enabled: false as const };
    return this.seen(content(await this.deps.api.POST('/auth/passkeys/signing', { body }), 'SDK_PASSKEY_SIGNING_ENFORCED'));
  }

  /**
   * Back to a click for a user who lost the passkey: `code` is the one
   * {@link startEmail} sent to the email they sign in with.
   */
  async signWithClickByEmail(code: string): Promise<SignInMethodsState> {
    const clientSessionId = await this.provenEmail(code);
    const body = { enabled: false as const, clientSessionId };
    return this.seen(content(await this.deps.api.POST('/auth/passkeys/signing', { body }), 'NO_READY_CLIENT_ID'));
  }

  /** Email a code to `email`; {@link confirmEmail} adds the address to the account. */
  async startEmail(email: string): Promise<void> {
    const clientSessionId = await this.newSession();
    content(await this.deps.api.POST('/auth/email', { body: { clientSessionId, email } }), 'EMAIL_SEND_FAILED');
    this.emailSession = clientSessionId;
  }

  /** The client session of the emailed code, once the code is right. */
  private async provenEmail(code: string): Promise<string> {
    const clientSessionId = this.emailSession;
    if (!clientSessionId) throw new PollarApiError('NO_READY_CLIENT_ID', { reason: 'no code was sent' });
    content(await this.deps.api.POST('/auth/email/verify-code', { body: { clientSessionId, code } }), 'INVALID_EMAIL_CODE');
    this.emailSession = null;
    return clientSessionId;
  }

  async confirmEmail(code: string): Promise<SignInMethodsState> {
    const clientSessionId = await this.provenEmail(code);
    return this.seen(
      content(await this.deps.api.POST('/auth/identities', { body: { clientSessionId } }), 'SDK_IDENTITY_IN_USE'),
    );
  }

  /**
   * Add the user's Google or GitHub account. Call it from the user's own click: on
   * the web it opens the provider's page in a popup.
   */
  async addProvider(provider: 'google' | 'github'): Promise<SignInMethodsState> {
    // Not awaited before the popup: a browser opens one only within the click.
    const session = this.deps.requireSession();
    const [clientSessionId] = await Promise.all([this.deps.proveProvider(provider), session]);
    if (!clientSessionId) throw new PollarApiError('SESSION_CREATE_FAILED', { reason: 'the sign-in page did not open' });
    return this.seen(
      content(await this.deps.api.POST('/auth/identities', { body: { clientSessionId } }), 'SDK_IDENTITY_IN_USE'),
    );
  }

  /** Remove one. The last way in is never removed (`SDK_LAST_SIGN_IN_METHOD`). */
  async remove(id: string): Promise<SignInMethodsState> {
    await this.deps.requireSession();
    return this.seen(
      content(
        await this.deps.api.DELETE('/auth/identities/{identityId}', { params: { path: { identityId: id } } }),
        'SDK_IDENTITY_NOT_FOUND',
      ),
    );
  }
}

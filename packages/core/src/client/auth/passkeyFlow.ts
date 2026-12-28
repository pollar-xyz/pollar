import { AUTH_ERROR_CODES, type PasskeyMode, type PasskeyRegistration } from '../../types';
import { isRecord, stringField } from '../../api/error-fields';
import { authenticate } from './authenticate';
import { createAuthSession, FlowDeps } from './deps';
import { extractErrorCode, resolveAuthError } from './errorMessages';
import { logApiError } from './logging';

/**
 * What the wallet's signing provider needs of a `create()` answer to take the
 * same passkey as a way to recover the wallet, or null when the ceremony's
 * answer lacks it.
 */
export function registrationOf(challenge: string, answer: unknown): PasskeyRegistration | null {
  const response = isRecord(answer) ? answer.response : undefined;
  const credentialId = stringField(answer, 'id');
  const clientDataJson = stringField(response, 'clientDataJSON');
  const attestationObject = stringField(response, 'attestationObject');
  if (!credentialId || !clientDataJson || !attestationObject) return null;
  const transports = isRecord(response) && Array.isArray(response.transports) ? response.transports : [];
  return {
    challenge,
    credentialId,
    clientDataJson,
    attestationObject,
    transports: transports.filter((t): t is string => typeof t === 'string'),
  };
}

/**
 * Passkey (WebAuthn) sign-in. `mode` is the user's choice, never guessed:
 * `'login'` for a passkey they have, `'register'` for a new account.
 *
 * 1. Create the auth session.
 * 2. Ask the server for a challenge bound to that session.
 * 3. Run the device ceremony (injected `deps.passkey`) in `mode`.
 * 4. Post the result to the matching endpoint.
 * 5. Hand off to `authenticate()`, as any other login: that is where the
 *    wallets are created.
 */
export async function passkeyFlow(deps: FlowDeps, mode: PasskeyMode): Promise<void> {
  const { api, logger, signal, setAuthState, passkey } = deps;

  if (!passkey) {
    logger.error('[PollarClient:auth] passkey ceremony not configured');
    setAuthState({
      step: 'error',
      previousStep: 'creating_session',
      message: 'Passkey support is not configured',
      errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
    });
    return;
  }

  const clientSessionId = await createAuthSession(deps);
  if (!clientSessionId) return;

  try {
    const challengeBody = { clientSessionId };
    const { data: challengeData, error: challengeError } = await api.POST('/auth/passkeys/challenge', {
      body: challengeBody,
      signal,
    });
    const challenge = challengeData?.content?.challenge;
    if (!challengeData?.success || !challenge) {
      // HTTP-level errors are logged by the central middleware; only log the
      // 2xx-with-no-success case here.
      if (!challengeError) logApiError(logger, 'POST /auth/passkeys/challenge', { body: challengeBody, data: challengeData });
      return failPasskey(setAuthState, extractErrorCode(challengeError, challengeData), 'Failed to start passkey');
    }

    setAuthState({ step: 'creating_passkey' });
    const ceremony = await passkey({ challenge, mode });
    // openapi-fetch types the WebAuthn payload as a loose object; the browser
    // PublicKeyCredential JSON satisfies it.
    const body = { clientSessionId, response: ceremony.response as { [key: string]: unknown } };
    const path = ceremony.kind === 'register' ? '/auth/passkeys/register' : '/auth/passkeys/login';
    const { data, error } = await api.POST(path, { body, signal });
    if (!data?.success) {
      if (!error) logApiError(logger, `POST ${path}`, { body: { clientSessionId }, data });
      return failPasskey(setAuthState, extractErrorCode(error, data), 'Passkey authentication failed');
    }
    if (ceremony.kind === 'register') deps.onPasskeyCreated?.(registrationOf(challenge, ceremony.response));
  } catch (err) {
    // A cancel (cancelLogin / destroy / new login) aborts the signal -> the
    // WebAuthn/ceremony call rejects with an AbortError. Rethrow it so the flow's
    // handler maps it to `idle`, instead of mislabeling a user cancel as
    // PASSKEY_FAILED. (Mirrors walletFlow.)
    if ((err as { name?: string })?.name === 'AbortError') throw err;
    logApiError(logger, 'passkey ceremony', { error: err });
    return failPasskey(setAuthState, undefined, 'Passkey login failed');
  }

  await authenticate(clientSessionId, deps);
}

function failPasskey(setAuthState: FlowDeps['setAuthState'], code: string | undefined, fallbackMessage: string): void {
  const { message, errorCode } = resolveAuthError(code, fallbackMessage);
  setAuthState({ step: 'error', previousStep: 'creating_passkey', message, errorCode, ...(code ? { code } : {}) });
}

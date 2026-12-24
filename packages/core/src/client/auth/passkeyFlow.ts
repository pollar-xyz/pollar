import { AUTH_ERROR_CODES, PasskeyMode } from '../../types';
import { authenticate } from './authenticate';
import { createAuthSession, FlowDeps } from './deps';
import { extractErrorCode, resolveAuthError } from './errorMessages';
import { logApiError } from './logging';

/**
 * "Smart Wallet" auth via passkey (WebAuthn).
 *
 * `mode` is chosen by the caller's button: `'login'` for a returning user
 * (`/auth/passkey/login`) and `'register'` for a brand-new wallet
 * (`/auth/passkey/register`, which also deploys the C-address server-side).
 *
 * 1. Create the auth session.
 * 2. Ask the server for a challenge bound to that session.
 * 3. Run the device ceremony (injected `deps.passkey`) in `mode`.
 * 4. Post the result to the matching endpoint.
 * 5. Hand off to `authenticate()` for the READY -> `/auth/login` token exchange.
 */
export async function smartWalletFlow(deps: FlowDeps, mode: PasskeyMode): Promise<void> {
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
    // 1. Server challenge.
    const challengeBody = { clientSessionId };
    const { data: challengeData, error: challengeError } = await api.POST('/auth/passkey/challenge', {
      body: challengeBody,
      signal,
    });
    const challenge = challengeData?.content?.challenge;
    if (!challengeData?.success || !challenge) {
      // HTTP-level errors are logged by the central middleware; only log the
      // 2xx-with-no-success case here.
      if (!challengeError) logApiError(logger, 'POST /auth/passkey/challenge', { body: challengeBody, data: challengeData });
      return failPasskey(setAuthState, extractErrorCode(challengeError, challengeData), 'Failed to start passkey');
    }

    // 2. Device ceremony (Touch ID / biometric) - runtime-injected.
    setAuthState({ step: 'creating_passkey' });
    const ceremony = await passkey({ challenge, mode });
    // openapi-fetch types the WebAuthn payload as a loose object; the browser
    // PublicKeyCredential JSON satisfies it.
    const response = ceremony.response as { [key: string]: unknown };

    // 3. New user -> register (deploys the C-address); returning -> login.
    if (ceremony.kind === 'register') {
      setAuthState({ step: 'deploying_smart_account' });
      const body = { clientSessionId, response };
      const { data, error } = await api.POST('/auth/passkey/register', { body, signal });
      // Map the backend code (e.g. SPONSOR_NOT_FUNDED) to a friendly message
      // via the catalog; unknown codes keep the generic fallback.
      if (!data?.success) {
        if (!error) logApiError(logger, 'POST /auth/passkey/register', { body, data });
        return failPasskey(setAuthState, extractErrorCode(error, data), 'Passkey registration failed');
      }
    } else {
      const body = { clientSessionId, response };
      const { data, error } = await api.POST('/auth/passkey/login', { body, signal });
      if (!data?.success) {
        if (!error) logApiError(logger, 'POST /auth/passkey/login', { body, data });
        return failPasskey(setAuthState, extractErrorCode(error, data), 'Passkey authentication failed');
      }
    }
  } catch (err) {
    // A cancel (cancelLogin / destroy / new login) aborts the signal -> the
    // WebAuthn/ceremony call rejects with an AbortError. Rethrow it so the flow's
    // handler maps it to `idle`, instead of mislabeling a user cancel as
    // PASSKEY_FAILED. (Mirrors walletFlow.)
    if ((err as { name?: string })?.name === 'AbortError') throw err;
    logApiError(logger, 'passkey ceremony', { error: err });
    return failPasskey(setAuthState, undefined, 'Passkey login failed');
  }

  // 4. Session is READY -> exchange for DPoP-bound tokens.
  await authenticate(clientSessionId, deps);
}

function failPasskey(setAuthState: FlowDeps['setAuthState'], code: string | undefined, fallbackMessage: string): void {
  const { message, errorCode } = resolveAuthError(code, fallbackMessage);
  setAuthState({ step: 'error', previousStep: 'creating_passkey', message, errorCode, ...(code ? { code } : {}) });
}

import { computeJwkThumbprint } from '../../keys/thumbprint';
import { AUTH_ERROR_CODES } from '../../types';
import { isValidSession, pruneUnknownWallets } from '../session';
import { SessionStatusError, waitForSessionReady } from '../stream';
import { FlowDeps } from './deps';
import { authErrorMessage, extractErrorCode, resolveAuthError } from './errorMessages';
import { logApiError } from './logging';

export async function authenticate(clientSessionId: string, deps: FlowDeps, expectedWallet?: string): Promise<void> {
  const { api, logger, basePath, useStreaming, signal, setAuthState, storeSession, clearSession, loginTimeoutMs, fetch } = deps;

  setAuthState({ step: 'authenticating' });

  try {
    await waitForSessionReady({
      api,
      baseUrl: basePath,
      clientSessionId,
      check: (data) => data?.status === 'READY',
      useStreaming,
      signal,
      logger,
      fetch,
    });
  } catch (err) {
    // Terminal session-status condition (invalid / expired). Reset to an error
    // state and clear any partial session so the user can start a fresh login.
    // Other errors (AbortError from cancelLogin, etc.) bubble to the flow's
    // generic handler unchanged.
    if (err instanceof SessionStatusError) {
      // App-level terminal session status rides on a 2xx stream, so the central
      // HTTP middleware can't classify it - log it here.
      logApiError(logger, 'session status', { data: err });
      const { message, errorCode } =
        err.code === 'LOGIN_TIMEOUT'
          ? { message: 'Login timed out — please try again', errorCode: AUTH_ERROR_CODES.LOGIN_TIMEOUT }
          : err.code === 'EXPIRED_CLIENT_ID'
            ? { message: 'Login session expired — please try again', errorCode: AUTH_ERROR_CODES.SESSION_EXPIRED }
            : { message: 'Login session is no longer valid — please try again', errorCode: AUTH_ERROR_CODES.SESSION_INVALID };
      // Clear the partial session FIRST, then emit the error. clearSession emits
      // `idle`, so emitting the error AFTER makes it the final state a consumer
      // sees - otherwise the error (LOGIN_TIMEOUT / SESSION_EXPIRED / ...) is
      // immediately overwritten by idle and lost.
      await clearSession();
      setAuthState({ step: 'error', previousStep: 'authenticating', message, errorCode });
      return;
    }
    throw err;
  }

  // Pass `dpopJwk` so the server mints DPoP-bound tokens (`cnf.jkt`).
  const dpopJwk = await deps.getPublicJwk();
  // Thumbprint of the JWK we are about to bind - threaded into storeSession so
  // the persisted `dpopJkt` records the key the server actually bound, even if
  // the local key rotates between this bind and the store (see FlowDeps).
  // Best-effort: a thumbprint failure must not fail the login.
  const boundDpopJkt = await computeJwkThumbprint(dpopJwk).catch(() => undefined);
  // HTTP-level `error` is not handled here; the `else` branch below catches
  // both "request failed" (data === undefined) and "request OK but body
  // wasn't a valid session" via the same generic path.
  const devicePublicKey = await deps.getDevicePublicKey?.();
  const body = {
    clientSessionId,
    dpopJwk,
    ...(deps.deviceLabel ? { deviceLabel: deps.deviceLabel } : {}),
    ...(devicePublicKey ? { devicePublicKey } : {}),
  };
  // The login budget, not the client default: this call does the server-side
  // work the rest of the flow only waited for. The header is read and stripped
  // by the transport (see `makeRetryingFetch`), so it never reaches the server.
  const { data, error } = await api.POST('/auth/login', {
    body,
    signal,
    headers: { 'x-pollar-timeout-ms': String(loginTimeoutMs) },
  });

  // A login against a newer sdk-api can list wallets on a chain this build does
  // not know; they are dropped here, as on the read from storage, so the login
  // still succeeds with the wallets this build can use.
  pruneUnknownWallets(data?.content, logger);
  if (data?.code === 'SDK_LOGIN_SUCCESS' && isValidSession(data?.content, logger)) {
    // `isValidSession` doesn't validate the `data` (PII) subtree, so reach into
    // it defensively - a contract-drifted response missing `data`/`providers`
    // should surface as a clean wallet-mismatch error, not a raw TypeError.
    const sessionWallet = data.content.data?.providers?.wallet?.address;
    if (expectedWallet && sessionWallet !== expectedWallet) {
      // Clear first, then emit error (see the LOGIN_TIMEOUT branch above).
      await clearSession();
      setAuthState({
        step: 'error',
        previousStep: 'authenticating',
        message: 'Wallet mismatch: session wallet does not match connected wallet',
        errorCode: AUTH_ERROR_CODES.WALLET_AUTH_FAILED,
      });
      return;
    }
    // The login was cancelled (cancelLogin) or superseded by a newer attempt
    // (_newController) while POST /auth/login was in flight - its `signal` is now
    // aborted. Don't resurrect `authenticated` over the idle/new state. (The
    // intervening error/clearSession writes above are intentionally NOT guarded.)
    if (signal.aborted) return;
    await storeSession(data.content, boundDpopJkt);
  } else {
    if (!error) logApiError(logger, 'POST /auth/login', { body, data });
    // A code the catalog knows (an app out of credits, an overdue bill) gets its
    // message; anything else stays the generic session failure. The modals
    // re-translate the message from `code`.
    const code = extractErrorCode(error, data);
    const known = authErrorMessage(code, 'en')
      ? resolveAuthError(code, 'Failed to load session', 'en', AUTH_ERROR_CODES.AUTH_FAILED)
      : null;
    // Clear first, then emit error (see the LOGIN_TIMEOUT branch above).
    await clearSession();
    setAuthState({
      step: 'error',
      previousStep: 'authenticating',
      message: known?.message ?? 'Failed to load session',
      errorCode: known?.errorCode ?? AUTH_ERROR_CODES.AUTH_FAILED,
      ...(code ? { code } : {}),
    });
  }
}

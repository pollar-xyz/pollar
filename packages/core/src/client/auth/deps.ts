import { PollarApiClient } from '../../api/client';
import type { PublicEcJwk } from '../../keys/types';
import type { PollarLogger } from '../../lib/logger';
import { AUTH_ERROR_CODES, AuthState, PasskeyCeremony, PasskeyRegistration, PollarApplicationConfigContent } from '../../types';
import { WalletAdapter, WalletId } from '../../wallets';
import { logApiError } from './logging';
import { authErrorMessage, extractErrorCode } from './errorMessages';

export type FlowDeps = {
  api: PollarApiClient;
  /** Level-gated logger from the owning `PollarClient`. */
  logger: PollarLogger;
  /** API origin + version prefix (e.g. `https://sdk.api.pollar.xyz/v3`). Used to
   *  build the non-streaming status-poll URL on runtimes without fetch streaming. */
  basePath: string;
  /**
   * Stellar network passphrase for the app's network. Used to sign the SEP-10
   * wallet challenge transaction on the correct network (the backend builds the
   * challenge with the matching passphrase).
   */
  networkPassphrase: string;
  /**
   * Whether the runtime supports `fetch` response-body streaming (web). When
   * `true` the SDK consumes the SSE status stream; when `false` (React Native,
   * whose `fetch` exposes no `response.body.getReader()`) it polls the
   * non-streaming `/auth/session/status/{id}/poll` endpoint instead.
   */
  useStreaming: boolean;
  /**
   * Per-request budget for the final `POST /auth/login`, in ms.
   *
   * It is not the client's default: that call is the one place a login does real
   * server-side work (minting tokens, resolving the wallet, and - for an app on
   * the inline path - creating the account on-chain), so the 10s that protects
   * every other request would cut a login that is actually succeeding.
   */
  loginTimeoutMs: number;
  /** PollarClientConfig.fetch, for the status polling that goes out without the API client. */
  fetch?: typeof fetch | undefined;
  signal: AbortSignal;
  setAuthState: (state: AuthState) => void;
  /**
   * Persist the authenticated session. `boundDpopJkt` is the RFC 7638
   * thumbprint of the JWK the flow actually sent as `dpopJwk` to /auth/login -
   * i.e. the key the server bound the tokens to (`cnf.jkt`). Pass it so the
   * persisted `dpopJkt` records the BOUND key, not whatever key happens to be
   * loaded at store time (they differ if the key rotated mid-login).
   */
  storeSession: (session: PollarApplicationConfigContent, boundDpopJkt?: string) => void | Promise<void>;
  clearSession: () => void | Promise<void>;
  /** Persists the connected adapter (in memory + the stored wallet id) so a
   *  returning session restores it. Keyed by `adapter.type`. */
  storeWalletAdapter: (adapter: WalletAdapter, id: WalletId) => void | Promise<void>;
  /**
   * The passkey (WebAuthn) ceremony of the passkey sign-in, injected from the
   * client config. Undefined when the consumer didn't configure passkey support.
   */
  passkey?: PasskeyCeremony;
  /** The passkey a sign-up just created, for the wallet to take it as a recovery method. */
  onPasskeyCreated?: (registration: PasskeyRegistration | null) => void;
  /**
   * Returns the public JWK of the SDK's DPoP keypair. Auth
   * completion calls (`/auth/login`) pass it as `dpopJwk` so the server
   * can mint DPoP-bound tokens (`cnf.jkt`).
   */
  getPublicJwk: () => Promise<PublicEcJwk>;
  /**
   * Optional UI label persisted on the server-side refresh-token row so the
   * sessions UI can show "iPhone - Safari" instead of a raw user-agent.
   */
  deviceLabel?: string;
  /**
   * The co-signing device key (SEC1 compressed P-256, hex). Sent with the login
   * so a mainnet app in COSIGNED custody can register it as the user's root
   * credential when it creates their co-signed or self-custody wallet. `undefined` when the key
   * could not be produced; the login goes on without it.
   */
  getDevicePublicKey?: () => Promise<string | undefined>;
};

export async function createAuthSession(deps: FlowDeps): Promise<string | null> {
  const { api, logger, signal, setAuthState } = deps;

  setAuthState({ step: 'creating_session' });

  const { data, error } = await api.POST('/auth/session', { signal });

  if (error || !data?.success) {
    // HTTP-level errors are logged by the central middleware; only log the
    // 2xx-with-no-success case here.
    if (!error) logApiError(logger, 'POST /auth/session', { data });
    const code = extractErrorCode(error, data);
    const known = authErrorMessage(code, 'en');
    setAuthState({
      step: 'error',
      previousStep: 'creating_session',
      message: known ?? 'Failed to create session',
      errorCode: AUTH_ERROR_CODES.SESSION_CREATE_FAILED,
      ...(known && code ? { code } : {}),
    });
    return null;
  }

  return data.content.clientSessionId;
}

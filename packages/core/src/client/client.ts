import { EVM_CHAIN_INFO, type EvmChain, isEvmChain } from '../lib/evm-chains';
import { RampSigningRegistry, type RampSigningHandler, type RampWalletStep } from '../ramps/workflow';
import { assertRampChain } from '../ramps/chains';
import type {
  RampChain,
  RampDirection,
  RampOrder,
  RampOrderRequest,
  RampOrdersPage,
  RampOrdersQuery,
  RampQuoteRequest,
  RampQuotesResponse,
  RampRoutesResponse,
  RampWalletSetup,
  RampWalletSetupChain,
} from '../types';
import { createApiClient, fetchWithTimeout, isRetryableTransportError, PollarApiClient } from '../api/client';
import { claimDistributionRule, listDistributionRules } from '../api/endpoints/distribution';
import {
  buildSolanaSwap,
  getSolanaSwapConfig,
  getSwapConfig,
  getSwapStatus,
  getSwapTokens,
  quoteSolanaSwap,
  quoteSwap,
} from '../api/endpoints/swap';
import { callSolanaProgram, simulateSolanaProgramCall } from '../api/endpoints/solana';
import {
  buildChainEarn,
  buildEarnTx,
  getChainEarnOpportunities,
  getChainEarnPosition,
  getChainEarnProviders,
  getEarnOpportunities,
  getEarnPosition,
  getEarnProviders,
} from '../api/endpoints/earn';
import {
  createCardFunding,
  createCardHolder,
  getCardProviderRegistration,
  getCardRequirements,
  submitCardProviderRegistration,
  getCardBalance,
  getCardDepositAddresses,
  getCardFunding,
  getCardFundingRoutes,
  getCardHolder,
  getCardOccupations,
  getCardProviders,
  getCards,
  getCardSecrets,
  getCardSecretsPublicKey,
  getCardTransactions,
  issueCard,
  listCardFundings,
  submitCardFundingSignature,
  submitCardKyc,
} from '../api/endpoints/cards';
import { createCardSecretsSession, openCardSecrets } from '../lib/card-secrets';
import { serverNow, setServerClockOffset } from '../lib/server-clock';
import {
  createBridgeTransfer,
  getBridgeConfig,
  getBridgeTransfer,
  listBridgeTransfers,
  pollBridgeTransfer,
  quoteBridge,
  submitBridgeSignature,
} from '../api/endpoints/bridge';
import { getKycProviders, getKycStatus, pollKycDecision, pollKycStatus, resolveKyc, startKyc } from '../api/endpoints/kyc';
import {
  getAppRequirements,
  getProviderRegistration,
  getRegistryCheck,
  getRequirementForm,
  submitProviderRegistration,
  submitRegistryCheck,
  submitRequirementForm,
} from '../api/endpoints/requirements';
import {
  createRampOrder,
  getRampOrder,
  retryRampOrder,
  cancelRampOrder,
  checkRampOrder,
  setUpRampWallet,
  getRampRoutes,
  listRampOrders,
  pollRampOrder,
  quoteRamp,
  submitRampLegSignature,
} from '../api/endpoints/ramps';
import { buildProof } from '../dpop';
import { CosignManager } from '../cosign/manager';
import { type AppSignConfirmation, ConfirmationWindow, effectivePolicy, type UsdPrice, usdValueOf } from '../lib/confirmation';
import type {
  ConfirmationPolicy,
  ConfirmationRequest,
  CosignCustody,
  CosignRequest,
  CosignState,
  PendingConfirmation,
  RecoveryPasskeyCeremony,
  TxErrorPhase,
} from '../types';
import { isStaleCosignCopy } from '../cosign/stale';
import { defaultKeyManager } from '../keys/factory';
import type { KeyManager } from '../keys/types';
import { timeoutController } from '../lib/abort';
import { settleWithin, TIMED_OUT } from '../lib/settle-within';
import { hashApiKey } from '../lib/api-key-hash';
import { networkOfApiKey } from '../lib/api-key-network';
import { createLogger, type PollarLogger } from '../lib/logger';
import { redactBody, redactDeep } from '../lib/logging';
import { randomUUID } from '../lib/random-uuid';
import { parseRetryAfterMs, retryAfterDelayMs } from '../lib/retry-after';
import { onChainErrorCode } from '../lib/tx-error-messages';
import { toBaseUnits } from '../lib/units';
import { apiErrorFields, isRecord, responseErrorCode, stringField } from '../api/error-fields';
import { bytesToHex, hexToBytes } from '../cosign/encoding';
import { authEntryMismatch } from '../cosign/stellar-auth-entry';
import { base64ToBytes } from '../cosign/stellar-hash';
import { base64urlDecode, base64urlEncode } from '../lib/base64url';
import { createAuthEntrySigner } from '../stellar/auth-entry-signer';
import { authEntryTransfer, formatStroops, stellarAssetContractId } from '../stellar/auth-entry-value';
import { encodeStellarAddress, isAutoApprovableSetup, recognizedSignInRequest } from '../cosign/recognize';
import { StellarNetwork } from '../stellar/StellarClient';
import { defaultStorage } from '../storage/autodetect';
import type { OnStorageDegrade, Storage, StorageDegradeReason } from '../storage/types';
import {
  AUTH_ERROR_CODES,
  AuthProviderContext,
  AuthState,
  AuthUrlOpener,
  BuildOutcome,
  DistributionClaimBody,
  DistributionClaimContent,
  DistributionRule,
  SolanaApi,
  SolanaProgramCallParams,
  SolanaProgramInstruction,
  SolanaProgramSimulation,
  SolanaSwapQuote,
  SolanaSwapQuoteParams,
  SolanaSwapVenue,
  SolanaSwapOptions,
  SwapStatus,
  SolanaEarnOpportunity,
  SolanaEarnPosition,
  SolanaEarnTxParams,
  SolanaEarnProviderId,
  SwapQuote,
  SwapQuoteBody,
  SwapQuoteParams,
  SwapToken,
  SwapVenue,
  EarnProviderId,
  EarnOpportunity,
  EarnPosition,
  EarnPositionParams,
  EarnTxParams,
  CardBalance,
  CardDepositAddress,
  CardFunding,
  CardFundingChain,
  CardFundingOutcome,
  CardFundingRoute,
  BridgeConfig,
  BridgeQuote,
  BridgeQuoteParams,
  BridgeTransfer,
  CardHolder,
  CardInfo,
  CardKycInput,
  CardOccupation,
  CardProvider,
  CardProviderParams,
  CardProviderRegistration,
  CardProviderRegistrationSubmitted,
  CardRequirements,
  CardSecrets,
  CardTransactionsPage,
  EnabledAssetRecord,
  EnabledAssetsState,
  KycLevel,
  KycStartBody,
  KycStartResponse,
  KycStatus,
  KycStatusContent,
  AppRequirements,
  RequirementForm,
  RequirementFormAnswers,
  RequirementFormSubmitted,
  RegistryCheck,
  RegistryCheckEdit,
  RegistryCheckSubmitted,
  ProviderRegistration,
  ProviderRegistrationSubmitted,
  NetworkState,
  PasskeyCeremony,
  PasskeyMode,
  PasskeyRegistration,
  PasskeySigner,
  SignInMethodsState,
  PollarApplicationConfigContent,
  PollarAuthProvider,
  PollarClientConfig,
  PollarSupportContact,
  PollarFlowError,
  PollarLoginOptions,
  PollarPersistedSession,
  PollarPersistedWallet,
  PollarUserProfile,
  SessionInfo,
  SessionsState,
  Sep10Proof,
  Sep10SignParams,
  SignAuthEntryOutcome,
  SignOutcome,
  StellarMessageProof,
  StellarSepApi,
  SendPaymentParams,
  SubmitOutcome,
  TransactionState,
  TrustlineOutcome,
  TxBuildBody,
  TxBuildContent,
  TxBuildResponse,
  TxHistoryParams,
  TxHistoryState,
  TxSignAndSendBody,
  WalletAssetsContent,
  WalletBalanceContent,
  WalletBalanceRecord,
  WalletBalanceAnswer,
  WalletAssetsAnswer,
  WalletBalanceState,
  WalletChain,
  PollarApiError,
  WALLET_NOT_READY_CODE,
  WALLET_REQUIRED_CODE,
  WALLET_FAILED_REASON,
  WALLET_UNFUNDED_REASON,
  WalletInfo,
  WalletProvisioning,
} from '../types';
import { POLLAR_CORE_VERSION } from '../version';
import { defaultVisibilityProvider } from '../visibility/autodetect';
import type { VisibilityProvider } from '../visibility/types';
import { AlbedoAdapter, FreighterAdapter, WalletAdapter, WalletAdapterMeta, WalletId } from '../wallets';
import { authenticate } from './auth/authenticate';
import { createAuthSession } from './auth/deps';
import { resolveAuthError } from './auth/errorMessages';
import { initEmailSession, sendEmailCode, verifyAndAuthenticate } from './auth/emailFlow';
import { defaultWebOAuthOpener, loginOAuth, proveOAuth } from './auth/oauthFlow';
import { passkeyFlow } from './auth/passkeyFlow';
import { emailProvider, oauthProvider } from './auth/providers';
import { loginWithSolanaAdapter } from './auth/solanaWalletFlow';
import { loginWithAdapter, requestWalletChallenge } from './auth/walletFlow';
import { PasskeyApprover } from './passkey-signing';
import { SignInMethods } from './sign-in-methods';
import {
  dpopClockOffsetStorageKey,
  isWalletProvisioning,
  dpopNonceStorageKey,
  MAX_DPOP_CLOCK_OFFSET_SEC,
  MAX_DPOP_NONCE,
  readStorage,
  readWalletType,
  removeStorage,
  sessionStorageKey,
  writeStorage,
  writeWalletType,
} from './session';

const isBrowser = typeof window !== 'undefined' && typeof localStorage !== 'undefined';
/** React Native runtime: `navigator.product === 'ReactNative'` (set by the RN runtime). */
const isReactNative = typeof navigator !== 'undefined' && (navigator as { product?: string }).product === 'ReactNative';
/**
 * True wherever the SDK can persist state and do crypto - browser OR React
 * Native. False only in true server-side renders (Node/SSR) where there is no
 * client runtime. Gate runtime checks on this, not on `isBrowser` alone, which
 * treats RN (no `localStorage`) as server-side.
 */
const isClientRuntime = isBrowser || isReactNative;

/** How long the dashboard's confirmation setting and the USD prices are reused. */
const CONFIRMATION_DATA_TTL_MS = 60_000;

/**
 * How long the start waits on the app's own storage and key manager, step by
 * step. Each is an adapter over a native store (localStorage, IndexedDB, a
 * Keychain) that can stay silent, and `ready()` resolves only after them. The
 * two reads that only save a rejected first request wait the least; the
 * session read and the key manager, which decide whether the user is signed
 * in, wait longer.
 */
const OPTIONAL_READ_TIMEOUT_MS = 1_000;
const SESSION_READ_TIMEOUT_MS = 5_000;
const KEY_MANAGER_TIMEOUT_MS = 5_000;

type ConfirmationAnswer =
  | { ok: true }
  | { ok: false; code: 'SDK_CONFIRMATION_DECLINED' | 'SDK_CONFIRMATION_UNAVAILABLE'; details: string };

/** Which signing call a co-sign 202 belongs to, and what it was going to produce. */
type CosignSettleContext = (
  | { intent: 'sign'; phase: 'signing'; buildData?: TxBuildContent }
  | { intent: 'sign_and_send'; phase: 'signing-submitting' | 'building-signing-submitting'; buildData?: TxBuildContent }
) & {
  /**
   * Why the request is not what this call asked the server for, or null when it is. The device checks a payload
   * against its request; this ties the request to what the user confirmed, which the server never gets to restate.
   */
  expect?: (request: CosignRequest) => string | null;
};

const NOT_ASKED = 'the request to sign is not what was asked for';

/** The request signs these very bytes: the transaction the caller handed over. */
function sameStellarTransaction(unsignedXdr: string): (request: CosignRequest) => string | null {
  return (request) => {
    try {
      const asked = base64ToBytes(unsignedXdr);
      const requested = base64ToBytes(request.unsignedPayload);
      return asked.length === requested.length && asked.every((byte, i) => byte === requested[i]) ? null : NOT_ASKED;
    } catch {
      return NOT_ASKED;
    }
  };
}

/**
 * The request is of the kind this call opened. The device picks how it reads a payload by this label (a swap may
 * call a router it cannot read into, a program call any program the request names), so the label is the call's to
 * set, not the answer's.
 */
function operationIs(expected: string): (request: CosignRequest) => string | null {
  return (request) => (request.operation === expected ? null : NOT_ASKED);
}

/** A transfer off Stellar, in base units: the request names the destination and the amount the caller asked for. */
function sameTransfer(asked: { destination: string; amount: string }): (request: CosignRequest) => string | null {
  return (request) => {
    if (request.operation !== 'transfer') return NOT_ASKED;
    const details = (request.details ?? {}) as Record<string, unknown>;
    const destination = typeof details.destination === 'string' ? details.destination : '';
    // An EVM address reads the same in either case.
    const same = destination === asked.destination || destination.toLowerCase() === asked.destination.toLowerCase();
    return same && String(details.amount) === asked.amount ? null : NOT_ASKED;
  };
}

/** A swap sells the token and the amount of the quote the user confirmed, for the token of that quote. */
function sameSwap(asked: {
  inputMint: string;
  outputMint: string;
  inAmount: string;
}): (request: CosignRequest) => string | null {
  return (request) => {
    if (request.operation !== 'swap') return NOT_ASKED;
    const details = (request.details ?? {}) as Record<string, unknown>;
    return details.inputMint === asked.inputMint &&
      details.outputMint === asked.outputMint &&
      String(details.inAmount) === asked.inAmount
      ? null
      : NOT_ASKED;
  };
}

/** The request describes the payment the caller asked for: the device then holds the transaction to that description. */
function samePayment(asked: {
  destination: string;
  amount: string;
  asset?: unknown;
}): (request: CosignRequest) => string | null {
  return (request) => {
    const details = (request.details ?? {}) as Record<string, unknown>;
    if (details.destination !== asked.destination) return NOT_ASKED;
    if (typeof details.amount !== 'string' || Number(details.amount) !== Number(asked.amount)) return NOT_ASKED;
    const asset = asked.asset as { type?: string; code?: string; issuer?: string } | undefined;
    if (asset) {
      const label = asset.type === 'native' ? 'XLM' : `${asset.code}:${asset.issuer}`;
      if (details.asset !== label) return NOT_ASKED;
    }
    return null;
  };
}

/**
 * A card funding pays the amount the user confirmed. A Stellar payment states it as a decimal and a Solana transfer
 * in the base units of USDC; a request on any other chain is left to the device's own reading of the payload.
 */
function sameFundingAmount(amount: string): (request: CosignRequest) => string | null {
  return (request) => {
    const details = (request.details ?? {}) as Record<string, unknown>;
    if (request.network === 'STELLAR') {
      return typeof details.amount === 'string' && Number(details.amount) === Number(amount) ? null : NOT_ASKED;
    }
    if (request.network === 'SOLANA') {
      try {
        return String(details.amount) === toBaseUnits(amount, 6) ? null : NOT_ASKED;
      } catch {
        return NOT_ASKED;
      }
    }
    return null;
  };
}

/**
 * `x-pollar-sdk` - identifies this build to sdk-api, which records it per
 * application so a stale SDK is visible without asking its developer.
 *
 * Computed once: the runtime cannot change mid-process. `POLLAR_CORE_VERSION` is
 * `'dev'` on unbundled builds, which sdk-api's strict parser drops rather than
 * writing a junk row.
 */
const SDK_CLIENT_HEADER = `core/${POLLAR_CORE_VERSION} ${isReactNative ? 'rn' : isBrowser ? 'web' : 'node'}`;

/**
 * Live client count per API key, so we can warn on the duplicate-instance
 * footgun: two `PollarClient`s for the same key share one persisted session +
 * DPoP key and run independent refresh loops; the single-use refresh-token
 * rotation then trips server-side reuse-detection and logs all of them out.
 */
const liveClientsByApiKey = new Map<string, Map<PollarClient, () => void>>();

/**
 * Tell every OTHER live client in this document that `origin` dropped the
 * shared session row.
 *
 * The cross-document path is the `storage` event, which browsers deliberately
 * do not deliver to the document that wrote the change - so instances sitting
 * next to each other were the one blind spot. Notification is synchronous and
 * one-hop: the recipients' own clears find the row already gone, so
 * `_persistSession` reports no removal and they do not notify back.
 */
function notifySiblingClients(origin: PollarClient, apiKey: string, log: PollarLogger): void {
  const siblings = liveClientsByApiKey.get(apiKey);
  if (!siblings) return;
  for (const [client, notify] of siblings) {
    if (client === origin) continue;
    // Each sibling is isolated. This is a courtesy call made on behalf of OTHER
    // instances, so a failure inside one must not stop the rest from being told
    // and must never surface as a failure of the teardown that triggered it:
    // an unguarded throw here leaves the clearing client reporting
    // `authenticated` with its session row already gone, and `logout()` swallows
    // the error, so nothing points at the sibling that caused it.
    try {
      notify();
    } catch (err) {
      log.error('[PollarClient] A sibling client failed to handle the session clear', err);
    }
  }
}

/** Renew the access token this many seconds before its `exp` to absorb clock skew + signing latency. */
const REFRESH_SKEW_SECONDS = 60;

/** The `/auth/*` paths that act on a session and are authenticated by its token. */
const SESSION_AUTH_PATH =
  /^\/auth\/(refresh|logout|sessions(\/[^/]+)?|session\/resume|identities(\/[^/]+)?|passkeys\/(approval|signing))$/;

/**
 * Whether a request belongs to a login in progress: any other `/auth/*` path
 * of the API at `basePath`. The server authenticates those by the login's
 * `clientSessionId`, so their 401 is about that id and says nothing about the
 * access token.
 */
function isLoginPath(url: string, basePath: string): boolean {
  try {
    const base = new URL(basePath).pathname.replace(/\/$/, '');
    const path = new URL(url).pathname;
    return path.startsWith(`${base}/auth/`) && !SESSION_AUTH_PATH.test(path.slice(base.length));
  } catch {
    return false;
  }
}

/**
 * Pacing for the wallet-provisioning watch: 1s, 2s, 3s ... to a 10s ceiling, for
 * at most 12 checks (~75s).
 *
 * The ramp is linear rather than exponential because the thing being waited on
 * lands in seconds: doubling would put the third check at 7s and the fourth at
 * 15s, so a wallet ready at 6s would look unready for another nine. The cap is
 * there so a client left open on a wallet the server gave up on stops asking -
 * nothing is lost by stopping, since the next login or session resume
 * re-enqueues the creation.
 */
const PROVISIONING_BASE_DELAY_MS = 1_000;
const PROVISIONING_MAX_DELAY_MS = 10_000;
const PROVISIONING_MAX_ATTEMPTS = 12;

/** A Solana Earn build the provider answered 503 (busy) is sent again this many times in all, this far apart. */
const EARN_BUSY_ATTEMPTS = 3;
const EARN_BUSY_BACKOFF_MS = 600;

/**
 * Cross-copy brand for `PollarClient`, stamped on every instance.
 *
 * `instanceof` compares against one specific class object, so it answers `false`
 * for an instance built by a DIFFERENT copy of this module - and a second copy
 * is easy to end up with: a package listing `@pollar/core` in `dependencies`
 * rather than only as a peer, an exact pin that disagrees with another
 * package's, a bundler that does not dedupe. `PollarProvider` used that check to
 * decide whether it was handed a ready client or a config, and answering
 * `false` for a real client made it spread that instance into
 * `new PollarClient({...})` - a failure that points nowhere near the dependency
 * tree that caused it.
 *
 * `Symbol.for` resolves through the runtime-wide symbol registry, so every copy
 * of this module gets the SAME symbol and recognises the others' instances.
 */
const POLLAR_CLIENT_BRAND = Symbol.for('@pollar/core.PollarClient');

/**
 * Is this a `PollarClient`, including one built by another copy of the module?
 *
 * Prefer this over `instanceof PollarClient` anywhere the value may have crossed
 * a package boundary. The brand is what does the work here: inside a single copy
 * the two checks always agree, because this constructor stamps every instance it
 * builds; across copies - a duplicated install, an iframe, a module swapped by
 * HMR - `instanceof` is always false and the brand is the only thing that
 * identifies the value. (An instance from a build older than the brand is, by
 * definition, from another copy: it fails both checks, and no ordering here
 * changes that.) `instanceof` stays first because it is the canonical identity
 * test and keeps this guard's answer identical to the bare `instanceof` it
 * replaced at every call site.
 */
export function isPollarClient(value: unknown): value is PollarClient {
  if (value instanceof PollarClient) return true;
  return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[POLLAR_CLIENT_BRAND] === true;
}

function warnServerSide(method: string): void {
  // Module-level (no client instance / logger yet) - and a misuse warning the
  // developer should always see, so it stays on the raw console.
  console.warn(
    `[PollarClient] ${method}() called server-side — browser APIs unavailable. Use PollarClient only in Client Components.`,
  );
}

/** The wire wallet (login, `/wallet/provision`) in its persisted shape. */
function toPersistedWallet(w: PollarApplicationConfigContent['wallet']): PollarPersistedWallet {
  return {
    type: w.type,
    ...((w as { provider?: string }).provider ? { provider: (w as { provider?: string }).provider as string } : {}),
    address: w.address ?? w.publicKey ?? null,
    ...(w.chain !== undefined ? { chain: w.chain } : {}),
    ...(w.existsOnStellar !== undefined ? { existsOnStellar: w.existsOnStellar } : {}),
    ...(w.provisioning !== undefined ? { provisioning: w.provisioning } : {}),
    ...(w.provisioning === 'FAILED' && w.unfunded ? { unfunded: true } : {}),
    ...(w.fundingMode !== undefined ? { fundingMode: w.fundingMode } : {}),
    ...(w.createdAt !== undefined ? { createdAt: w.createdAt } : {}),
    ...(w.linkedAt !== undefined ? { linkedAt: w.linkedAt } : {}),
    ...(w.network !== undefined ? { network: w.network } : {}),
    ...(w.deployTxHash !== undefined ? { deployTxHash: w.deployTxHash } : {}),
    // Like `provider`: v3 sends it, the generated types do not carry it yet.
    ...((w as { rail?: boolean }).rail ? { rail: true } : {}),
  };
}

/** Wrapped SOL: the mint a Solana swap sells or buys SOL as. */
const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';

/** A swap side's `{side}Symbol` and `{side}Decimals` for the confirmation, when the client knows the token. */
function tokenLabel(side: 'input' | 'output', token: { symbol: string; decimals: number } | undefined) {
  return token ? { [`${side}Symbol`]: token.symbol, [`${side}Decimals`]: token.decimals } : {};
}

/** How far apart a transaction past its confirmation window is read: soon at first, then every 30s. */
const SLOW_TX_POLL_MS = [5_000, 5_000, 10_000, 15_000, 30_000];
/** Past this a pending transaction can no longer land: the longest validity window the server builds is 5 min. */
const SLOW_TX_GIVE_UP_MS = 10 * 60_000;

export class PollarClient {
  private readonly _rampSigners = new RampSigningRegistry();
  readonly apiKey: string;
  readonly id: string;
  readonly basePath: string;

  private readonly _api: PollarApiClient;
  private readonly _log: PollarLogger;
  private _locale: string | undefined;
  private _localeListeners = new Set<(locale: string | undefined) => void>();
  private readonly _storage: Storage;
  private readonly _keyManager: KeyManager;
  /** Resolves once `keyManager.init()` and the initial session restore complete. */
  private readonly _initialized: Promise<void>;
  /**
   * Per-API-key storage namespace, set inside `_initialize()`. Accessing
   * `apiKeyHash` before `await client.ready()` throws.
   */
  private _apiKeyHash: string | null = null;

  /**
   * Short SHA-256-derived namespace for this client's persisted state.
   * Available after `await client.ready()` (or any awaited method); throws
   * if read before initialization completes.
   */
  get apiKeyHash(): string {
    if (this._apiKeyHash === null) {
      throw new Error('[PollarClient] apiKeyHash is not available until client.ready() resolves');
    }
    return this._apiKeyHash;
  }

  private _session: PollarPersistedSession | null = null;
  private _profile: PollarUserProfile | null = null;
  /** Last `DPoP-Nonce` we saw from a server response. Carried into the next proof. */
  private _dpopNonce: string | null = null;
  /** The API-retirement warning is for the developer, once; not a log line per request. */
  private _deprecationWarned = false;
  /** Same for an app out of credits: the user gets a generic text, the developer the reason. */
  private _creditsWarned = false;
  /**
   * Clock skew compensation, in seconds (`serverTime - localTime`), learned from
   * the `Date` header of the answers no cache can hand back (any method but
   * GET/HEAD, or a 401) and added to the DPoP proof `iat`. Persisted, so a page
   * load starts from it. Keeps proofs inside the server's acceptance window on devices whose
   * clock is wrong, and self-heals when the clock changes mid-session - so a
   * skewed clock can't trigger a proof-rejection -> refresh-failure -> logout loop.
   */
  private _clockOffsetSec = 0;
  /**
   * Snapshot of each in-flight request's body, taken in `onRequest` before
   * `fetch()` consumes the stream. Needed because `Request.clone()` throws
   * once the body is disturbed, so the auto-retry path (DPoP nonce challenge
   * / 401 refresh) must rebuild the request from scratch instead of cloning.
   */
  private _requestBodyCache = new WeakMap<Request, ArrayBuffer>();
  /** The budget a request asked for in `x-pollar-timeout-ms`, kept for the retry `_retryRequest` sends by itself. */
  private _requestBudgetMs = new WeakMap<Request, number>();
  /** Singleton in-flight refresh - concurrent 401s coalesce into one /auth/refresh call. */
  private _refreshPromise: Promise<void> | null = null;
  /**
   * Bumped on every session teardown/replacement (`_clearSession`,
   * `_storeSession`). An in-flight refresh or resume captures the value before
   * its network round-trip and re-checks it before writing storage / emitting /
   * arming a timer; a mismatch means the session was logged out or replaced
   * mid-flight, so the stale result is discarded. Without this, a refresh that
   * resolves just after a logout silently re-persists the revoked session and
   * re-arms the refresh timer.
   */
  private _sessionGeneration = 0;
  /**
   * Serializes every mutation of the shared session row so two overlapping
   * writes cannot land out of order. See `_persistSession`.
   */
  private _persistQueue: Promise<void> = Promise.resolve();
  /**
   * Every `clientSessionId` this instance has held (stored OR restored),
   * newest last, capped. Ownership for removing the shared session row is
   * membership here, not equality with the CURRENT session: a logout that
   * races a login-over-login can find the row still holding this client's
   * PREVIOUS session (its replacement write was superseded in the persist
   * queue), and that row is this client's to remove - leaving it behind would
   * restore the old, never-revoked session on the next reload. Rows from
   * sessions this instance never held (another document's or instance's newer
   * login) are still protected: they are never in this set.
   */
  private readonly _ownedSessionIds = new Set<string>();
  /** Set by `destroy()`; short-circuits timer re-arming and any post-teardown work. */
  private _destroyed = false;
  private _storageEventHandler: ((e: StorageEvent) => void) | null = null;
  /** Optional UI label sent to the server at /auth/login so the sessions UI
   *  can show a recognizable device name. Set via PollarClientConfig.deviceLabel. */
  private readonly _deviceLabel: string | undefined;
  private readonly _support: PollarSupportContact | null;
  private readonly _visibilityProvider: VisibilityProvider;
  private readonly _maxIdleMs: number | undefined;
  /** Per-attempt HTTP timeout (ms). Also applied to the manual DPoP-nonce retry
   *  that bypasses openapi-fetch's configured fetch. */
  private readonly _requestTimeoutMs: number;
  /** Longer per-request timeout for the submit-family tx calls (see
   *  PollarClientConfig.submitTimeoutMs). Sent as an `x-pollar-timeout-ms`
   *  header the request middleware reads to bound just those calls. */
  private readonly _submitTimeoutMs: number;
  /** Per-request budget for `POST /auth/login` (PollarClientConfig.loginTimeoutMs). */
  private readonly _loginTimeoutMs: number;
  /** PollarClientConfig.fetch; undefined sends through the global `fetch`. */
  private readonly _fetch: typeof fetch | undefined;
  /** Updated by the request middleware on every request but `/auth/refresh`,
   *  which is the scheduler's own. Read by the silent-refresh scheduler to skip
   *  proactive refreshes after `maxIdleMs` of no HTTP activity. */
  private _lastRequestAt: number = Date.now();
  /** The `clientSessionId` of the last session whose shared row this client removed. See `logout`. */
  private _droppedRowOf: string | null = null;
  private _refreshTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Poll for the on-chain account a login left in CREATING. Under async
   * provisioning the wallet address exists before the account does, and nothing
   * else would ever tell the app the wait is over: `/wallet/state` is a DB read,
   * so polling it is cheap, and the answer it gives is the same one the server's
   * operation guard enforces.
   */
  private _provisioningTimer: ReturnType<typeof setTimeout> | null = null;
  private _provisioningAttempt = 0;
  /**
   * Session generation the watch is currently following, or null when it is not
   * watching. Keyed on the generation rather than on `_provisioningTimer`, which
   * is null while a check is in flight and would let a second caller start a
   * parallel schedule against the same session.
   */
  private _provisioningWatchGen: number | null = null;
  /** Monotonic id of the most recently ISSUED `/wallet/state` check. */
  private _provisioningSeq = 0;
  /** Id of the most recently APPLIED check, so a slower older one is discarded. */
  private _provisioningAppliedSeq = 0;
  private _walletStateListeners = new Set<(provisioning: WalletProvisioning) => void>();
  private _visibilityUnsubscribe: (() => void) | null = null;

  private _transactionState: TransactionState | null = null;
  private _transactionStateListeners = new Set<(state: TransactionState) => void>();
  // Snapshot of `_sessionGeneration` taken at the start of each tx operation. A
  // tx belongs to the session it began in; if the generation changes mid-flight
  // (logout / new login), `_setTransactionState` drops the now-stale write so a
  // tx resolving after logout can't repopulate or emit the old session's state.
  private _txStartGen = 0;
  /** Timers of the transactions still read after their confirmation window (see `_watchSlowTx`). */
  private readonly _slowTxTimers = new Set<ReturnType<typeof setTimeout>>();
  private _txHistoryState: TxHistoryState = { step: 'idle' };
  private _txHistoryStateListeners = new Set<(state: TxHistoryState) => void>();
  private _sessionsState: SessionsState = { step: 'idle' };
  private _sessionsStateListeners = new Set<(state: SessionsState) => void>();
  private _walletBalanceState: WalletBalanceState = { step: 'idle' };
  private _walletBalanceStateListeners = new Set<(state: WalletBalanceState) => void>();
  private _enabledAssetsState: EnabledAssetsState = { step: 'idle' };
  private _enabledAssetsStateListeners = new Set<(state: EnabledAssetsState) => void>();
  /**
   * Per-reader request generations. Each reactive fetch (`fetchTxHistory`,
   * `refreshBalance`, `refreshAssets`, `fetchSessions`) bumps its counter and,
   * after awaiting, drops its result if a newer call superseded it - so two
   * overlapping calls (fast pagination, pull-to-refresh spam) can't land
   * last-writer-wins with the wrong page's data.
   */
  private _txHistoryGen = 0;
  private _sessionsGen = 0;
  private _walletBalanceGen = 0;
  private _enabledAssetsGen = 0;
  private _authState: AuthState = { step: 'idle' };
  private _authStateListeners = new Set<(state: AuthState) => void>();
  private _networkState: NetworkState = { step: 'idle' };
  private _networkStateListeners = new Set<(state: NetworkState) => void>();
  /**
   * True while the network is the one the API key (or the default) gave, so the application config corrects it.
   * A network the app chose, with `stellarNetwork` or `setNetwork()`, stays.
   */
  private _networkFollowsApp = true;
  /**
   * Latched once the storage adapter degrades. We dedupe (the adapter only
   * fires once anyway) and use it to replay state to late-subscribers - same
   * pattern as `onAuthStateChange` replaying `_authState` on subscribe.
   * Only populated when the SDK constructed the default storage adapter; if
   * the consumer passes `config.storage`, they own degradation notifications.
   */
  private _storageDegraded: { reason: StorageDegradeReason; error?: unknown } | null = null;
  private _storageDegradeListeners = new Set<OnStorageDegrade>();

  private _walletAdapter: WalletAdapter | null = null;
  /**
   * Which login stored `_walletAdapter` and under which id, so a clear that
   * belongs to an older logout leaves the adapter of the login that overtook it,
   * and that login's session can write the wallet-type row again.
   */
  private _walletAdapterOwner: { login: AbortSignal | null; id: WalletId } | null = null;
  /** Registered wallet adapters, keyed by id. Seeded with the built-in
   *  Freighter/Albedo, then any `config.walletAdapters` (override by `type`). */
  private readonly _walletAdapters = new Map<WalletId, WalletAdapter>();
  // Not readonly: `setPasskeyDefaults()` may fill these in after construction
  // when the consumer built the client themselves and handed it to a UI layer
  // that knows the platform ceremony (see the method's docblock).
  private _passkey: PasskeyCeremony | null;
  private _passkeySign: PasskeySigner | null;
  /**
   * Stellar SEP ownership-proof surface (`client.stellar.sep53`, `.sep10`). Set
   * in the constructor so it exists on both client and server runtimes.
   */
  readonly stellar: StellarSepApi;
  /** Solana-only calls: `client.solana.callProgram(...)`. */
  readonly solana: SolanaApi;
  /** The user's half of a co-signed wallet: pending requests, votes, devices. */
  readonly cosign: CosignManager;
  /** The ways the signed-in user can sign in: list, add a passkey or an email, remove one. */
  readonly signInMethods: SignInMethods;
  private readonly _passkeyApprover: PasskeyApprover;
  private _cosignState: CosignState = { pending: [] };
  private _cosignStateListeners = new Set<(state: CosignState) => void>();
  private _deviceNotEnrolledListeners = new Set<() => void>();
  private _walletRecoveryRequiredListeners = new Set<() => void>();
  private _passkeySetupListeners = new Set<() => void>();
  private _signInListeners = new Set<(state: SignInMethodsState | null) => void>();

  /** The confirmation policy; see `PollarClientConfig.confirmation` and `cosignManual`. */
  private readonly _confirmation: ConfirmationPolicy | undefined;
  private readonly _confirmWindow = new ConfirmationWindow();
  /** Above zero while a ramp leg is being signed: its signature always asks. */
  private _rampSigning = 0;
  private _appSignConfirmationCache: { at: number; value: AppSignConfirmation | null } | null = null;
  private _usdPricesCache: { at: number; value: UsdPrice[] } | null = null;
  private readonly _cosignManual: boolean;
  /** Requests this client is settling itself: they stay out of the pending list a UI prompts for. */
  private readonly _autoHandling = new Set<string>();
  /** Setup requests this client already tried to approve without a prompt: a second read shows them to the user. */
  private readonly _autoSetupTried = new Set<string>();
  /** Requests already seen in a final state: a pending copy arriving later is stale, never a reopening. */
  private readonly _settledCosign = new Set<string>();
  /** Requests already seen with their signing activity: a copy from before the proposal is stale. */
  private readonly _proposedCosign = new Set<string>();
  private readonly _confirmations = new Map<string, PendingConfirmation>();
  private readonly _confirmationListeners = new Set<(pending: PendingConfirmation[]) => void>();
  private _loginController: AbortController | null = null;
  /** Aborts an in-flight `/auth/session/resume` on destroy() or session clear. */
  private _resumeController: AbortController | null = null;
  /**
   * Coalesces concurrent `_resume()` calls into one in-flight validation.
   * The startup restore and the visibility handler can both fire within the
   * same tick (and visibility can flap repeatedly at page load); without this,
   * each trigger aborted the previous request and started another, turning one
   * failing resume into a burst of identical 401s.
   */
  private _resumePromise: Promise<void> | null = null;
  /** Consecutive non-terminal resume failures; drives the retry backoff below. */
  private _resumeFailStreak = 0;
  /** Epoch ms before which `_resume()` refuses to fire again (failure backoff). */
  private _resumeBackoffUntil = 0;
  /** Consecutive `/auth/refresh` answers that were a rate limit or a server failure. */
  private _refreshFailStreak = 0;
  /** Epoch ms before which `refresh()` does not call `/auth/refresh` again (see `_deferRefresh`). */
  private _refreshRetryAt = 0;
  /** Platform strategy for opening the hosted-OAuth URL (popup on web; injected on RN). */
  private readonly _openAuthUrl: AuthUrlOpener;
  /** `redirect_uri` sent to the backend for hosted OAuth. */
  private readonly _oauthRedirectUri: string;
  /** Why hosted OAuth (Google, GitHub) cannot run in this runtime with this config, or null when it can. */
  private readonly _hostedOAuthMissing: string | null;
  /**
   * Registry of the built-in auth providers, keyed by provider id (`google`,
   * `github`, `email`). Custom integrations register as
   * `config.walletAdapters`. `providerAction()` reaches these
   * providers' actions (e.g. email's resend/verify). See {@link PollarAuthProvider}.
   */
  private readonly _providers = new Map<string, PollarAuthProvider>();

  constructor(config: PollarClientConfig) {
    // Stamp the cross-copy brand FIRST, before any early return below, so even a
    // server-side instance is recognisable. Non-enumerable and symbol-keyed, so
    // it never appears in `Object.keys` or a spread. See `isPollarClient`.
    Object.defineProperty(this, POLLAR_CLIENT_BRAND, { value: true, enumerable: false });
    this.apiKey = config.apiKey;
    this.id = randomUUID();
    // v3 is the only sdk-api surface that receives features: v1 and v2 are frozen
    // and v1 retires on 2026-11-30. The whole client rides /v3; the server mounts
    // the same handlers v2 had for every module Pollar v3 did not redefine.
    this.basePath = `${config.baseUrl || 'https://sdk.api.pollar.xyz'}/v3`;
    this._log = createLogger(config.logLevel ?? 'info', config.logger);
    this._locale = config.locale;

    this._storage =
      config.storage ??
      defaultStorage({
        logger: this._log,
        onDegrade: (reason, error) => {
          // On React Native the default storage falls back to memory because
          // there is no localStorage - make that misconfiguration obvious rather
          // than letting sessions silently vanish on every cold start.
          if (isReactNative && reason === 'unavailable') {
            this._log.warn(
              '[PollarClient] No persistent storage on React Native — sessions and the DPoP key ' +
                'live in memory only and are lost on cold start (the user is logged out each launch). ' +
                'Pass a Keychain/SecureStore adapter via `config.storage`.',
            );
          }
          // Forward to the legacy one-shot callback (back-compat) and to any
          // subscribers added via `client.onStorageDegrade(cb)`. Both fire
          // exactly once because the underlying adapter dedupes.
          config.onStorageDegrade?.(reason, error);
          this._dispatchStorageDegrade(reason, error);
        },
      });
    this._keyManager = config.keyManager ?? defaultKeyManager(this._storage, config.apiKey);
    this._passkey = config.passkey ?? null;
    this._passkeySign = config.passkeySign ?? null;
    this._deviceLabel = config.deviceLabel;
    this._support = config.support ?? null;
    this._visibilityProvider = config.visibilityProvider ?? defaultVisibilityProvider();
    this._maxIdleMs = config.maxIdleMs;
    this._requestTimeoutMs = config.requestTimeoutMs ?? 10_000;
    this._submitTimeoutMs = config.submitTimeoutMs ?? 30_000;
    this._loginTimeoutMs = config.loginTimeoutMs ?? 45_000;
    if (config.fetch !== undefined && typeof config.fetch !== 'function') {
      throw new TypeError('[PollarClient] config.fetch must be a function');
    }
    this._fetch = config.fetch;
    this._openAuthUrl = config.openAuthUrl ?? defaultWebOAuthOpener;
    // `window.location` can be absent even when `isBrowser` is true (some
    // webview/SSR shims expose a partial `window`); read it defensively so the
    // constructor never throws on a missing `.origin`.
    this._oauthRedirectUri = config.oauthRedirectUri ?? (isBrowser ? (window.location?.origin ?? '') : '');
    const canOpenWindow = typeof window !== 'undefined' && typeof window.open === 'function';
    this._hostedOAuthMissing =
      !config.openAuthUrl && !canOpenWindow
        ? 'this runtime cannot open a browser window; pass `openAuthUrl` (and `oauthRedirectUri`) to PollarClient'
        : !this._oauthRedirectUri
          ? 'there is no `redirect_uri` to come back to; pass `oauthRedirectUri` to PollarClient'
          : null;

    // Seed built-in auth providers (google/github/email).
    for (const provider of [oauthProvider('google'), oauthProvider('github'), emailProvider()]) {
      this._providers.set(provider.id, provider);
    }
    // The server decides the network from the API key, and the key names it in its prefix.
    const startNetwork = config.stellarNetwork ?? networkOfApiKey(config.apiKey) ?? 'testnet';
    this._networkFollowsApp = config.stellarNetwork === undefined;
    // Seed built-in wallet adapters, then register config ones (override by type).
    const albedoNet = startNetwork === 'mainnet' ? 'public' : 'testnet';
    for (const adapter of [new FreighterAdapter(), new AlbedoAdapter(albedoNet)] as WalletAdapter[]) {
      this._walletAdapters.set(adapter.type, adapter);
    }
    for (const adapter of config.walletAdapters ?? []) {
      // login() resolves the wallet registry BEFORE the auth-provider registry,
      // so an adapter whose `type` collides with a built-in auth provider
      // ('google'/'github'/'email') would silently steal that login. And a
      // duplicate type across adapters silently drops one (Map overwrite). Warn
      // on both so a config mistake isn't invisible.
      if (this._providers.has(adapter.type)) {
        this._log.warn(
          `[PollarClient] Wallet adapter type '${adapter.type}' shadows the built-in '${adapter.type}' auth provider; login({ provider: '${adapter.type}' }) will run the wallet flow, not the provider.`,
        );
      } else if (this._walletAdapters.has(adapter.type)) {
        this._log.warn(
          `[PollarClient] Wallet adapter type '${adapter.type}' overrides an already-registered adapter of the same type.`,
        );
      }
      this._walletAdapters.set(adapter.type, adapter);
    }

    this._api = createApiClient(this.basePath, {
      timeoutMs: this._requestTimeoutMs,
      retry: config.retry,
      // A DPoP proof is single-use, so the transport-level retry cannot replay
      // the cloned request's header - it hands each new attempt back here to be
      // signed afresh. See `_resignForRetry`.
      resignRetry: (request) => this._resignForRetry(request),
      fetch: this._fetch,
    });
    this._wireMiddlewares();

    // The co-signing device key is a key of its own: the DPoP key is reset on
    // logout, and the user's vote must outlive a logout.
    this._confirmation = config.confirmation;
    this._cosignManual = config.cosignManual === true;
    this.cosign = new CosignManager({
      api: this._api,
      keyManager: config.cosignKeyManager ?? defaultKeyManager(this._storage, config.apiKey, { namespace: 'cosign' }),
      logger: this._log,
      networkPassphrase: () => this._networkPassphrase(),
      onRequest: (request) => this._receiveCosignRequest(request),
      ...(config.recoveryPasskey ? { recoveryPasskey: config.recoveryPasskey } : {}),
      ...(this._fetch ? { fetch: this._fetch } : {}),
      confirmExport: () => this._confirmWalletExport(),
      passkeyStamp: (body) => this._passkeyApprover.stamp(body),
    });
    this._passkeyApprover = new PasskeyApprover({
      api: () => this._api,
      ceremony: () => this.cosign.recovery.ceremony,
      onChange: (state) => this._emit(this._signInListeners, 'onSignInMethodsChange', state),
    });

    this.signInMethods = new SignInMethods({
      api: this._api,
      requireSession: async () => {
        await this._initialized;
        if (!this._session?.token?.accessToken) throw new PollarApiError('NO_SESSION', { reason: 'nobody is signed in' });
      },
      passkey: () => this._passkey,
      onState: (state) => this._passkeyApprover.remember(state),
      proveProvider: async (provider) => {
        if (this._hostedOAuthMissing)
          throw new PollarApiError('SDK_IDENTITY_LINK_UNSUPPORTED', { reason: this._hostedOAuthMissing });
        const signal = new AbortController().signal;
        // The same page and session of a login, with none of its state: the user stays signed in.
        return proveOAuth(provider, {
          ...this._flowDeps(signal),
          setAuthState: () => undefined,
          basePath: this.basePath,
          apiKey: this.apiKey,
          openAuthUrl: this._openAuthUrl,
          redirectUri: this._oauthRedirectUri,
        });
      },
      onPasskeyCreated: (registration) => {
        this.cosign.recovery.holdPasskey(registration);
        void this.cosign.recovery.status().catch(() => undefined);
      },
    });

    // Stellar SEP ownership-proof namespace. Thin object over the private
    // dispatchers so the public surface reads `client.stellar.sep53.signMessage(...)`.
    this.stellar = {
      sep53: { signMessage: (message: string) => this._sep53SignMessage(message) },
      sep10: { sign: (params: Sep10SignParams) => this._sep10Sign(params) },
      authEntrySigner: (options) =>
        createAuthEntrySigner(
          {
            address: () => this._stellarWallet()?.address ?? undefined,
            networkPassphrase: () => this._networkPassphrase(),
            sign: (entryXdr, signOptions) => this.signAuthEntry(entryXdr, signOptions),
            signPreimage: (preimageXdr, entryXdr) => this._signAuthPreimage(preimageXdr, entryXdr),
          },
          options,
        ),
    };

    this.solana = {
      callProgram: (params, opts) => this._callSolanaProgram(params, opts),
      simulateProgramCall: (params) => this._simulateSolanaProgramCall(params),
    };

    this._networkState = { step: 'connected', network: startNetwork };

    if (!isClientRuntime) {
      warnServerSide('constructor');
      this._initialized = Promise.resolve();
      return;
    }

    this._log.info(
      `[PollarClient] Initialized v${POLLAR_CORE_VERSION} — endpoint: ${this.basePath}, network: ${this._networkState.network}`,
    );

    // Warn (don't throw - that would break StrictMode double-mounts / HMR)
    // when a second live client exists for this API key.
    //
    // Client runtimes only, mirroring the deregistration in `destroy()`. The
    // constructor already returns above when there is no client runtime, so
    // this is belt-and-braces rather than a fix for a reachable leak: it keeps
    // the two halves of the registry contract stated in the same terms, so a
    // refactor that moves either one cannot silently retain a client that never
    // deregisters. Server-rendered code also legitimately builds one client per
    // request, and the "multiple live clients" warning is only meaningful where
    // instances actually share persisted state and refresh loops: browser / RN.
    if (isClientRuntime) {
      let liveSet = liveClientsByApiKey.get(this.apiKey);
      if (!liveSet) {
        liveSet = new Map<PollarClient, () => void>();
        liveClientsByApiKey.set(this.apiKey, liveSet);
      }
      // Register a closure rather than the instance method so the handler stays
      // private to the class.
      liveSet.set(this, () => this._onSiblingSessionCleared());
      if (liveSet.size > 1) {
        this._log.warn(
          '[PollarClient] Another PollarClient is already active for this API key. Multiple ' +
            'instances share one persisted session + DPoP key and run independent refresh loops; ' +
            'the single-use refresh-token rotation will trip server-side reuse-detection and log ' +
            'all of them out. Create one client per API key and reuse it (e.g. a module singleton).',
        );
      }
    }

    // On a non-browser client runtime (React Native) the default visibility
    // provider is a no-op, so proactive refresh can't resume when the app
    // returns to the foreground (the OS suspended the timer in the background).
    if (!isBrowser && !config.visibilityProvider) {
      this._log.warn(
        '[PollarClient] No visibilityProvider configured on a non-browser runtime. Proactive ' +
          'token refresh will not resume on foreground (only reactive 401-refresh will). Pass a ' +
          'visibilityProvider (e.g. the React Native AppState adapter) to keep the session fresh.',
      );
    }

    this._initialized = this._initialize();
  }

  /** Awaitable handle for the initial keypair + session restore. */
  ready(): Promise<void> {
    return this._initialized;
  }

  // --- Lifecycle ------------------------------------------------------------

  private async _initialize(): Promise<void> {
    // Compute the storage namespace first - every subsequent storage op
    // (including the cross-tab listener below and `_restoreSession`) reads it.
    this._apiKeyHash = await hashApiKey(this.apiKey);
    // Approval consents for grouped ramp steps stored by an older SDK are
    // removed: every co-signed transaction asks for itself.
    // Not awaited: nothing below depends on it, and the client must not wait on a store for a cleanup.
    const consentsKey = `pollar:${this._apiKeyHash}:cosign-groups`;
    void Promise.resolve()
      .then(() => this._storage.remove(consentsKey))
      .catch(() => undefined);
    // `destroy()` can only unhook a listener that is already attached, so a
    // client destroyed during the await above would otherwise leave the handler
    // below wired to `window` for the document's lifetime - a dead client that
    // still reacts to cross-tab events and mutates shared storage.
    if (this._destroyed) return;

    // Cross-tab session sync. Browser-only - the `storage` event is a DOM
    // feature with no React Native equivalent (each RN process owns its
    // SecureStore/Keychain), so we gate on `isBrowser`, not `isClientRuntime`.
    if (isBrowser) {
      const sessionKey = sessionStorageKey(this._apiKeyHash);
      const handler = (e: StorageEvent): void => {
        if (this._destroyed) return;

        // Only `localStorage` concerns us. `sessionStorage` fires the very same
        // event type at other same-origin documents that share its area (an
        // iframe in this tab), and its contents have nothing to do with the
        // session. `storageArea` is absent on synthetic events - treat those as
        // ours rather than dropping them.
        if (e.storageArea != null && typeof localStorage !== 'undefined' && e.storageArea !== localStorage) return;

        // `key === null` is what the browser sends for `clear()` of a whole
        // area, fired by ANY code on the origin: an unrelated app sharing
        // `localhost`, a demo page, an injected script. It carries no
        // information about our row, and the session it would tear down is
        // still valid server-side, so it is not a logout signal. A logout that
        // must propagate removes the session key itself (see below) or calls
        // `logout()`.
        if (e.key === null) {
          this._log.debug('[PollarClient] Ignoring a foreign storage clear()');
          return;
        }
        if (e.key !== sessionKey) return;

        // Cross-tab LOGOUT: the session key was removed (newValue === null).
        // Propagate the logout straight from the event WITHOUT re-reading
        // storage - a tab whose adapter degraded to memory (Safari private
        // mode, quota) still holds its own copy of the session, so a re-read
        // would miss the logout and keep using the now-revoked token.
        if (e.newValue === null) {
          // Guard on the SESSION, not on the auth step: a login in flight
          // (`authenticating`) holds no session to tear down, and clearing
          // under it would flap the state of a login this event predates.
          if (this._session) {
            void this._clearSession().catch((err) => this._log.error('[PollarClient] Cross-tab logout failed', err));
          }
          return;
        }

        // Cross-tab LOGIN / token rotation: re-sync from storage (this also
        // keeps a verified session verified on a pure rotation - see
        // _restoreSession's same-session fast path).
        this._restoreSession().catch((err) => this._log.error('[PollarClient] Cross-tab restore failed', err));
      };
      window.addEventListener('storage', handler);
      this._storageEventHandler = handler;
    }

    // Reload the last server-issued DPoP nonce before anything is signed. The
    // server requires a nonce on every proof, so without this the first
    // authenticated request of every page load is a guaranteed 401
    // `use_dpop_nonce` challenge plus a retry.
    try {
      const nonceKey = dpopNonceStorageKey(this._apiKeyHash);
      const storedNonce = await settleWithin(() => this._storage.get(nonceKey), OPTIONAL_READ_TIMEOUT_MS);
      if (storedNonce === TIMED_OUT) {
        this._log.warn(`[PollarClient] Storage did not answer the DPoP nonce read in ${OPTIONAL_READ_TIMEOUT_MS}ms; skipped`);
      } else if (storedNonce && storedNonce.length <= MAX_DPOP_NONCE) this._dpopNonce = storedNonce;
    } catch (err) {
      this._log.debug('[PollarClient] Could not read the stored DPoP nonce', err);
    }

    // Same reasoning for the clock offset: without it every page load signs its
    // first proof against the raw local clock, so a skewed server costs one
    // rejected request per load before `onResponse` re-learns the offset.
    try {
      const offsetKey = dpopClockOffsetStorageKey(this._apiKeyHash);
      const storedOffset = await settleWithin(() => this._storage.get(offsetKey), OPTIONAL_READ_TIMEOUT_MS);
      if (storedOffset === TIMED_OUT) {
        this._log.warn(`[PollarClient] Storage did not answer the clock offset read in ${OPTIONAL_READ_TIMEOUT_MS}ms; skipped`);
      } else if (storedOffset !== null) {
        const parsed = Number(storedOffset);
        if (Number.isFinite(parsed) && Math.abs(parsed) <= MAX_DPOP_CLOCK_OFFSET_SEC) {
          this._clockOffsetSec = Math.trunc(parsed);
          setServerClockOffset(this._clockOffsetSec);
        }
      }
    } catch (err) {
      this._log.debug('[PollarClient] Could not read the stored DPoP clock offset', err);
    }

    try {
      if ((await settleWithin(() => this._keyManager.init(), KEY_MANAGER_TIMEOUT_MS)) === TIMED_OUT) {
        this._log.warn(
          `[PollarClient] KeyManager init did not answer in ${KEY_MANAGER_TIMEOUT_MS}ms; starting without waiting for it`,
        );
      }
    } catch (err) {
      this._log.warn('[PollarClient] KeyManager init failed; DPoP unavailable for this session', err);
    }
    await this._restoreSession();
    // `destroy()` unsubscribes what is wired when it runs: a client destroyed
    // during the awaits above would keep the subscription below for good.
    if (this._destroyed) return;

    // Wire after restore so the first scheduled refresh - if any - is set up
    // by `_restoreSession` itself, and the visibility listener only fires
    // re-checks for transitions that happen from this point forward.
    this._visibilityUnsubscribe = this._visibilityProvider.onChange((visible) => {
      if (!visible) return;
      void this._maybeProactiveRefresh();
      // If the session is still optimistic (e.g. the startup resume failed
      // offline), retry validation now that the app is foreground again.
      if (this._authState.step === 'authenticated' && !this._authState.verified) {
        void this._resume();
      }
    });
  }

  /** Detach the cross-tab storage listener and abort any in-flight login. */
  destroy(): void {
    // Latch first so anything still in flight (a refresh resolving, a queued
    // proactive-refresh timer callback) sees a destroyed client and bails
    // instead of re-arming a timer or writing state after teardown.
    if (this._destroyed) return; // idempotent - don't double-decrement the registry
    this._destroyed = true;
    for (const timer of this._slowTxTimers) clearTimeout(timer);
    this._slowTxTimers.clear();
    if (isClientRuntime) {
      const siblings = liveClientsByApiKey.get(this.apiKey);
      if (siblings) {
        siblings.delete(this);
        if (siblings.size === 0) liveClientsByApiKey.delete(this.apiKey);
      }
    }
    if (this._storageEventHandler && isBrowser) {
      window.removeEventListener('storage', this._storageEventHandler);
      this._storageEventHandler = null;
    }
    this._loginController?.abort();
    this._loginController = null;
    this._resumeController?.abort();
    this._resumeController = null;
    this._clearRefreshTimer();
    this._stopProvisioningWatch();
    if (this._visibilityUnsubscribe) {
      this._visibilityUnsubscribe();
      this._visibilityUnsubscribe = null;
    }
    // Nobody is left to answer a prompt: the signing calls waiting on one end
    // as declined, and the subscribers see the list empty before they go.
    for (const pending of [...this._confirmations.values()]) pending.reject();
    this._confirmWindow.close();
    // Drop subscribers so the host's forgotten listeners aren't retained for
    // the client's GC lifetime.
    this._confirmationListeners.clear();
    this._authStateListeners.clear();
    this._transactionStateListeners.clear();
    this._txHistoryStateListeners.clear();
    this._sessionsStateListeners.clear();
    this._walletBalanceStateListeners.clear();
    this._walletStateListeners.clear();
    this._enabledAssetsStateListeners.clear();
    this._networkStateListeners.clear();
    this._localeListeners.clear();
    this._storageDegradeListeners.clear();
    this._cosignStateListeners.clear();
    this._deviceNotEnrolledListeners.clear();
    this._walletRecoveryRequiredListeners.clear();
    this._passkeySetupListeners.clear();
    this._signInListeners.clear();
  }

  // --- Middlewares (DPoP + auto-refresh) ------------------------------------

  private _wireMiddlewares(): void {
    // Aliasing `this` is deliberate: every middleware callback below is an
    // arrow function so `this` would resolve correctly, but the file reads
    // significantly easier with one stable name across ~150 lines of
    // request/response/refresh interleaving. Don't refactor without
    // re-running the smoke tests for refresh coalescing + DPoP nonce flow.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this._api.use({
      onRequest: async ({ request }: { request: Request }) => {
        const budgetMs = Number(request.headers.get('x-pollar-timeout-ms'));
        if (Number.isFinite(budgetMs) && budgetMs > 0) self._requestBudgetMs.set(request, budgetMs);
        request.headers.set('x-pollar-api-key', self.apiKey);
        request.headers.set('x-pollar-sdk', SDK_CLIENT_HEADER);
        // The refresh is not activity: counting it would keep an idle client
        // inside `maxIdleMs` by the very refreshes that option stops.
        if (!request.url.includes('/auth/refresh')) self._lastRequestAt = Date.now();
        // Every request waits until the client is initialized - EXCEPT a
        // /auth/refresh: the expired-AT restore issues one from WITHIN
        // _restoreSession (before `_initialized` resolves), so awaiting here would
        // deadlock. Post-init this is a no-op (already resolved), and the refresh
        // has everything it needs by then (keyManager init'd, `_session` set).
        if (!request.url.includes('/auth/refresh')) await self._initialized;
        // Cache the body before fetch() disturbs the stream - retries can't
        // call request.clone() once the body is consumed. Gate only on the
        // method: GET/HEAD carry no body. Do NOT gate on `request.body` - in
        // RN's fetch polyfill that getter is `undefined` even for a POST with a
        // JSON body, so a `request.body != null` gate would silently skip the
        // snapshot and a /auth/refresh retry (after a DPoP nonce challenge)
        // would replay with an empty body -> server 400 "Malformed JSON". We
        // snapshot via clone().arrayBuffer() (works in RN by reading the
        // polyfill's internal body) and only store non-empty buffers so a
        // genuinely body-less POST never gets a phantom body on retry.
        const cacheMethod = request.method.toUpperCase();
        const cacheBodyAllowed = cacheMethod !== 'GET' && cacheMethod !== 'HEAD';
        if (cacheBodyAllowed) {
          try {
            // Limit: the snapshot assumes a JSON-string body, the only kind the
            // SDK sends. arrayBuffer() on RN's fetch polyfill is unreliable for
            // FormData/Blob, so the DPoP-nonce retry could replay an empty body:
            // do not add a non-JSON upload route without handling multipart
            // bodies here first.
            const snapshot = await request.clone().arrayBuffer();
            if (snapshot.byteLength > 0) self._requestBodyCache.set(request, snapshot);
          } catch (err) {
            this._log.warn('[PollarClient] Could not snapshot request body for retry', err);
          }
          // Before the DPoP proof, whose life is seconds: the user may take a while at the prompt.
          if (self._session?.token?.accessToken) {
            const body = new TextDecoder().decode(self._requestBodyCache.get(request) ?? new ArrayBuffer(0));
            try {
              const approval = await self._passkeyApprover.approve(cacheMethod, request.url, body);
              if (approval) request.headers.set('x-pollar-passkey', approval);
            } catch (err) {
              if (!(err instanceof PollarApiError)) throw err;
              // Nothing was sent. Answered here as the server would refuse it, so every
              // signing call reports it with its code, like any other refusal.
              return new Response(JSON.stringify({ code: err.code, success: false }), {
                status: 409,
                headers: { 'content-type': 'application/json' },
              });
            }
          }
        }
        // The refresh endpoint must not wait on its own in-flight refresh -
        // that would deadlock the singleton. Other requests wait so they
        // pick up the freshly-rotated token.
        const isRefresh = request.url.includes('/auth/refresh');
        // Swallow the refresh outcome: this request only needs to wait until the
        // rotation settles, then proceed with whatever token is current. If the
        // refresh REJECTED, that's the refreshing caller's problem - an
        // unrelated request must not inherit/re-throw it (and a bare `await`
        // would surface it as an unhandled rejection here).
        if (!isRefresh && self._refreshPromise) await self._refreshPromise.catch(() => {});

        if (isRefresh) {
          // RFC 9449 section 5 / section 6.1: token-endpoint proofs MUST NOT carry `ath`
          // and MUST NOT use the access token in the Authorization header.
          // The DPoP proof alone authenticates the request; the RT goes in
          // the body and binds via `cnf.jkt`.
          const refreshProof = await self._buildProofForRequest(request, undefined);
          if (refreshProof) request.headers.set('DPoP', refreshProof);
          return request;
        }

        const accessToken = self._session?.token?.accessToken;
        if (!accessToken) return request;

        // Every token this SDK holds is bound to its DPoP key, and the server
        // refuses a bound token sent as Bearer. Without a proof (no SubtleCrypto
        // on an HTTP origin) the request goes out unauthenticated and its 401
        // says so, with no refresh spent on it.
        const proof = await self._buildProofForRequest(request, accessToken);
        if (proof) {
          request.headers.set('Authorization', `DPoP ${accessToken}`);
          request.headers.set('DPoP', proof);
        }
        return request;
      },
      onResponse: async ({ request, response }: { request: Request; response: Response }) => {
        const newNonce = response.headers.get('DPoP-Nonce');
        if (newNonce && newNonce !== self._dpopNonce) {
          self._dpopNonce = newNonce;
          void self._persistDpopNonce(newNonce);
        }

        // Learn the clock skew from the server's `Date` header BEFORE any retry
        // or refresh below, so a proof rejected for a bad `iat` is rebuilt with
        // the corrected offset on the very next attempt (no logout loop). We
        // recompute each time so a clock that changes mid-session self-heals.
        //
        // `Date` is NOT CORS-safelisted: in a browser this reads `null` unless
        // sdk-api lists it in `exposeHeaders`. Dropping it there silently
        // disables every line below and hands a drifting server clock a mass
        // logout - which is exactly what it did until 2026-09-02.
        //
        // A GET/HEAD answer can come from the browser cache with the `Date` of
        // the moment it was stored: learning from it pins `iat` to that moment
        // and every proof after it fails `iat-skew`. So learn only from answers
        // no cache hands back - another method, or a 401 (the `iat-skew`
        // rejection of a GET is one, and its retry below needs the offset).
        const requestMethod = request.method.toUpperCase();
        const fromNetwork = (requestMethod !== 'GET' && requestMethod !== 'HEAD') || response.status === 401;
        const serverDate = fromNetwork ? response.headers.get('Date') : null;
        if (serverDate) {
          const serverSec = Math.floor(Date.parse(serverDate) / 1000);
          // Only learn the offset from a PLAUSIBLE absolute server time (the
          // server clock is always ~now). This still compensates any local-clock
          // skew (the offset is server-local), but ignores a garbage/hostile
          // `Date` (epoch, year 2099, a CDN error page's wrong clock) that would
          // otherwise poison every proof's `iat` and wedge auth. Window: 2020-2100.
          if (Number.isFinite(serverSec) && serverSec > 1_577_836_800 && serverSec < 4_102_444_800) {
            const offset = serverSec - Math.floor(Date.now() / 1000);
            if (offset !== self._clockOffsetSec) {
              self._clockOffsetSec = offset;
              setServerClockOffset(offset);
              void self._persistDpopClockOffset(offset);
            }
          }
        }

        // The server announces the retirement of the API version this client
        // calls with `Deprecation` and `Sunset` (sdk-api exposes both to a
        // browser). Nothing else changes: the request was served.
        if (!self._deprecationWarned && response.headers.get('Deprecation')) {
          self._deprecationWarned = true;
          const sunset = response.headers.get('Sunset');
          const guide = /<([^>]+)>/.exec(response.headers.get('Link') ?? '')?.[1];
          self._log.warn(
            `[PollarClient] The Pollar API version this SDK calls is deprecated${sunset ? ` and retires on ${sunset}` : ''}. ` +
              `Upgrade @pollar/core to the current release${guide ? `: ${guide}` : '.'}`,
          );
        }

        if (response.status === 402 && !self._creditsWarned) {
          self._creditsWarned = true;
          self._log.warn(
            "[PollarClient] Pollar refuses this app's billable features (402): it is out of credits (SDK_CREDITS_INSUFFICIENT) or has an overdue statement (SDK_BILLING_OVERDUE). Top up or pay it in the Pollar dashboard.",
          );
        }

        const conflict = response.status === 409 ? await responseErrorCode(response) : undefined;
        // Turned on from another device since it was read here: the next attempt prompts.
        if (conflict === 'SDK_PASSKEY_SIGNATURE_REQUIRED') self._passkeyApprover.remember(null);
        if (conflict === 'SDK_PASSKEY_SETUP_REQUIRED' || conflict === 'SDK_PASSKEY_NOT_IN_WALLET') {
          self._emit(self._passkeySetupListeners, 'onPasskeySetupRequired');
        }
        if (conflict === 'SDK_WALLET_RECOVERY_REQUIRED') {
          self._emitWalletRecoveryRequired();
        }

        if (response.status !== 401) return self._logHttp(request, response);

        // Case-insensitive: RFC 9449 carries this as `error="use_dpop_nonce"`,
        // but header casing isn't guaranteed end-to-end (a proxy/CDN can rewrite
        // it). A case-sensitive match would misclassify the nonce challenge as a
        // plain token-expiry 401 -> a pointless refresh and, for a POST, no retry
        // (POSTs don't auto-retry after a token refresh), surfacing as a spurious
        // failure on the first DPoP request behind such infra.
        const wwwAuth = response.headers.get('WWW-Authenticate') ?? '';
        const isNonceChallenge = wwwAuth.toLowerCase().includes('use_dpop_nonce');

        // A rejected proof is not an expired token, and refreshing cannot fix
        // it: the server refused the proof itself, having never processed the
        // request. Treating it as an expiry (the default 401 path) burns a
        // refresh per occurrence, which on a polling loop is enough to hit the
        // /auth/refresh rate limit and take the session down with it. Retrying is
        // all it needs - `_retryRequest` mints a brand-new proof, and for
        // `iat-skew` that proof carries the offset just learned above.
        const dpopReason = isNonceChallenge ? null : await self._dpopRejectionReason(response);
        const isProofRejected = dpopReason === 'jti-replay' || dpopReason === 'iat-skew';

        // The refresh endpoint has special handling: don't recursively trigger
        // refresh from inside itself. But DO honor a nonce challenge or a
        // rejected proof - the fresh `DPoP-Nonce` and the corrected clock offset
        // were both captured above, so a single retry succeeds. Any other 401 (RT
        // expired, reused, invalid) propagates to `_doRefresh` which clears the
        // session. Letting a rejected proof reach that path is a logout for a
        // condition the client can fix by itself, and when the cause is the
        // server's clock it is a logout for every user at once.
        if (request.url.includes('/auth/refresh')) {
          if (isNonceChallenge || isProofRejected) return self._logHttp(request, await self._retryRequest(request));
          return self._logHttp(request, response);
        }

        if (!isNonceChallenge && !isProofRejected) {
          // Not every 401 is an expired token. A login endpoint answers one for
          // a login session that expired or was already used, and a request
          // that carried no token has none to renew. Refreshing on either would
          // spend, and on a failure end, the session the user still holds.
          if (isLoginPath(request.url, self.basePath) || !request.headers.has('Authorization')) {
            return self._logHttp(request, response);
          }
          try {
            await self.refresh();
          } catch {
            return self._logHttp(request, response);
          }
          // Token-expired retries (post-refresh) are only safe for idempotent
          // methods. POST/PUT/DELETE/PATCH might have already executed
          // server-side before auth was rejected - replaying could duplicate
          // effects (double-create a transaction, etc.). The original 401
          // bubbles up so the caller decides; the access token is now fresh,
          // so a manual retry by the caller will succeed. Nonce-challenge and
          // rejected-proof 401s don't go through this branch (the server
          // rejected the proof before the handler ran, so it processed
          // nothing), which is why any method retries safely above.
          const method = request.method.toUpperCase();
          if (method !== 'GET' && method !== 'HEAD') {
            return self._logHttp(request, response);
          }
        }
        return self._logHttp(request, await self._retryRequest(request));
      },
    });
  }

  /**
   * Logs the final outcome of an SDK API call exactly once: successes (`2xx`) at
   * `debug` (method + path + status, no body), failures (`4xx`/`5xx`) at `error`
   * with the redacted request body and the response error body. Returns the
   * response so it can be chained at the middleware's return points. The error
   * body is read off a synchronous `clone()` so it never disturbs the body the
   * caller consumes.
   */
  private _logHttp(request: Request, response: Response): Response {
    const path = this._httpPath(request.url);
    const label = `[PollarClient:http] ${request.method.toUpperCase()} ${path} ${response.status}`;
    if (response.ok) {
      this._log.debug(label);
    } else {
      void this._logHttpError(label, request, response.clone());
    }
    return response;
  }

  /** Reads the redacted request body + JSON response body and logs at `error`. */
  private async _logHttpError(label: string, request: Request, response: Response): Promise<void> {
    let requestBody: unknown;
    const cached = this._requestBodyCache.get(request);
    if (cached) {
      try {
        requestBody = redactBody(JSON.parse(new TextDecoder().decode(cached)));
      } catch {
        // Non-JSON / unparseable body - omit it rather than log raw bytes.
      }
    }

    let responseBody: unknown;
    if ((response.headers.get('content-type') ?? '').includes('application/json')) {
      try {
        // Recursively redact: an error response can carry nested token material
        // (e.g. `content.token.accessToken`) that the shallow request redactor
        // wouldn't catch. Never log a raw response body.
        responseBody = redactDeep(await response.json());
      } catch {
        // Body already consumed or not valid JSON - omit it.
      }
    }

    this._log.error(label, {
      ...(requestBody !== undefined ? { requestBody } : {}),
      ...(responseBody !== undefined ? { responseBody } : {}),
    });
  }

  /** Strips origin + the `/vN` version prefix from a request URL for compact logs. */
  private _httpPath(url: string): string {
    try {
      const { pathname } = new URL(url);
      return /^\/v\d+\//.test(pathname) ? pathname.slice(pathname.indexOf('/', 1)) : pathname;
    } catch {
      return url;
    }
  }

  /**
   * Persist the newest `DPoP-Nonce` so the next page load can sign its first
   * proof with it. Fire-and-forget and failure-tolerant: the nonce is a latency
   * optimization, and a client that loses it just pays one challenge + retry.
   */
  private async _persistDpopNonce(nonce: string): Promise<void> {
    if (this._apiKeyHash === null || nonce.length > MAX_DPOP_NONCE) return;
    try {
      await this._storage.set(dpopNonceStorageKey(this._apiKeyHash), nonce);
    } catch (err) {
      this._log.debug('[PollarClient] Could not persist the DPoP nonce', err);
    }
  }

  /**
   * Persist the learned clock offset so the next page load signs its first proof
   * already corrected. Same fire-and-forget contract as the nonce: losing it
   * costs one rejected request, which `onResponse` then heals.
   */
  private async _persistDpopClockOffset(offsetSec: number): Promise<void> {
    if (this._apiKeyHash === null || Math.abs(offsetSec) > MAX_DPOP_CLOCK_OFFSET_SEC) return;
    try {
      await this._storage.set(dpopClockOffsetStorageKey(this._apiKeyHash), String(offsetSec));
    } catch (err) {
      this._log.debug('[PollarClient] Could not persist the DPoP clock offset', err);
    }
  }

  private async _buildProofForRequest(request: Request, accessToken: string | undefined): Promise<string | null> {
    try {
      const htu = request.url.split('?')[0]!.split('#')[0]!;
      return await buildProof(
        {
          htm: request.method,
          htu,
          ...(accessToken ? { accessToken } : {}),
          ...(this._dpopNonce !== null ? { nonce: this._dpopNonce } : {}),
          clockOffsetSec: this._clockOffsetSec,
        },
        this._keyManager,
      );
    } catch (err) {
      this._log.warn('[PollarClient] DPoP proof build failed', err);
      return null;
    }
  }

  /**
   * Why sdk-api rejected the DPoP proof on this 401, or `null` if it did not.
   *
   * The distinction matters because the default 401 path assumes an expired
   * access token and spends a `/auth/refresh` on it. Two reasons are neither -
   * the server refused the proof and never ran the handler, so the token is fine
   * and a refresh only burns rate-limit budget:
   *   - `jti-replay`: the proof was already spent. A fresh one is all it needs.
   *   - `iat-skew`: the proof's `iat` fell outside the server's window. By the
   *     time the caller reads this, `onResponse` has already re-learned the
   *     offset from the same response's `Date`, so the retry signs a proof the
   *     server accepts.
   * Every other DPoP failure (thumbprint mismatch, `ath` mismatch) genuinely can
   * be fixed by re-issuing a token bound to the current key, so those keep the
   * refresh.
   *
   * Reads a `clone()`, so the caller's body stays untouched. Any parse failure
   * answers `null` and leaves the existing behaviour in place.
   */
  private async _dpopRejectionReason(response: Response): Promise<string | null> {
    try {
      const body: unknown = await response.clone().json();
      if (stringField(body, 'code') !== 'SDK_AUTH_DPOP_INVALID') return null;
      return stringField(body, 'reason') ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Mints a fresh DPoP proof for a request the transport layer is about to
   * re-send after a network failure (see `resignRetry` in `api/client.ts`).
   *
   * The retry there is a `request.clone()`, which copies the `DPoP` header the
   * failed attempt already spent; re-sending it is a `jti` replay and the server
   * rejects it with 401 even though the original failure was purely a dropped
   * connection. Rebuilding the proof (and re-reading the access token, which a
   * concurrent refresh may have rotated in the meantime) is what makes the retry
   * actually retry.
   *
   * Returns `null` when the request can no longer be signed - no session (a
   * concurrent logout) or no DPoP key - so the caller drops the retry instead of
   * replaying revoked credentials. Only reached for GET/HEAD, so there is no
   * body to carry over.
   */
  private async _resignForRetry(request: Request): Promise<Request | null> {
    // Not proof-bound (a public endpoint, or a request sent without a token):
    // nothing is single-use, so the clone can be replayed as-is.
    if (!request.headers.has('DPoP')) return request;

    const accessToken = this._session?.token?.accessToken;
    if (!accessToken) return null;

    const proof = await this._buildProofForRequest(request, accessToken);
    if (!proof) return null;

    const headers = new Headers(request.headers);
    headers.set('Authorization', `DPoP ${accessToken}`);
    headers.set('DPoP', proof);
    return new Request(request, { headers });
  }

  private async _retryRequest(originalRequest: Request): Promise<Response> {
    // Rebuild instead of clone(): the original's body stream was consumed by
    // the first fetch() and clone() would throw `Request body is already used`.
    // openapi-fetch runs onResponse a single time per request, so no
    // RETRIED_HEADER guard is needed - the retry's response is returned to
    // the caller directly and never re-enters this middleware.
    const headers = new Headers(originalRequest.headers);
    const isRefresh = originalRequest.url.includes('/auth/refresh');

    if (isRefresh) {
      // Token-endpoint proof per RFC 9449 section 5 / section 6.1: NO `ath`, NO
      // Authorization header. Mirrors the initial-request branch in
      // `onRequest`. The DPoP header is rebuilt so it picks up the fresh
      // server-issued nonce captured in `onResponse`.
      const proof = await this._buildProofForRequest(originalRequest, undefined);
      headers.delete('Authorization');
      if (proof) headers.set('DPoP', proof);
      else headers.delete('DPoP');
    } else {
      // Strip any stale auth copied from the original request FIRST: if the
      // session was cleared between the original send and this retry (e.g. a
      // concurrent logout), `accessToken` is undefined and we must NOT replay the
      // old - now revoked - Authorization/DPoP headers. Mirrors the refresh
      // branch above, which always deletes them.
      headers.delete('Authorization');
      headers.delete('DPoP');
      const accessToken = this._session?.token?.accessToken;
      if (accessToken) {
        const proof = await this._buildProofForRequest(originalRequest, accessToken);
        if (proof) {
          headers.set('Authorization', `DPoP ${accessToken}`);
          headers.set('DPoP', proof);
        }
      }
    }

    // Never attach a body to a GET/HEAD retry - the Fetch API (and RN's
    // polyfill) throws "Body not allowed for GET or HEAD requests". This is
    // the retry that the `/auth/session/resume` GET hits after a DPoP nonce
    // challenge.
    const retryMethod = originalRequest.method.toUpperCase();
    const retryBodyAllowed = retryMethod !== 'GET' && retryMethod !== 'HEAD';
    const cachedBody = retryBodyAllowed ? this._requestBodyCache.get(originalRequest) : undefined;
    const retried = new Request(originalRequest.url, {
      method: originalRequest.method,
      headers,
      body: cachedBody && cachedBody.byteLength > 0 ? cachedBody : null,
      credentials: originalRequest.credentials,
      mode: originalRequest.mode,
      redirect: originalRequest.redirect,
      referrer: originalRequest.referrer,
      integrity: originalRequest.integrity,
      // Preserve cancellation: the original may carry an AbortSignal (e.g. the
      // `/auth/session/resume` GET, which `destroy()` aborts). Without this the
      // retried fetch would ignore aborts and could write state after teardown.
      signal: originalRequest.signal,
    });
    // Bound this retry too: it calls `fetch` directly, bypassing the timeout/retry wrapper openapi-fetch is
    // configured with. It waits as long as the first attempt was allowed to: a call that asked for a longer budget
    // (a submit, a login, a provider or chain call the server makes before it answers) keeps it here, where the
    // transport has already stripped the header that carried it.
    const budgetMs = this._requestBudgetMs.get(originalRequest) ?? this._requestTimeoutMs;
    return fetchWithTimeout(retried, budgetMs, this._fetch);
  }

  // --- Refresh (race-safe singleton) ---------------------------------------

  /**
   * Coalesce concurrent refresh attempts. The first caller does the work;
   * everyone else awaits the same promise and sees the new tokens.
   */
  refresh(): Promise<void> {
    if (this._destroyed) return Promise.resolve();
    if (this._refreshPromise) return this._refreshPromise;
    // A deferred refresh waits for its retry timer: every 401 in that window
    // asking again would only spend the limit that is already exhausted.
    if (Date.now() < this._refreshRetryAt) {
      return Promise.reject(new Error('Refresh deferred: /auth/refresh is rate limited or unavailable'));
    }
    this._refreshPromise = this._underRefreshLock((locked) => this._doRefresh(locked)).finally(() => {
      this._refreshPromise = null;
    });
    return this._refreshPromise;
  }

  /**
   * Run a refresh while holding the origin-wide lock of this API key, where the
   * runtime has Web Locks (browsers; React Native has none and runs it at once).
   * A refresh token is single-use and every tab of the origin holds the same
   * one, so two tabs refreshing together send it twice: the second answer can
   * be a token the server already revoked, and the last tab to write persists
   * it. Under the lock the second tab waits, then takes the first one's result
   * from storage (see `_adoptStoredRotation`).
   *
   * The wait is bounded: a tab that never releases the lock must not stop the
   * others from refreshing, so past the bound the refresh runs without it.
   */
  private async _underRefreshLock(run: (locked: boolean) => Promise<void>): Promise<void> {
    const locks: LockManager | undefined = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks || typeof locks.request !== 'function' || this._apiKeyHash === null) return run(false);
    const wait = timeoutController(this._requestTimeoutMs * 2 + 5_000);
    let entered = false;
    try {
      return await locks.request(`pollar:${this._apiKeyHash}:refresh`, { signal: wait.signal }, () => {
        entered = true;
        wait.clear();
        return run(true);
      });
    } catch (err) {
      if (entered) throw err;
      this._log.debug('[PollarClient] Refresh lock not acquired; refreshing without it', err);
      return run(false);
    } finally {
      wait.clear();
    }
  }

  /**
   * Under the refresh lock: take the token another document of this origin
   * rotated while this one waited for the lock. Returns true when that token is
   * still fresh, so no `/auth/refresh` is needed at all.
   *
   * Only a row of this same session with a LATER expiry is taken. A row that is
   * not later is older than what this client holds (its own last write may have
   * failed), and adopting it would put a spent refresh token back in use.
   */
  private async _adoptStoredRotation(gen: number): Promise<boolean> {
    let stored: PollarPersistedSession | null;
    try {
      stored = await readStorage(this._storage, this.apiKeyHash, this._log);
    } catch {
      return false;
    }
    const held = this._session;
    if (this._destroyed || this._sessionGeneration !== gen || !held || !stored) return false;
    if (stored.clientSessionId !== held.clientSessionId) return false;
    if (stored.token.refreshToken === held.token.refreshToken || stored.token.expiresAt <= held.token.expiresAt) return false;
    this._session = { ...held, token: stored.token };
    this._log.info('[PollarClient] Took the token another tab refreshed');
    if (this._serverNowSec() >= stored.token.expiresAt - REFRESH_SKEW_SECONDS) return false;
    if (this._authState.step === 'authenticated') {
      this._setAuthState({ ...this._authState, session: this._session });
    }
    this._scheduleNextRefresh();
    return true;
  }

  /**
   * The server's current time, in seconds: the device clock plus the offset
   * learned from the server's `Date` header (0 until a response taught one).
   * Token expiries are stamped by the server, so they are compared against
   * this and not against a device clock that may be minutes or hours off.
   */
  private _serverNowSec(): number {
    const offset = Number.isFinite(this._clockOffsetSec) ? this._clockOffsetSec : 0;
    return Math.floor(Date.now() / 1000) + offset;
  }

  /**
   * Tear down the session ONLY if it's still the one identified by `gen`. A
   * refresh that fails AFTER a logout/login landed must not `_clearSession()` -
   * that would wipe a session it no longer owns (the new login's, or re-clear an
   * already-cleared one). Used by `_doRefresh`'s error branches.
   */
  private async _clearIfCurrent(gen: number): Promise<void> {
    if (!this._destroyed && this._sessionGeneration === gen) await this._clearSession();
  }

  private async _doRefresh(locked = false): Promise<void> {
    // Snapshot the session identity before the network round-trip. If a logout
    // or a fresh login lands while `/auth/refresh` is in flight, the generation
    // changes and we discard the rotated token below instead of resurrecting a
    // revoked session or clobbering a newer one.
    const gen = this._sessionGeneration;
    if (locked && this._session && (await this._adoptStoredRotation(gen))) return;
    const refreshToken = this._session?.token?.refreshToken;
    if (!refreshToken) {
      this._log.warn('[PollarClient] Refresh skipped: no refresh token in session');
      // Only tear down if we actually hold a session. `refresh()` is public and
      // reachable with no session at all (a consumer calling it on a cold
      // client); tearing down then would remove the shared row of a session
      // this client never owned and log every other document out.
      if (this._session) await this._clearSession();
      throw new Error('No refresh token available');
    }

    const refreshCall = () => this._api.POST('/auth/refresh', { body: { refreshToken } });
    let data: Awaited<ReturnType<typeof refreshCall>>['data'];
    let error: Awaited<ReturnType<typeof refreshCall>>['error'];
    let response: Response | undefined;
    try {
      ({ data, error, response } = await refreshCall());
    } catch (err) {
      // A transient transport failure (timeout / dropped connection) must NOT
      // tear down the session: the refresh token is almost certainly still
      // valid - the network just hiccuped - so clearing here would log the user
      // out over a momentary stall. Keep the session and rethrow a catchable
      // error and retry soon: the server may have rotated the token before the
      // answer was lost, and it only accepts the old one again for 30 seconds
      // (`REFRESH_ROTATION_GRACE_MS` in sdk-api) before revoking the family.
      // A browser reports an answer it cannot read (a proxy's 502 or 429 without
      // CORS headers) as this same `TypeError`.
      // Genuine refresh failures (4xx other than 429, malformed) still clear, below.
      if (isRetryableTransportError(err)) {
        const delayMs = this._deferRefresh(gen, undefined);
        this._log.warn(
          `[PollarClient] /auth/refresh got no answer; keeping session, retrying in ${Math.ceil(delayMs / 1000)}s`,
          err,
        );
        throw err;
      }
      this._log.error('[PollarClient] /auth/refresh request threw', err);
      await this._clearIfCurrent(gen);
      throw err;
    }

    if (error || !data) {
      // A rate limit or a server failure says nothing about the refresh token.
      // Clearing on it logs out every user behind one IP the moment they renew
      // together, and sends them all to log in again against a stricter limit.
      const status = response?.status ?? 0;
      if (status === 429 || status >= 500) {
        const delayMs = this._deferRefresh(gen, response);
        this._log.warn(
          `[PollarClient] /auth/refresh answered ${status}; keeping session, retrying in ${Math.ceil(delayMs / 1000)}s`,
        );
        throw new Error(`Refresh deferred (${status})`);
      }
      this._log.error('[PollarClient] /auth/refresh returned error', { error: redactDeep(error) });
      await this._clearIfCurrent(gen);
      throw new Error('Refresh failed');
    }
    const successData = data;
    if (!successData.success || !successData.content?.token) {
      // Don't log `successData` - its `content.token` would write access/refresh
      // tokens to the console. Log only the non-sensitive shape.
      this._log.error('[PollarClient] /auth/refresh response malformed', {
        success: successData.success,
        hasToken: !!successData.content?.token,
      });
      await this._clearIfCurrent(gen);
      throw new Error('Refresh response malformed');
    }

    const newToken = successData.content.token;
    if (
      typeof newToken.accessToken !== 'string' ||
      typeof newToken.refreshToken !== 'string' ||
      // `typeof NaN === 'number'`, so a `typeof` check lets NaN/Infinity through:
      // require a finite, positive Unix-seconds value.
      !Number.isFinite(newToken.expiresAt) ||
      newToken.expiresAt <= 0
    ) {
      // Log the field TYPES, never the token values themselves (`expiresAt` is a
      // timestamp, not a secret, so its value is safe to log).
      this._log.error('[PollarClient] /auth/refresh token shape invalid', {
        accessToken: typeof newToken.accessToken,
        refreshToken: typeof newToken.refreshToken,
        expiresAt: newToken.expiresAt,
      });
      await this._clearIfCurrent(gen);
      throw new Error('Refresh response token shape invalid');
    }
    this._refreshFailStreak = 0;
    this._refreshRetryAt = 0;
    // Sanity (non-fatal): `expiresAt` is Unix SECONDS. A value implausibly far
    // ahead (e.g. the server mistakenly sending milliseconds) would silently
    // disable proactive refresh - the scheduler clamps the huge delay - so the
    // token would only ever be refreshed reactively on a 401. Surface it.
    if (newToken.expiresAt > Math.floor(Date.now() / 1000) + 400 * 24 * 60 * 60) {
      this._log.warn('[PollarClient] /auth/refresh expiresAt is implausibly far ahead (seconds vs ms?)', {
        expiresAt: newToken.expiresAt,
      });
    }

    // Discard the result if the session was torn down or replaced (logout / new
    // login), or the client was destroyed, while the request was in flight -
    // writing it back would undo a logout or re-arm a timer post-teardown.
    if (this._destroyed || this._sessionGeneration !== gen || !this._session) {
      this._log.info('[PollarClient] Refresh result discarded: session changed during refresh');
      return;
    }

    this._session = { ...this._session, token: newToken };
    try {
      await this._persistSession(gen, this._session);
      this._log.info('[PollarClient] Tokens refreshed');
    } catch (err) {
      this._log.error('[PollarClient] Failed to persist refreshed session', err);
      // In-memory state is still updated; the session works for this
      // process but won't survive reload. Don't clear - that'd surprise
      // the user with a logout for what's essentially a storage hiccup.
    }

    // Re-check after the awaited write - a logout could have landed during it.
    if (this._destroyed || this._sessionGeneration !== gen) return;

    // Emit the rotated session so getAuthState()/onAuthStateChange consumers
    // observe the fresh token. The SDK's own requests read `_session`
    // directly and already see the rotation, but external readers (e.g. code
    // that forwards the access token to a customer backend, or a
    // `getFreshAccessToken` helper that awaits an onAuthStateChange emission)
    // only see `_authState` - without this they keep handing out the stale,
    // now-expired token. Preserve `step`/`verified`; only swap the session.
    if (this._authState.step === 'authenticated') {
      this._setAuthState({ ...this._authState, session: this._session });
    }
    this._scheduleNextRefresh();
  }

  /**
   * Arm the retry of a refresh the server deferred (429/5xx) and return its
   * delay: the server's `Retry-After` when present (the only rate-limit header
   * sdk-api exposes to browsers), else a 1s -> 30s backoff, plus jitter.
   */
  private _deferRefresh(gen: number, response: Response | undefined): number {
    this._refreshFailStreak++;
    const retryAfterMs = parseRetryAfterMs(response?.headers.get('Retry-After'));
    const fallbackMs = Math.min(1_000 * 2 ** (this._refreshFailStreak - 1), 30_000);
    const delayMs = retryAfterDelayMs(retryAfterMs ?? fallbackMs, 1_000, 120_000);
    this._refreshRetryAt = Date.now() + delayMs;
    if (!this._destroyed && this._sessionGeneration === gen) {
      this._clearRefreshTimer();
      this._refreshTimer = setTimeout(() => {
        this._refreshRetryAt = 0;
        void this._maybeProactiveRefresh();
      }, delayMs);
    }
    return delayMs;
  }

  // --- Silent refresh scheduler ------------------------------------------------

  /**
   * Arm a single setTimeout to fire shortly before the current access token
   * expires. Idempotent - clearing any previous timer first. Safe to call
   * from any session-write site (initial login, restore-from-storage, after
   * a successful rotation). No-op if there's no session in memory.
   *
   * Browser/RN background-tab throttling makes long-running setTimeouts
   * unreliable on their own; the `visibilitychange` listener compensates by
   * re-invoking `_maybeProactiveRefresh` whenever the app comes back to the
   * foreground, catching any timer that fired late or never fired at all.
   */
  private _scheduleNextRefresh(): void {
    this._clearRefreshTimer();
    if (this._destroyed) return;
    const expiresAt = this._session?.token?.expiresAt;
    if (typeof expiresAt !== 'number') return;
    // Clamp to the 32-bit setTimeout ceiling: a delay past ~24.8 days overflows
    // and fires immediately, which a bogus/huge `expiresAt` would turn into a
    // tight reschedule loop. Real AT TTLs are minutes, so this only guards bad data.
    const MAX_TIMEOUT_MS = 2_147_483_647;
    const dueInMs = Math.min(MAX_TIMEOUT_MS, Math.max(0, (expiresAt - this._serverNowSec() - REFRESH_SKEW_SECONDS) * 1000));
    this._refreshTimer = setTimeout(() => {
      void this._maybeProactiveRefresh();
    }, dueInMs);
  }

  /**
   * Decide whether to actually run a refresh right now. Called both from the
   * scheduler timer and from the visibility-change listener.
   *
   * Skip if:
   *   - no session / no RT (nothing to refresh)
   *   - app is hidden - wait for the visibility listener to re-trigger us
   *   - `maxIdleMs` configured and no client request since that window - let
   *     the next reactive 401-refresh handle it whenever the user comes back
   *   - the AT still has more than `REFRESH_SKEW_SECONDS` of life - reschedule
   *
   * Otherwise call `refresh()`, which uses the existing in-flight singleton
   * so we never collide with a reactive 401-triggered refresh. On a genuine
   * failure `_doRefresh` clears the session (listeners see `step:'idle'`); on a
   * transient network timeout it keeps the session and rejects - we just log and
   * leave it for the next reactive refresh / foreground re-trigger. A 429/5xx
   * also keeps it, and `_deferRefresh` has already armed the retry.
   */
  private async _maybeProactiveRefresh(): Promise<void> {
    if (this._destroyed) return;
    if (!this._session?.token?.refreshToken) return;
    if (!this._visibilityProvider.isVisible()) return;
    if (this._maxIdleMs !== undefined && Date.now() - this._lastRequestAt > this._maxIdleMs) return;
    const expiresAt = this._session.token.expiresAt;
    if (this._serverNowSec() < expiresAt - REFRESH_SKEW_SECONDS) {
      this._scheduleNextRefresh();
      return;
    }
    try {
      await this.refresh();
    } catch (err) {
      this._log.warn('[PollarClient] Proactive refresh failed', err);
    }
  }

  private _clearRefreshTimer(): void {
    if (this._refreshTimer !== null) {
      clearTimeout(this._refreshTimer);
      this._refreshTimer = null;
    }
  }

  // --- Wallet provisioning watch -----------------------------------------------

  /**
   * Subscribe to the on-chain readiness of the platform-managed Stellar wallet.
   *
   * Under async provisioning login returns before the account is on the ledger,
   * so this is how a UI knows when to stop showing "preparing your account" and
   * when a payment will actually be accepted. Replays the current value on
   * subscribe (same contract as {@link onAuthStateChange}), so a late subscriber
   * is never left waiting for a transition that already happened.
   *
   * Emits only on CHANGE. A wallet that was already READY at login emits READY
   * once, on subscribe, and never again. A wallet its app has not funded reports
   * FAILED with `getWallet().unfunded` set, and that flag appearing or going is a
   * change too. A subscriber that comes before the
   * session exists (a mount-time effect on a cold start) hears its first value
   * when the restore lands.
   */
  onWalletStateChange(cb: (provisioning: WalletProvisioning) => void): () => void {
    this._walletStateListeners.add(cb);
    const current = this._session?.wallet?.provisioning;
    if (current) this._replay(cb, 'onWalletStateChange', current);
    return () => this._walletStateListeners.delete(cb);
  }

  /**
   * Report a `provisioning` change that arrived with a whole session rather
   * than through the watch: a restore from storage (cold start, or a sibling
   * tab persisting the value ITS poll found), or a fresh login. Without this the
   * watch is the only emitter, and a value that reached `_session` any other
   * way never reaches a subscriber - `_applyWalletProvisioning` then sees the
   * value already in place and rightly stays quiet.
   *
   * A different wallet counts as a change even at the same value, so a
   * login-over-login as another user is reported.
   */
  private _emitWalletStateIfChanged(prev: PollarPersistedSession | null, next: PollarPersistedSession | null): void {
    const value = next?.wallet?.provisioning;
    if (!value) return;
    if (
      value === prev?.wallet?.provisioning &&
      !!next?.wallet?.unfunded === !!prev?.wallet?.unfunded &&
      next?.wallet?.address === prev?.wallet?.address
    )
      return;
    this._dispatchWalletState(value);
  }

  private _dispatchWalletState(value: WalletProvisioning): void {
    this._emit(this._walletStateListeners, 'onWalletStateChange', value);
  }

  /**
   * Hand a value to every listener of a store, each isolated from the rest.
   * Every emit goes through here: the dispatch runs inside the call that logs
   * in, logs out, signs or submits, so a subscriber that throws must neither
   * fail that call nor cost the listeners after it the value.
   */
  private _emit<A extends unknown[]>(listeners: Iterable<(...args: A) => void>, name: string, ...args: A): void {
    for (const cb of listeners) {
      try {
        cb(...args);
      } catch (err) {
        this._log.error(`[PollarClient] ${name} listener threw`, err);
      }
    }
  }

  /**
   * The current value for a listener that just subscribed. The replay runs
   * inside subscribe, so a callback that throws would take the unsubscribe
   * handle down with it and leave itself registered.
   */
  private _replay<A extends unknown[]>(cb: (...args: A) => void, name: string, ...args: A): void {
    try {
      cb(...args);
    } catch (err) {
      this._log.error(`[PollarClient] ${name} listener threw on replay`, err);
    }
  }

  /**
   * Ask the server where the wallet's on-chain account stands, right now, and
   * store the answer.
   *
   * The watch below calls this on a schedule; it is public because a host that
   * knows better than a timer (a screen the user just opened, a pull to refresh)
   * should not have to wait for the next tick. Returns null when there is no
   * session or the server could not answer - never throws, since a readiness
   * check failing is not a reason to break the caller's flow.
   */
  async refreshWalletState(): Promise<WalletProvisioning | null> {
    if (!this._session) return null;
    const gen = this._sessionGeneration;
    const seq = ++this._provisioningSeq;
    try {
      const { data } = await this._api.GET('/wallet/state');
      await this._addStateWallets(gen, data?.content?.wallets);
      const provisioning = data?.content?.provisioning;
      // A value outside the union would be persisted and then rejected by
      // `isValidSession` on the next reload, costing the user the session over a
      // field they never asked about. Keep what we have instead.
      if (!isWalletProvisioning(provisioning)) {
        if (provisioning !== undefined) {
          this._log.warn('[PollarClient] /wallet/state returned an unknown provisioning value; ignoring', {
            provisioning,
          });
        }
        return null;
      }
      await this._applyWalletProvisioning(gen, seq, provisioning, data?.content?.unfunded === true);
      if (this._destroyed || this._sessionGeneration !== gen) return null;
      // Answer with what the wallet reports NOW, not with a response that lost
      // the race: the watch stops on READY/FAILED, and telling it CREATING after
      // a newer check already landed READY would keep it polling a finished job.
      return this._session?.wallet?.provisioning ?? provisioning;
    } catch (err) {
      this._log.debug('[PollarClient] wallet state check failed', err);
      return null;
    }
  }

  /**
   * Add to the session the wallets `/wallet/state` lists that it does not hold
   * yet. The login lists the wallets that exist when it answers; a co-signed
   * account the device derives afterwards (a chain the app enabled) only
   * reaches a live session here. Entries already held are kept as they are,
   * since the login's copy carries fields this answer does not.
   */
  private async _addStateWallets(gen: number, listed: PollarApplicationConfigContent['wallet'][] | undefined): Promise<void> {
    if (!listed || this._destroyed || this._sessionGeneration !== gen || !this._session) return;
    const held = this._session.wallets ?? [this._session.wallet];
    const same = (a: string | null | undefined, b: string | null | undefined) =>
      !!a && !!b && (a.startsWith('0x') ? a.toLowerCase() === b.toLowerCase() : a === b);
    const added = listed
      .map(toPersistedWallet)
      .filter(
        (w) => w.address && !held.some((h) => (h.chain ?? 'STELLAR') === (w.chain ?? 'STELLAR') && same(h.address, w.address)),
      );
    if (added.length === 0) return;

    this._session = { ...this._session, wallets: [...held, ...added] };
    try {
      await this._persistSession(gen, this._session);
    } catch (err) {
      this._log.error('[PollarClient] Failed to persist the wallets listed by /wallet/state', err);
    }
    if (this._destroyed || this._sessionGeneration !== gen) return;
    if (this._authState.step === 'authenticated') {
      this._setAuthState({ ...this._authState, session: this._session });
    }
  }

  /**
   * Write a new provisioning value into the session and tell everyone.
   *
   * Both the back-compat `wallet` and the matching `wallets[]` entry are updated
   * so the two can never disagree - a caller reading `getWallets()` would
   * otherwise still see CREATING after `getWallet()` went READY.
   *
   * `unfunded` rides with FAILED only: it says why the account is off the
   * ledger, and any other value drops it.
   */
  private async _applyWalletProvisioning(
    gen: number,
    seq: number,
    provisioning: WalletProvisioning,
    unfunded = false,
  ): Promise<void> {
    if (this._destroyed || this._sessionGeneration !== gen || !this._session) return;
    // Two checks can be in flight at once - the watch runs on its own schedule
    // while `refreshWalletState()` is public - and they can resolve out of
    // order. Applying the older one would walk READY back to CREATING, telling
    // the app to keep waiting for an account that already landed.
    // `_sessionGeneration` cannot catch this: a resume-driven FAILED -> CREATING
    // -> READY recovery is legitimate within one generation.
    if (seq < this._provisioningAppliedSeq) return;
    this._provisioningAppliedSeq = seq;
    const waitsForFunding = provisioning === 'FAILED' && unfunded;
    if (this._session.wallet.provisioning === provisioning && !!this._session.wallet.unfunded === waitsForFunding) return;

    const address = this._session.wallet.address;
    const stamped = (w: PollarPersistedWallet): PollarPersistedWallet => {
      const next: PollarPersistedWallet = { ...w, provisioning, existsOnStellar: provisioning === 'READY' };
      if (waitsForFunding) next.unfunded = true;
      else delete next.unfunded;
      return next;
    };
    this._session = {
      ...this._session,
      wallet: stamped(this._session.wallet),
      ...(this._session.wallets ? { wallets: this._session.wallets.map((w) => (w.address === address ? stamped(w) : w)) } : {}),
    };

    try {
      await this._persistSession(gen, this._session);
    } catch (err) {
      // In-memory state is still correct for this process; a storage hiccup must
      // not cost the app the transition it is waiting for.
      this._log.error('[PollarClient] Failed to persist wallet provisioning', err);
    }
    if (this._destroyed || this._sessionGeneration !== gen) return;

    if (this._authState.step === 'authenticated') {
      this._setAuthState({ ...this._authState, session: this._session });
    }
    this._dispatchWalletState(provisioning);
    // A wallet read back into CREATING (a FAILED one the server's resume put
    // back in the queue) has nobody watching it. A no-op when the watch is the
    // caller.
    if (provisioning === 'CREATING') this._startProvisioningWatch();
  }

  /**
   * Start polling while the account is being created, if it is.
   *
   * Backs off from 1s to 10s and gives up after {@link PROVISIONING_MAX_ATTEMPTS}
   * - over a minute, well past the seconds a healthy creation takes, congestion
   * included. Giving up is safe: the next login
   * or session resume re-enqueues a creation that never landed, so the wallet
   * heals on the user's next visit even if this client stopped watching.
   */
  private _startProvisioningWatch(): void {
    // Idempotent per session: a restore, the resume behind it and a login can
    // all reach here for the same wallet. Restarting would reset the backoff to
    // 1s every time, and - since the timer handle is null while a check is in
    // flight - could leave two schedules polling one account.
    if (!this._destroyed && this._provisioningWatchGen === this._sessionGeneration) return;
    this._stopProvisioningWatch();
    if (this._destroyed || this._session?.wallet?.provisioning !== 'CREATING') return;
    this._provisioningWatchGen = this._sessionGeneration;
    this._provisioningAttempt = 0;
    this._scheduleProvisioningCheck();
  }

  private _scheduleProvisioningCheck(): void {
    const attempt = this._provisioningAttempt;
    if (attempt >= PROVISIONING_MAX_ATTEMPTS) {
      this._log.debug('[PollarClient] wallet provisioning watch gave up; the next login or resume retries it');
      this._provisioningWatchGen = null;
      return;
    }
    const delay = Math.min(PROVISIONING_BASE_DELAY_MS * (attempt + 1), PROVISIONING_MAX_DELAY_MS);
    const gen = this._sessionGeneration;
    this._provisioningTimer = setTimeout(() => {
      this._provisioningTimer = null;
      void (async () => {
        if (this._destroyed || this._sessionGeneration !== gen) return;
        this._provisioningAttempt += 1;
        const provisioning = await this.refreshWalletState();
        // READY is the finish line; FAILED means the server stopped trying too,
        // and polling a decision that only a new login can change is noise.
        // Release the watch either way, so a resume that puts a FAILED wallet
        // back into CREATING can start a new one on the same session.
        if (provisioning === 'READY' || provisioning === 'FAILED') {
          if (this._provisioningWatchGen === gen) this._provisioningWatchGen = null;
          return;
        }
        if (this._destroyed || this._sessionGeneration !== gen) return;
        this._scheduleProvisioningCheck();
      })();
    }, delay);
  }

  private _stopProvisioningWatch(): void {
    this._provisioningWatchGen = null;
    if (this._provisioningTimer !== null) {
      clearTimeout(this._provisioningTimer);
      this._provisioningTimer = null;
    }
  }

  // --- Auth state --------------------------------------------------------------

  /**
   * Copy an auth state so an external reader can't mutate the live `_authState` /
   * `_session` - which the SDK's own request middleware reads
   * (`_session.token.accessToken`) and the next writeStorage() serializes -
   * through the object it received. Clones the nested `token`/`wallet`/`user`
   * too: a shallow session copy still shares those object refs, so
   * `state.session.token.accessToken = ...` (or `.user.ready = ...`) would otherwise
   * corrupt the live session the SDK signs with and persists.
   */
  private _cloneAuthState(s: AuthState): AuthState {
    if (s.step !== 'authenticated') return { ...s };
    return {
      ...s,
      session: {
        ...s.session,
        token: { ...s.session.token },
        wallet: { ...s.session.wallet },
        user: { ...s.session.user },
      },
    };
  }

  getAuthState(): AuthState {
    return this._cloneAuthState(this._authState);
  }

  onAuthStateChange(cb: (state: AuthState) => void): () => void {
    this._authStateListeners.add(cb);
    // Emit a clone on subscribe too, for the same reason as `_setAuthState`.
    this._replay(cb, 'onAuthStateChange', this._cloneAuthState(this._authState));
    return () => this._authStateListeners.delete(cb);
  }

  /**
   * Subscribe to persistent-storage degradation (Safari private mode,
   * sandboxed iframes, quota errors, etc.). The SDK keeps running off
   * in-memory storage after degrade, but sessions won't survive reload - a
   * host UI typically wants to show "your session won't be saved" so the
   * user isn't blindsided after a refresh.
   *
   * Fires at most once per client lifetime (the underlying adapter dedupes).
   * Late subscribers receive the latched state synchronously on subscribe.
   *
   * Only fires when the SDK constructs the default storage adapter. If you
   * pass a custom `config.storage`, wire your own notification path through
   * that adapter's API - the SDK has no hook into it.
   */
  onStorageDegrade(cb: OnStorageDegrade): () => void {
    this._storageDegradeListeners.add(cb);
    if (this._storageDegraded) {
      this._replay(cb, 'onStorageDegrade', this._storageDegraded.reason, this._storageDegraded.error);
    }
    return () => this._storageDegradeListeners.delete(cb);
  }

  private _dispatchStorageDegrade(reason: StorageDegradeReason, error?: unknown): void {
    if (this._storageDegraded) return;
    this._storageDegraded = { reason, error };
    this._emit(this._storageDegradeListeners, 'onStorageDegrade', reason, error);
  }

  /** PII (email, names, avatar, providers). Held in memory only - never persisted. */
  getUserProfile(): PollarUserProfile | null {
    return this._profile;
  }

  // --- Login (unified entry point) -----------------------------------------

  login(options: PollarLoginOptions): void {
    if (!isClientRuntime) {
      warnServerSide('login');
      return;
    }
    // A registered wallet adapter (freighter/albedo/privy/xbull/solana...): run the
    // wallet flow for its chain - SEP-10 for Stellar, SIWS for Solana. It yields a
    // persistent adapter reused for signing long after login.
    const walletAdapter = this._walletAdapters.get(options.provider);
    if (walletAdapter) {
      const walletController = this._newController();
      const deps = this._flowDeps(walletController.signal);
      const flow =
        walletAdapter.chain === 'SOLANA' ? loginWithSolanaAdapter(walletAdapter, deps) : loginWithAdapter(walletAdapter, deps);
      flow.catch((err) => this._handleFlowError(err, walletController.signal));
      return;
    }

    const provider = this._providers.get(options.provider);
    if (!provider?.login) {
      this._setAuthState({
        step: 'error',
        previousStep: this._authState.step,
        message: `No auth provider registered for '${options.provider}'`,
        errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
      });
      return;
    }

    const controller = this._newController();
    // Wrap in Promise.resolve().then so a custom provider that throws
    // SYNCHRONOUSLY (before returning its promise) is routed through
    // _handleFlowError too, instead of escaping login()'s public API.
    Promise.resolve()
      .then(() => provider.login?.(this._providerContext(controller.signal), options))
      .catch((err) => this._handleFlowError(err, controller.signal));
  }

  /**
   * Invoke a named secondary step on a registered provider (e.g. email's
   * `sendCode` / `verifyCode`, or a custom provider's multi-step continuation).
   * Reuses the in-flight login `AbortController` when one exists so the step
   * stays cancellable via `cancelLogin()`; otherwise starts a fresh one. The
   * built-in email steps also have dedicated typed methods
   * ({@link sendEmailCode} / {@link verifyEmailCode}) - prefer those for email.
   */
  providerAction(provider: string, action: string, payload?: unknown): void {
    if (!isClientRuntime) {
      warnServerSide('providerAction');
      return;
    }
    const fn = this._providers.get(provider)?.actions?.[action];
    if (!fn) {
      throw new PollarFlowError(`Auth provider '${provider}' has no action '${action}'`);
    }
    const signal = this._activeLoginSignal();
    // See login() - guard against a custom action throwing synchronously.
    Promise.resolve()
      .then(() => fn(this._providerContext(signal), payload))
      .catch((err) => this._handleFlowError(err, signal));
  }

  // --- Email OTP flow (3 steps) ---------------------------------------------

  beginEmailLogin(): void {
    if (!isClientRuntime) {
      warnServerSide('beginEmailLogin');
      return;
    }
    const controller = this._newController();
    initEmailSession(this._providerContext(controller.signal)).catch((err) => this._handleFlowError(err, controller.signal));
  }

  sendEmailCode(email: string): void {
    if (!isClientRuntime) {
      warnServerSide('sendEmailCode');
      return;
    }
    // A send the server rate limited goes again on the same login session: a new
    // one would spend the stricter `/auth/session` limit from the same IP.
    const state = this._authState;
    const resendable =
      state.step === 'error' &&
      state.errorCode === AUTH_ERROR_CODES.EMAIL_SEND_FAILED &&
      state.code === 'RATE_LIMITED' &&
      !!state.clientSessionId;
    if (state.step !== 'entering_email' && !resendable) {
      throw new PollarFlowError(`sendEmailCode() requires step 'entering_email', current step is '${state.step}'`);
    }
    const clientSessionId = state.step === 'entering_email' ? state.clientSessionId : state.clientSessionId!;
    // Reuse the active login controller if present, else mint one - matching the
    // other entry points; mint a fresh controller if there's none or the
    // existing one is already aborted (else this resend would hit a dead signal).
    const signal = this._activeLoginSignal();
    sendEmailCode(email, clientSessionId, this._providerContext(signal)).catch((err) => this._handleFlowError(err, signal));
  }

  verifyEmailCode(code: string): void {
    if (!isClientRuntime) {
      warnServerSide('verifyEmailCode');
      return;
    }
    const isRetryableError =
      this._authState.step === 'error' &&
      this._authState.clientSessionId != null &&
      (this._authState.errorCode === AUTH_ERROR_CODES.EMAIL_CODE_INVALID ||
        this._authState.errorCode === AUTH_ERROR_CODES.EMAIL_CODE_EXPIRED ||
        // A generic verify failure (transient 5xx / contract drift) is also
        // retryable: its error state carries the clientSessionId/email.
        this._authState.errorCode === AUTH_ERROR_CODES.EMAIL_VERIFY_FAILED);

    if (this._authState.step !== 'entering_code' && !isRetryableError) {
      throw new PollarFlowError(`verifyEmailCode() requires step 'entering_code', current step is '${this._authState.step}'`);
    }
    const state = this._authState;
    const clientSessionId =
      state.step === 'entering_code' ? state.clientSessionId : (state as { clientSessionId?: string }).clientSessionId!;
    const email = state.step === 'entering_code' ? state.email : ((state as { email?: string }).email ?? '');

    const controller = this._newController();
    verifyAndAuthenticate(code, clientSessionId, email, this._providerContext(controller.signal)).catch((err) =>
      this._handleFlowError(err, controller.signal),
    );
  }

  /**
   * Sign in with a passkey the user already has. The wallets are the ones of
   * their account, as with any other login. Requires the `passkey` ceremony
   * (`@pollar/react` installs the browser's).
   */
  loginWithPasskey(): void {
    this._startPasskeyFlow('loginWithPasskey', 'login');
  }

  /**
   * Create a passkey and a new account with it; the login then creates the
   * wallets the app is set to create. Someone who already has an account signs
   * in and calls `signInMethods.addPasskey()` instead: here they would get a
   * second account, with other wallets.
   */
  signUpWithPasskey(): void {
    this._startPasskeyFlow('signUpWithPasskey', 'register');
  }

  private _startPasskeyFlow(method: string, mode: PasskeyMode): void {
    if (!isClientRuntime) {
      warnServerSide(method);
      return;
    }
    const controller = this._newController();
    passkeyFlow(this._flowDeps(controller.signal), mode)
      .then(async () => {
        // The new passkey also recovers the wallet the login just created.
        if (mode === 'register' && this._session) await this.cosign.recovery.status().catch(() => undefined);
      })
      .catch((err) => this._handleFlowError(err, controller.signal));
  }

  /** @deprecated Smart wallets are retired: it ends in an error. Use {@link loginWithPasskey}. */
  loginSmartWallet(): void {
    this._smartWalletRetired();
  }

  /** @deprecated Smart wallets are retired: it ends in an error. Use {@link signUpWithPasskey}. */
  createSmartWallet(): void {
    this._smartWalletRetired();
  }

  private _smartWalletRetired(): void {
    const code = 'SDK_SMART_WALLET_RETIRED';
    const { message, errorCode } = resolveAuthError(code, 'Smart wallets are retired');
    this._setAuthState({ step: 'error', previousStep: this._authState.step, message, errorCode, code });
  }

  /**
   * Fills in the passkey ceremony/signer when they were not configured at
   * construction. Called by the UI layer that knows the platform ceremony
   * (`@pollar/react` on web); core stays platform-agnostic and ships no
   * WebAuthn implementation of its own, so React Native can keep injecting its
   * native provider through the constructor.
   *
   * Only fills gaps - an explicitly configured ceremony is never replaced.
   * Reading `_passkey`/`_passkeySign` happens per login/signature (never
   * latched at construction), so filling them later takes effect immediately.
   */
  setPasskeyDefaults(defaults: {
    passkey?: PasskeyCeremony;
    passkeySign?: PasskeySigner;
    recoveryPasskey?: RecoveryPasskeyCeremony;
  }): void {
    if (!this._passkey && defaults.passkey) this._passkey = defaults.passkey;
    if (!this._passkeySign && defaults.passkeySign) this._passkeySign = defaults.passkeySign;
    if (defaults.recoveryPasskey) this.cosign.recovery.setDefaultPasskey(defaults.recoveryPasskey);
  }

  // --- Cancel ---------------------------------------------------------------

  cancelLogin(): void {
    this._loginController?.abort();
    this._loginController = null;
    // Only reset to idle if a login was actually in progress. Don't flap an
    // already-authenticated session to idle - the session stays in storage and
    // would re-surface, a confusing visible logout-then-login. (Use logout() to
    // end an authenticated session.)
    if (this._authState.step !== 'authenticated') this._setAuthState({ step: 'idle' });
  }

  // --- Logout ---------------------------------------------------------------

  /**
   * Revoke the current session server-side, then clear local storage.
   *
   * Server revocation is best-effort: if the POST fails (offline, server
   * down), local state is wiped regardless. The orphan refresh token then
   * remains unused until its natural expiry. The in-flight access token
   * stays valid until its own TTL elapses: 10 minutes by default, and an app
   * can set 5 to 60.
   *
   * A login the app begins before this logout finishes is left whole: its wallet
   * adapter is not disconnected and the device key it binds to is not rotated.
   *
   * Pass `everywhere: true` to revoke every active session for this user
   * across all devices.
   */
  async logout(options: { everywhere?: boolean } = {}): Promise<void> {
    if (!isClientRuntime) {
      warnServerSide('logout');
      return;
    }
    this._log.info('[PollarClient] Logout requested', { everywhere: !!options.everywhere });

    // Abort any login still in flight FIRST. Without this, a /auth/login
    // response landing after the logout re-runs `_storeSession` and brings the
    // session back: the user presses logout and ends up logged in. Worse, the
    // keypair reset below rotates the key between that login's bind and its
    // store, so that session is bound to a destroyed key. The
    // flow's other deps (storeSession/clearSession/setAuthState) already no-op
    // on an aborted signal, so aborting here is all it takes.
    this._loginController?.abort();
    this._loginController = null;
    // Snapshot the session identity AFTER that abort: from here on the whole
    // teardown is guarded on it. `logout()` awaits a network call and an adapter
    // disconnect, and consumers routinely do NOT await it (`@pollar/react` fires
    // it from the login modal and the wallet button and immediately offers the
    // login UI), so a complete new login can land inside that window - the abort
    // above only cancels a login that was already running. Without the guard the
    // teardown below runs against whatever state exists when the awaits
    // resolve: it wipes the new session and rotates away the very key that
    // session has just been bound to.
    //
    // A generation that moved is a newer login only when there is one: a session
    // held, or a login in flight. It also moves when this logout's own refresh
    // fails and clears the session (an expired access token whose refresh token
    // was revoked elsewhere), and that logout still owes the adapter disconnect
    // and the key rotation below.
    const gen = this._sessionGeneration;
    const ownedId = this._session?.clientSessionId ?? null;
    // Taken here because that same clear drops the reference.
    const adapter = this._walletAdapter;
    const superseded = (): boolean =>
      this._destroyed || (this._sessionGeneration !== gen && (this._session !== null || this._loginController !== null));
    // This logout dropped its own login controller above, so one present from here on is a login the app began
    // after it. Registered adapters are one instance per type and the key is the device's: that login may be
    // connected through the same adapter and already bound to the same key, so neither is touched under it.
    const overtaken = (): boolean => this._loginController !== null && !this._loginController.signal.aborted;

    const accessToken = this._session?.token?.accessToken;
    if (accessToken) {
      const revoke = () => this._api.POST('/auth/logout', { body: options.everywhere ? { everywhere: true } : {} });
      try {
        const { response } = await revoke();
        // An expired access token gets a 401: the middleware renews the token
        // and hands the 401 back, since it never sends a POST twice by itself.
        // Nothing was revoked, so the logout goes once more with the new token.
        const renewed = this._sessionGeneration === gen && this._session?.token.accessToken !== accessToken;
        if (response.status === 401 && renewed) await revoke();
      } catch (err) {
        this._log.warn('[PollarClient] Server logout failed (continuing with local clear)', err);
      }
    }

    // A newer session landed while we were awaiting the server revocation (a
    // login started after this logout, or a cross-tab login this client
    // adopted). It is not ours to tear down, and the user asked for it more
    // recently than they asked for this logout - the server-side revocation of
    // the OLD session already happened, so stop here rather than destroying
    // state we no longer own. This guard sits BEFORE the adapter disconnect on
    // purpose: registered adapters are per-type singletons, so the "old"
    // adapter reference can be the very instance the new login is now using -
    // disconnecting it would cut the new session's provider connection and
    // break external signing. When superseded, the old provider session is
    // left alone: it is either in use by the new login or benign to keep.
    // A login still in flight counts too: it holds no session yet, and the
    // clear below would put `idle` over it.
    if (superseded()) {
      this._log.info('[PollarClient] Logout superseded by a newer login; leaving it in place');
      return;
    }

    // Tear down the active wallet adapter's own provider session (e.g. Privy)
    // on an explicit logout. `_clearSession()` only drops the in-memory adapter
    // reference; without this, the provider session persists across a reload and
    // the auto-login effect in `@pollar/react` (which subscribes to
    // `onProviderAuthChange`) silently re-authenticates the user. Only done here,
    // in the user-initiated logout path - not inside `_clearSession()`, which
    // also runs on transient refresh/resume failures where the provider session
    // must survive. Best-effort: a disconnect failure must not block the clear.
    if (adapter && !overtaken()) {
      try {
        await adapter.disconnect();
      } catch (err) {
        this._log.warn('[PollarClient] Wallet adapter disconnect during logout failed', err);
      }
      // Re-check after the disconnect await too: a login that completed during
      // it owns the state from here on (its own storeSession already replaced
      // the row), so the clear + key rotation below are no longer ours to run.
      if (superseded()) {
        this._log.info('[PollarClient] Logout superseded during adapter disconnect; leaving the new login in place');
        return;
      }
    }

    let droppedOwnRow = false;
    if (ownedId && !this._session) {
      // The session was cleared while this logout waited. When it was this
      // client that removed its row (the logout's own refresh failed), the key
      // rotation below is still owed; a row another document removed is not
      // this client's to answer for.
      droppedOwnRow = this._droppedRowOf === ownedId;
    } else {
      try {
        droppedOwnRow = await this._clearSession(null);
      } catch (err) {
        this._log.warn('[PollarClient] Local logout cleanup failed', err);
      }
    }

    // Rotate the DPoP keypair ONLY here, on the user-initiated logout - not in
    // `_clearSession()`, which also runs on transient failure paths where
    // destroying the key would make every other session bound to it (persisted
    // or held by the consumer) permanently unverifiable. On explicit logout the
    // user is done with this identity, so fresh key hygiene wins.
    //
    // Gated on actually having dropped our own row, for the same reason that
    // removal is: the keypair record (`pollar-keys/<apiKeyHash>`) is shared by
    // every document on the origin, and it is MORE shared than the session row,
    // not less. A client whose session was already superseded must not destroy
    // the key the current session is bound to - that session would survive in
    // storage pointing at a `cnf.jkt` that no longer exists locally, and get
    // cleared on its next restore with its refresh token still valid.
    if (!droppedOwnRow) return;
    if (overtaken() || this._session !== null) {
      this._log.info('[PollarClient] Logout overtaken by a newer login; the device key is kept for it');
      return;
    }
    try {
      await this._keyManager.reset();
    } catch (err) {
      this._log.warn('[PollarClient] KeyManager reset failed during logout', err);
    }
  }

  /** Convenience: revoke every active session for this user (all devices). */
  logoutEverywhere(): Promise<void> {
    return this.logout({ everywhere: true });
  }

  /**
   * List active sessions for the authenticated user. Returns one entry per
   * refresh-token family with the metadata captured at issuance time. The
   * `current` flag identifies which entry corresponds to this client.
   */
  async listSessions(): Promise<SessionInfo[]> {
    if (!isClientRuntime) {
      warnServerSide('listSessions');
      return [];
    }
    // A start that failed rejects here with its own cause; a start still
    // running has not restored the session this check reads.
    await this._initialized;
    if (!this._session?.token?.accessToken) {
      throw new Error('[PollarClient] listSessions requires an authenticated session');
    }
    const { data, error } = await this._api.GET('/auth/sessions');
    if (error || !data?.success) {
      throw new Error('[PollarClient] Failed to list sessions');
    }
    return data.content.sessions;
  }

  getSessionsState(): SessionsState {
    return this._sessionsState;
  }

  onSessionsStateChange(cb: (state: SessionsState) => void): () => void {
    this._sessionsStateListeners.add(cb);
    this._replay(cb, 'onSessionsStateChange', this._sessionsState);
    return () => this._sessionsStateListeners.delete(cb);
  }

  /**
   * Fire-and-forget variant of {@link listSessions} that drives the observable
   * `SessionsState` store instead of returning the array. UI layers subscribe
   * via `onSessionsStateChange` and stay pure readers - mirrors `fetchTxHistory`.
   */
  async fetchSessions(): Promise<void> {
    const gen = ++this._sessionsGen;
    this._setSessionsState({ step: 'loading' });
    try {
      const sessions = await this.listSessions();
      if (gen !== this._sessionsGen) return; // a newer fetch superseded this one
      this._setSessionsState({ step: 'loaded', sessions });
    } catch (err) {
      if (gen !== this._sessionsGen) return;
      const message = err instanceof Error ? err.message : 'Failed to load sessions';
      this._setSessionsState({ step: 'error', message });
    }
  }

  /**
   * Revoke a specific refresh-token family (a single device session). Use
   * `listSessions` to enumerate the familyIds. Revoking the current session
   * does NOT clear local state - call `logout()` for that case.
   */
  async revokeSession(familyId: string): Promise<void> {
    if (!isClientRuntime) {
      warnServerSide('revokeSession');
      return;
    }
    await this._initialized;
    if (!this._session?.token?.accessToken) {
      throw new Error('[PollarClient] revokeSession requires an authenticated session');
    }
    const { error } = await this._api.DELETE('/auth/sessions/{familyId}', {
      params: { path: { familyId } },
    });
    if (error) {
      throw new Error('[PollarClient] Failed to revoke session');
    }
  }

  // --- Network --------------------------------------------------------------

  getNetwork(): StellarNetwork {
    return this._networkState.step === 'connected' ? this._networkState.network : 'testnet';
  }

  getNetworkState(): NetworkState {
    return this._networkState;
  }

  /**
   * The client's level-gated logger (built from `logLevel` / `logger`). Exposed
   * so the runtime layer (`@pollar/react`) can route its own logs through the
   * same level and sink instead of calling `console` directly.
   */
  getLogger(): PollarLogger {
    return this._log;
  }

  /** Your app's support contact, if configured. See {@link PollarClientConfig.support}. */
  getSupportContact(): PollarSupportContact | null {
    return this._support;
  }

  /** The modals' `locale`, if any: the configured one until {@link setLocale} changes it. See {@link PollarClientConfig.locale}. */
  getLocale(): string | undefined {
    return this._locale;
  }

  /** Changes the modals' `locale` (a BCP 47 tag, or undefined to clear it); open modals follow it. */
  setLocale(locale: string | undefined): void {
    if (locale === this._locale) return;
    this._locale = locale;
    this._emit(this._localeListeners, 'onLocaleChange', locale);
  }

  onLocaleChange(cb: (locale: string | undefined) => void): () => void {
    this._localeListeners.add(cb);
    return () => this._localeListeners.delete(cb);
  }

  setNetwork(network: StellarNetwork): void {
    this._networkFollowsApp = false;
    this._setNetworkState({ step: 'connected', network });
  }

  onNetworkStateChange(cb: (state: NetworkState) => void): () => void {
    this._networkStateListeners.add(cb);
    this._replay(cb, 'onNetworkStateChange', this._networkState);
    return () => this._networkStateListeners.delete(cb);
  }

  // --- Transaction state ----------------------------------------------------

  getTransactionState(): TransactionState | null {
    return this._transactionState;
  }

  onTransactionStateChange(cb: (state: TransactionState) => void): () => void {
    this._transactionStateListeners.add(cb);
    if (this._transactionState) this._replay(cb, 'onTransactionStateChange', this._transactionState);
    return () => this._transactionStateListeners.delete(cb);
  }

  /**
   * Reset the transaction state machine back to `idle`. Modal UIs (send / swap /
   * earn) call this when they (re)open so a prior terminal state - a `success`
   * or `error` left over from an earlier flow - can't leak in as a stale "Done!"
   * or error screen.
   */
  resetTransactionState(): void {
    // Align the tx generation with the live session so the stale-write guard in
    // `_setTransactionState` doesn't drop this reset.
    this._txStartGen = this._sessionGeneration;
    this._setTransactionState({ step: 'idle' });
  }

  // --- Tx history ----------------------------------------------------------

  getTxHistoryState(): TxHistoryState {
    return this._txHistoryState;
  }

  onTxHistoryStateChange(cb: (state: TxHistoryState) => void): () => void {
    this._txHistoryStateListeners.add(cb);
    this._replay(cb, 'onTxHistoryStateChange', this._txHistoryState);
    return () => this._txHistoryStateListeners.delete(cb);
  }

  /**
   * Ramp orders come in as `kind: 'ramp'` rows and bridge transfers as `kind: 'bridge'` rows, unless
   * `includeRamps: 'false'` or `includeBridges: 'false'` is passed.
   */
  async fetchTxHistory(input: TxHistoryParams = {}): Promise<void> {
    const params: TxHistoryParams = { includeRamps: 'true', includeBridges: 'true', ...input };
    const gen = ++this._txHistoryGen;
    this._setTxHistoryState({ step: 'loading', params });
    try {
      const { data, error } = await this._api.GET('/tx/history', { params: { query: params } });
      if (gen !== this._txHistoryGen) return; // a newer fetch superseded this one
      if (!error && data?.success && data.content) {
        this._setTxHistoryState({ step: 'loaded', params, data: data.content });
      } else {
        const message = apiErrorFields(error).message ?? 'Failed to load history';
        this._setTxHistoryState({ step: 'error', params, message });
      }
    } catch {
      if (gen !== this._txHistoryGen) return;
      this._setTxHistoryState({ step: 'error', params, message: 'Failed to load history' });
    }
  }

  // --- Wallet balance -------------------------------------------------------

  getWalletBalanceState(): WalletBalanceState {
    return this._walletBalanceState;
  }

  onWalletBalanceStateChange(cb: (state: WalletBalanceState) => void): () => void {
    this._walletBalanceStateListeners.add(cb);
    this._replay(cb, 'onWalletBalanceStateChange', this._walletBalanceState);
    return () => this._walletBalanceStateListeners.delete(cb);
  }

  /**
   * Refreshes the balances of the authenticated user's OWN wallet. The wallet
   * and network are resolved server-side from the session - no arguments. Drives
   * `walletBalanceState`. For an arbitrary wallet, use {@link getWalletBalance}.
   */
  async refreshBalance(): Promise<void> {
    // Any chain counts: a Solana login has no Stellar `wallet.address`, and the
    // server answers for every wallet the session holds.
    if (!this.hasWallet()) {
      ++this._walletBalanceGen; // supersede any in-flight load (e.g. wallet went away)
      this._setWalletBalanceState({ step: 'error', message: 'No wallet connected' });
      return;
    }
    const gen = ++this._walletBalanceGen;
    this._setWalletBalanceState({ step: 'loading' });
    try {
      const { data, error } = await this._api.GET('/wallet/balance');
      if (gen !== this._walletBalanceGen) return; // a newer refresh superseded this one
      if (!error && data?.success && data.content) {
        // The API returns one entry per chain the app is provisioned on; flatten into a
        // single asset list tagged with each asset's chain (see _flattenBalances).
        this._setWalletBalanceState({
          step: 'loaded',
          data: this._flattenBalances(data.content, this._stellarWallet()?.address ?? ''),
        });
      } else {
        this._setWalletBalanceState({ step: 'error', message: 'Failed to load balance' });
      }
    } catch {
      if (gen !== this._walletBalanceGen) return;
      this._setWalletBalanceState({ step: 'error', message: 'Failed to load balance' });
    }
  }

  /**
   * Collapses the multichain balance (`{ chains: [{ chain, balances }] }`) into the
   * flat, chain-tagged {@link WalletBalanceContent} the UI consumes.
   *
   * Every chain reports the same `balances` array - its native coin plus each token
   * the app enabled - so one loop handles all three. `multichain` is set when more
   * than one chain came back: the modal uses it to decide whether to show a
   * per-asset network tag. A chain that failed to resolve carries `error` instead
   * of `balances` and contributes nothing.
   */
  private _flattenBalances(content: WalletBalanceAnswer, ownAddress: string): WalletBalanceContent {
    const flat: WalletBalanceRecord[] = [];
    let exists = false;
    let network = this.getNetwork() as string;

    for (const entry of content.chains) {
      if ('error' in entry) continue;
      if (entry.exists) exists = true;
      // Only Stellar's entry carries the session's network; the other chains ride
      // the same testnet/mainnet choice and don't restate it.
      if (entry.chain === 'STELLAR' && entry.network) network = entry.network;

      for (const b of entry.balances) {
        // null balance = the chain could not be read. Preserved, never coerced to
        // '0', so the UI can tell "unavailable" from "empty".
        flat.push({
          chain: entry.chain,
          type: b.type,
          code: b.code,
          ...(b.issuer !== undefined ? { issuer: b.issuer } : {}),
          ...(b.decimals !== undefined ? { decimals: b.decimals } : {}),
          balance: b.balance,
          available: b.available ?? b.balance,
          ...(b.limit !== undefined ? { limit: b.limit } : {}),
          enabledInApp: b.enabledInApp,
          ...(b.trustlineRemoved !== undefined ? { trustlineRemoved: b.trustlineRemoved } : {}),
          ...(b.sponsored !== undefined ? { sponsored: b.sponsored } : {}),
        });
      }
    }

    return {
      publicKey: ownAddress,
      network,
      exists,
      multichain: content.chains.length > 1,
      balances: flat,
    };
  }

  /**
   * The {@link _flattenBalances} twin for `/wallet/assets`: collapses the
   * per-chain answer into one chain-tagged catalog. Same envelope (`chains`),
   * same rule: a chain carrying `error` contributes nothing.
   */
  private _flattenAssets(content: WalletAssetsAnswer, ownAddress: string): WalletAssetsContent {
    const flat: EnabledAssetRecord[] = [];
    let exists = false;
    const network = this.getNetwork() as string;

    for (const entry of content.chains) {
      if ('error' in entry) continue;
      if (entry.exists) exists = true;

      for (const a of entry.assets) {
        flat.push({
          chain: entry.chain,
          type: a.type,
          code: a.code,
          ...(a.issuer !== undefined ? { issuer: a.issuer } : {}),
          ...(a.decimals !== undefined ? { decimals: a.decimals } : {}),
          ...(a.name !== undefined ? { name: a.name } : {}),
          ...(a.trustlineEstablished !== undefined ? { trustlineEstablished: a.trustlineEstablished } : {}),
          ...(a.limit !== undefined ? { limit: a.limit } : {}),
          enabledInApp: a.enabledInApp,
          ...(a.sponsored !== undefined ? { sponsored: a.sponsored } : {}),
        });
      }
    }

    return { publicKey: ownAddress, network, exists, multichain: content.chains.length > 1, assets: flat };
  }

  /**
   * General-purpose balance lookup for ANY wallet on ANY network - not scoped
   * to this application. Enumerates the account's real on-chain holdings via
   * Horizon (server-side) and returns the data directly (no reactive state).
   * `network` defaults to the client's current network.
   */
  async getWalletBalance(publicKey: string, network?: StellarNetwork): Promise<WalletBalanceContent> {
    const { data, error } = await this._api.GET('/wallet/{publicKey}/balance', {
      params: { path: { publicKey }, query: { network: network ?? this.getNetwork() } },
    });
    if (error || !data?.success || !data.content) {
      throw new Error('[PollarClient] Failed to load wallet balance');
    }
    return data.content;
  }

  // --- Enabled assets -------------------------------------------------------

  getEnabledAssetsState(): EnabledAssetsState {
    return this._enabledAssetsState;
  }

  onEnabledAssetsStateChange(cb: (state: EnabledAssetsState) => void): () => void {
    this._enabledAssetsStateListeners.add(cb);
    this._replay(cb, 'onEnabledAssetsStateChange', this._enabledAssetsState);
    return () => this._enabledAssetsStateListeners.delete(cb);
  }

  /**
   * Loads the application's enabled assets paired with the authenticated
   * wallet's on-chain trustline state - so the SDK knows which trustlines still
   * need to be added. Wallet and network are resolved server-side from the
   * session. Drives `enabledAssetsState`; mirrors {@link refreshBalance}.
   */
  async refreshAssets(): Promise<void> {
    // Any chain counts: a Solana login has no Stellar `wallet.address`, and the
    // server answers for every wallet the session holds.
    if (!this.hasWallet()) {
      ++this._enabledAssetsGen; // supersede any in-flight load (e.g. wallet went away)
      this._setEnabledAssetsState({ step: 'error', message: 'No wallet connected' });
      return;
    }
    const gen = ++this._enabledAssetsGen;
    this._setEnabledAssetsState({ step: 'loading' });
    try {
      const { data, error } = await this._api.GET('/wallet/assets');
      if (gen !== this._enabledAssetsGen) return; // a newer refresh superseded this one
      if (!error && data?.success && data.content) {
        // The API answers per chain; flatten into one chain-tagged list (see
        // _flattenAssets), the same way refreshBalance does.
        this._setEnabledAssetsState({
          step: 'loaded',
          data: this._flattenAssets(data.content, this._stellarWallet()?.address ?? ''),
        });
      } else {
        this._setEnabledAssetsState({ step: 'error', message: 'Failed to load assets' });
      }
    } catch {
      if (gen !== this._enabledAssetsGen) return;
      this._setEnabledAssetsState({ step: 'error', message: 'Failed to load assets' });
    }
  }

  /**
   * Establishes (omit `limit`) or removes (`limit: '0'`) a trustline for an asset.
   *
   * The app config decides who pays, server-side - the SDK never pre-decides.
   * Sponsorship is **on by default** (the app covers the 0.5 XLM reserve + fee
   * when eligible); pass `skipSponsorship` to force the user's own wallet to pay,
   * mirroring the opt-out on the payment / swap / contract fee-bump surfaces. The
   * route is by wallet type, and each server endpoint sponsors-or-self-pays:
   *  - **Embedded** (internal wallet, no adapter) -> one call to
   *    `/wallet/assets/trustline`: the server signs the way the wallet's signer
   *    allows. A custodial wallet is sponsored or self-paid and submitted there,
   *    returning the refreshed asset list; a co-signed one answers with the
   *    request its device approves, settled like any other co-signed send.
   *  - **External/adapter** -> `/wallet/assets/trustline/build` returns a
   *    `changeTrust` XDR (sponsor-signed when covered, or a plain self-pay one
   *    otherwise); the user's own wallet adds the trustor signature and submits.
   *  - **`skipSponsorship`** -> a plain self-pay `change_trust` via {@link runTx},
   *    bypassing the sponsoring endpoints for both wallet types.
   *
   * The embedded route loads the asset list the server answers with; on the
   * other routes callers `refreshAssets()` afterwards.
   */
  async setTrustline(
    asset: { code: string; issuer: string },
    opts?: {
      limit?: string;
      /**
       * Force self-pay even when the app would sponsor the trustline - the
       * opt-out that mirrors `skipSponsorship` on the payment / swap / contract
       * fee-bump surfaces.
       */
      skipSponsorship?: boolean;
    },
  ): Promise<TrustlineOutcome> {
    const limit = opts?.limit;
    const walletType = this._stellarWallet()?.type;

    if (!this._stellarWallet()?.address) {
      return { status: 'error', details: 'No wallet connected' };
    }
    if (walletType === 'smart') {
      // Passkey C-addresses hold SAC tokens - they don't use classic trustlines.
      return { status: 'error', details: 'Trustlines do not apply to smart wallets' };
    }
    // A Stellar asset code is 1-12 chars (alphanum4 <=4, alphanum12 5-12). Reject
    // out-of-range codes up front - otherwise the self-paid path would emit an
    // empty-code alphanum4 or an invalid >12 alphanum12 and the backend 400s.
    if (asset.code.length < 1 || asset.code.length > 12) {
      return { status: 'error', details: 'Asset code must be 1–12 characters' };
    }

    // The backend's change_trust schema is a discriminated union on `type`, so
    // derive it from the code length (1-4 -> alphanum4, 5-12 -> alphanum12).
    const changeTrustParams = {
      asset: {
        type: asset.code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12',
        code: asset.code,
        issuer: asset.issuer,
      },
      ...(limit !== undefined && { limit }),
    } as TxBuildBody['params'];

    // Client-forced self-pay: bypass the sponsoring endpoints and sign a plain
    // change_trust with the user's own wallet.
    if (opts?.skipSponsorship) {
      return this.runTx('change_trust', changeTrustParams);
    }

    // Embedded: one server call. The server sponsors when the app config allows
    // and self-pays otherwise, submitting either way and returning the refreshed
    // asset list - the route is the server's decision, not the client's.
    if (!this._stellarAdapter() && walletType === 'internal') {
      const answer = await this._confirm({
        kind: 'build_sign_submit',
        network: 'STELLAR',
        operation: 'change_trust',
        details: changeTrustParams as Record<string, unknown>,
      });
      if (!answer.ok) return { status: 'error', code: answer.code, details: answer.details };
      try {
        const { data, error } = await this._api.POST('/wallet/assets/trustline', {
          body: { code: asset.code, issuer: asset.issuer, ...(limit !== undefined && { limit }) },
        });
        // Read before success: the 202 a co-signed wallet answers is a 2xx too.
        const pendingRequest = this._cosignPendingOf(data);
        if (pendingRequest) {
          return this._settleCosign(pendingRequest, { intent: 'sign_and_send', phase: 'signing-submitting' });
        }
        if (!error && data?.code === 'SDK_WALLET_TRUSTLINE') {
          if (data.content) {
            // Bump the assets generation so a refreshAssets() that was in flight
            // can't clobber this post-trustline (fresher) snapshot.
            ++this._enabledAssetsGen;
            this._setEnabledAssetsState({ step: 'loaded', data: data.content });
          }
          return { status: 'success' };
        }
        return this._trustlineError(error);
      } catch (err) {
        const details = err instanceof Error ? err.message : undefined;
        return { status: 'error', ...(details && { details }) };
      }
    }

    // External/adapter: the trustor key lives client-side. The server returns a
    // changeTrust XDR - sponsor-signed when the app covers it, or a plain self-pay
    // one otherwise - and we add the trustor signature with the user's own wallet
    // and submit either way.
    try {
      const { data, error } = await this._api.POST('/wallet/assets/trustline/build', {
        body: { code: asset.code, issuer: asset.issuer, ...(limit !== undefined && { limit }) },
      });
      // Sponsor-signed when the app covers it, plain self-pay otherwise; sign + submit either.
      const xdr = data?.content?.sponsorSignedXdr ?? data?.content?.unsignedXdr;
      if (error || !data?.success || !xdr) return this._trustlineError(error);
      const signed = await this._signTx(xdr, undefined, true);
      if (signed.status === 'error') {
        return {
          status: 'error',
          ...(signed.details && { details: signed.details }),
          ...(signed.code && { code: signed.code }),
        };
      }
      if (signed.status === 'cosign_pending') return { status: 'cosign_pending', request: signed.request };
      return this.submitTx(signed.signedXdr);
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      return { status: 'error', ...(details && { details }) };
    }
  }

  /** A refused trustline call, with the API's code so a UI can say what to do about it. */
  private _trustlineError(error: unknown): TrustlineOutcome {
    const fields = apiErrorFields(error);
    const details = fields.details ?? fields.message ?? fields.code;
    return { status: 'error', ...(details && { details }), ...(fields.code && { code: fields.code }) };
  }

  /**
   * Create this wallet's account on the Stellar network when it doesn't exist
   * yet. For EXTERNAL wallets (Freighter / client-side Privy) whose key the
   * platform doesn't hold: the server builds a sponsored `createAccount` (the new
   * account starts at "0" balance; the app's sponsor wallet pays the base reserve
   * and fee) and signs only the sponsor. This client adds the new-account
   * signature with the user's own wallet and broadcasts it via the submit path.
   *
   * Not applicable to embedded (internal) wallets - the server creates their
   * account - nor to smart (C-address) wallets, which don't use classic
   * accounts. Trustlines are a separate step: see {@link setTrustline}.
   */
  async createAccount(): Promise<SubmitOutcome> {
    const walletType = this._stellarWallet()?.type;
    if (!this._stellarWallet()?.address) {
      return { status: 'error', details: 'No wallet connected' };
    }
    if (walletType === 'smart') {
      return { status: 'error', details: 'Account creation does not apply to smart wallets' };
    }
    if (!this._stellarAdapter() && walletType === 'internal') {
      return { status: 'error', details: 'Embedded wallets are created on the server' };
    }

    try {
      const { data, error } = await this._api.POST('/wallet/account/create/build', {});
      if (error || !data?.success || !data.content?.sponsorSignedXdr) {
        const { code, details } = apiErrorFields(error);
        return { status: 'error', ...(code && { code }), ...((details ?? code) && { details: details ?? code }) };
      }
      const signed = await this._signTx(data.content.sponsorSignedXdr, undefined, true);
      if (signed.status === 'error') {
        return {
          status: 'error',
          ...(signed.details && { details: signed.details }),
          ...(signed.code && { code: signed.code }),
        };
      }
      if (signed.status === 'cosign_pending') return { status: 'cosign_pending', request: signed.request };
      return this.submitTx(signed.signedXdr);
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      return { status: 'error', ...(details && { details }) };
    }
  }

  // --- Transactions ---------------------------------------------------------

  /**
   * Builds an unsigned XDR. Drives `_setTransactionState` for modal-style UIs
   * AND returns a {@link BuildOutcome} so headless callers can `await` and
   * inspect the result without subscribing to state changes.
   */
  async buildTx(
    operation: TxBuildBody['operation'],
    params: TxBuildBody['params'],
    options?: TxBuildBody['options'],
  ): Promise<BuildOutcome> {
    this._txStartGen = this._sessionGeneration;
    const stellarAddress = this._stellarWallet()?.address;
    if (!stellarAddress) {
      const details = 'No wallet connected';
      this._setTransactionState({ step: 'error', phase: 'building', details });
      return { status: 'error', details };
    }

    const body = {
      address: stellarAddress,
      operation,
      params,
      options: options ?? {},
    } as TxBuildBody;

    try {
      this._setTransactionState({ step: 'building' });
      const { data, error } = await this._api.POST('/tx/build', { body });
      const built = !error && data?.success ? stellarBuildOf(data.content) : null;
      if (built) {
        this._setTransactionState({ step: 'built', buildData: built });
        return { status: 'built', buildData: built };
      }
      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'building',
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
    } catch (err) {
      this._log.error('[PollarClient] buildTx failed', err);
      this._setTransactionState({ step: 'error', phase: 'building' });
      return { status: 'error' };
    }
  }

  getWalletType(): WalletId | null {
    return this._walletAdapter?.type ?? null;
  }

  /**
   * The registered wallet adapters (built-in Freighter/Albedo first, then any
   * `config.walletAdapters`), as `{ id, meta, chain }` for the login UI to render
   * one button per adapter. Reach a login via `login({ provider: id })`.
   */
  listWalletAdapters(): { id: WalletId; meta: WalletAdapterMeta; chain: WalletChain }[] {
    return Array.from(this._walletAdapters.values()).map((a) => ({
      id: a.type,
      meta: this._safeMeta(a.meta),
      chain: a.chain ?? 'STELLAR',
    }));
  }

  /**
   * Get a registered wallet adapter instance by id. Used by the login UI to reach
   * an adapter's interactive-login methods (see {@link isInteractiveAuthAdapter})
   * before handing off to `login({ provider: id })`.
   */
  getWalletAdapter(id: WalletId): WalletAdapter | undefined {
    return this._walletAdapters.get(id);
  }

  /**
   * Sanitize adapter-supplied meta before exposing it to a login UI. A
   * third-party `walletAdapters` entry is consumer-chosen code, but a buggy or
   * hostile one could set `iconUrl` to an arbitrary URL that the login modal
   * fetches on render (a tracking beacon leaking "user opened login" + IP).
   * Only allow `https:` and inline `data:image/` icons; drop anything else.
   */
  private _safeMeta(meta: WalletAdapterMeta): WalletAdapterMeta {
    if (!meta.iconUrl) return meta;
    const ok = /^https:\/\//i.test(meta.iconUrl) || /^data:image\//i.test(meta.iconUrl);
    if (ok) return meta;
    this._log.warn(
      `[PollarClient] Dropped wallet adapter '${meta.label}' iconUrl with a disallowed scheme (use https: or data:image/).`,
    );
    // Omit iconUrl entirely (exactOptionalPropertyTypes forbids `iconUrl: undefined`).
    const { iconUrl: _dropped, ...safe } = meta;
    return safe;
  }

  /**
   * The authenticated user's Stellar wallet as a {@link WalletInfo} discriminated union,
   * or `null` when there's no session (or the user holds no Stellar wallet yet). After a
   * login with a wallet on another chain it is the co-signed or self-custody wallet created beside it.
   *
   * `custody` strictly determines `provider` (the mapping is 1:1 and fixed at
   * account creation server-side): `external` reports the connected adapter id
   * (`getWalletType()`), `smart` is always `'passkey'`, and `internal` reports
   * the login method the backend recorded (`null` for pre-provider sessions).
   */
  getWallet(): WalletInfo | null {
    // `chain` is omitted: this field is Stellar by definition, and saying so
    // explicitly would imply the caller can find a non-Stellar value here.
    return this._toWalletInfo(this._stellarWallet() ?? undefined, { includeChain: false });
  }

  /**
   * Every wallet the user holds, one per chain, as {@link WalletInfo} values -
   * a superset of {@link getWallet}. Each entry carries `chain` when the
   * backend reported it.
   *
   * The wallet the user signed in with is always listed, even on an app that
   * shows no chain. A wallet Pollar created for a ramp route through a chain the
   * app does not show carries `rail: true`: filter those out to list the app's
   * own chains.
   *
   * Returns `[]` when there is no session. A session that predates the
   * backend's multi-chain `wallets[]` has nothing to enumerate, so this falls
   * back to the single Stellar wallet rather than reporting `[]` and making a
   * funded user look walletless. Entries with no address yet (e.g. a smart
   * account mid-deploy) are dropped, matching `getWallet()`'s `null`.
   */
  getWallets(): WalletInfo[] {
    const session = this._session;
    if (!session) return [];

    const source = session.wallets ?? [session.wallet];
    return source.map((w) => this._toWalletInfo(w, { includeChain: true })).filter((w): w is WalletInfo => w !== null);
  }

  /**
   * Whether the signed-in user has a wallet on any chain. False for an app that
   * creates wallets on demand (or never) until {@link createWallet} runs. Not the
   * same as `getWallet() !== null`: a Solana login has a wallet but no Stellar one.
   * A rail wallet does not count: a ramp created it, the app did not give it.
   */
  hasWallet(): boolean {
    return this.getWallets().some((w) => !w.rail);
  }

  /**
   * Create the signed-in user's wallet, for an app whose wallet creation is set
   * to "on demand" in the dashboard, or whose custody is left to the user
   * (`walletCustodyMode: 'USER_CHOICE'` in the app config): such an app creates
   * no wallet at login, and `custody` names what the user chose. Idempotent: a
   * user who already has one gets it back. Updates the session and notifies
   * subscribers the way a login does.
   *
   * Throws {@link PollarApiError}: `SDK_WALLET_PROVISIONING_DISABLED` when the
   * app creates no wallets, `SDK_WALLET_PROVISIONING_UNSUPPORTED` for a user who
   * signed in with their own wallet or a passkey.
   */
  async createWallet(options?: { custody?: CosignCustody }): Promise<WalletInfo> {
    if (!this._session) throw new PollarApiError('SDK_AUTH_INVALID_TOKEN');
    const gen = this._sessionGeneration;
    // Only a co-signed or self-custody wallet needs the device key; a custodial app ignores it.
    const devicePublicKey = await this.cosign.publicKeyHex().catch(() => undefined);
    const { data, error } = await this._api.POST('/wallet/provision', {
      body: {
        ...(devicePublicKey ? { devicePublicKey } : {}),
        ...(options?.custody ? { custody: options.custody } : {}),
      },
    });
    const content = data?.content;
    if (error || !content) {
      const body = isRecord(error) ? error : {};
      throw new PollarApiError(stringField(body, 'code') ?? 'SDK_WALLET_PROVISIONING_FAILED', body);
    }
    if (this._destroyed || this._sessionGeneration !== gen || !this._session) {
      throw new PollarApiError('SDK_AUTH_INVALID_TOKEN');
    }

    this._session = {
      ...this._session,
      wallet: toPersistedWallet(content.wallet),
      wallets: content.wallets.map(toPersistedWallet),
    };
    try {
      await this._persistSession(gen, this._session);
    } catch (err) {
      this._log.error('[PollarClient] Failed to persist the created wallet', err);
    }
    if (this._authState.step === 'authenticated') {
      this._setAuthState({ ...this._authState, session: this._session });
    }
    const provisioning = this._session.wallet.provisioning;
    if (provisioning) this._dispatchWalletState(provisioning);
    this._startProvisioningWatch();

    const wallet = this.getWallet();
    if (!wallet) throw new PollarApiError('SDK_WALLET_PROVISIONING_FAILED');
    return wallet;
  }

  /**
   * Maps a persisted wallet to the public {@link WalletInfo} union. Shared by
   * `getWallet` and `getWallets` so the two can never disagree about how a
   * given custody is presented.
   */
  /**
   * The outcomes that ended in the user's own wallet: it was asked to sign and did not. A caller that tells a
   * decline from a failure ({@link fundCard}) asks here, since the outcome itself reads like any other error.
   */
  private readonly _walletRefusals = new WeakSet<object>();

  private _walletRefused<T extends { status: 'error' }>(outcome: T): T {
    this._walletRefusals.add(outcome);
    return outcome;
  }

  /** A funding payment that failed for a reason other than a decline: an error with its code when it has one. */
  private _fundingError(outcome: { code?: string | undefined; details?: string; message?: string }): Error {
    if (!outcome.code) return new Error(outcome.message ?? outcome.details ?? 'Failed to send the funding payment');
    return new PollarApiError(outcome.code, {
      ...(outcome.details && { details: outcome.details }),
      ...(outcome.message && { message: outcome.message }),
    });
  }

  /** The outcome a signing call returns for a user with no wallet yet. */
  private _walletRequired(): { status: 'error'; code: string; details: string } {
    return { status: 'error', code: WALLET_REQUIRED_CODE, details: 'This user has no wallet yet. Call createWallet().' };
  }

  private _toWalletInfo(w: PollarPersistedWallet | undefined, opts: { includeChain: boolean }): WalletInfo | null {
    if (!w || !w.address) return null;
    // Wallet-status extras carried on every custody (see WalletInfo).
    const extra = {
      ...(opts.includeChain && w.chain !== undefined ? { chain: w.chain } : {}),
      ...(w.existsOnStellar !== undefined ? { existsOnStellar: w.existsOnStellar } : {}),
      ...(w.provisioning !== undefined ? { provisioning: w.provisioning } : {}),
      ...(w.unfunded ? { unfunded: true } : {}),
      ...(w.fundingMode !== undefined ? { fundingMode: w.fundingMode } : {}),
      ...(w.rail ? { rail: true } : {}),
    };
    switch (w.type) {
      case 'external':
        // The on-chain adapter id is only known client-side, from the adapter
        // currently attached - it is never persisted.
        return { custody: 'external', address: w.address, provider: this._walletAdapter?.type ?? null, ...extra };
      case 'smart':
        return { custody: 'smart', address: w.address, provider: 'passkey', ...extra };
      case 'internal':
        return { custody: 'internal', address: w.address, provider: (w.provider as string | undefined) ?? null, ...extra };
      default:
        return null;
    }
  }

  /**
   * For an EXTERNAL-wallet session whose signing adapter isn't attached (the host
   * didn't re-register the same `walletAdapters` this run, or the persisted
   * walletType row was lost), the embedded signer can't help: the platform holds
   * no key for a user-owned wallet. Return a clear reconnect error so the host can
   * prompt the user, instead of POSTing to the embedded endpoint for a confusing
   * 4xx. The session stays valid (reads/refresh still work); only signing needs the
   * wallet reconnected, so this is an error, NOT a logout.
   */
  private _externalSignerMissing(chain: 'STELLAR' | 'SOLANA' = 'STELLAR'): { status: 'error'; details: string } | null {
    if (this._ownWalletOn(chain) && !this._walletAdapter) {
      return { status: 'error', details: 'Wallet not connected. Reconnect your wallet to sign.' };
    }
    return null;
  }

  /**
   * The user's Stellar wallet. `session.wallet` is it by contract, except after
   * a login with a wallet on another chain, whose `wallet` has no address: the
   * co-signed or self-custody wallet the platform creates beside it is listed in `wallets[]`.
   */
  private _stellarWallet(): PollarPersistedWallet | null {
    const session = this._session;
    if (!session) return null;
    if (session.wallet?.address) return session.wallet;
    return session.wallets?.find((w) => (w.chain ?? 'STELLAR') === 'STELLAR' && w.address) ?? null;
  }

  /** Whether the user's wallet on `chain` is the one they brought, which only the connected adapter signs for. */
  private _ownWalletOn(chain: 'STELLAR' | 'SOLANA'): boolean {
    if (chain === 'STELLAR') return this._stellarWallet()?.type === 'external';
    return (this._session?.wallets ?? []).some((w) => w.chain === chain && w.type === 'external');
  }

  /**
   * The adapter that signs on Stellar: the connected one, only while the
   * user's Stellar wallet is their own. Any other Stellar wallet (custodial,
   * co-signed or self-custody) signs through the platform even when an adapter for another chain
   * is connected.
   */
  private _stellarAdapter(): WalletAdapter | null {
    return this._ownWalletOn('STELLAR') ? this._walletAdapter : null;
  }

  /**
   * Signs the given unsigned XDR and returns the signed XDR.
   *
   * - External wallets: signs locally via the wallet adapter.
   * - Embedded wallets: posts to `/tx/sign`. The backend signs (through
   *   wallet-service or the app's customer-managed adapter) and returns the
   *   signed XDR plus an `idempotencyKey` the caller should echo back to
   *   `submitTx`.
   *
   * Drives `_setTransactionState`: emits `signing` while in flight and
   * `signed` on success (or `error[phase: 'signing']` on failure). `buildData`
   * is threaded through if the consumer previously called `buildTx`.
   */
  async signTx(unsignedXdr: string, options?: { skipSponsorship?: boolean }): Promise<SignOutcome> {
    return this._signTx(unsignedXdr, options, true);
  }

  /**
   * `signTx` behind the confirmation step. `confirm` is false when the caller
   * already asked the user (`signAndSubmitTx`, `fundCard`). Wallet setup
   * (account creation, an external wallet's trustline) asks like any signature.
   */
  private async _signTx(
    unsignedXdr: string,
    options: { skipSponsorship?: boolean } | undefined,
    confirm: boolean,
  ): Promise<SignOutcome> {
    this._beginTx();
    const noSigner = this._externalSignerMissing();
    if (noSigner) return noSigner;
    // Smart-wallet (C-address/passkey) sessions sign via signAndSubmitTx
    // (_signSubmitSmart's passkey ceremony), not signTx. Bail BEFORE emitting any
    // tx state so a UI subscribed to onTransactionStateChange isn't stranded on
    // 'signing' (mirrors signAuthEntry, which emits no tx state for this case).
    if (this._stellarWallet()?.type === 'smart') {
      return {
        status: 'error',
        details: 'signTx is not supported for smart (passkey) wallets; use signAndSubmitTx.',
      };
    }
    // Before the prompt: a user with no wallet is never asked to sign.
    const stellarAdapter = this._stellarAdapter();
    if (!stellarAdapter && !this._stellarWallet()?.address) return this._walletRequired();
    const buildData = this._buildDataOf(unsignedXdr);
    if (confirm) {
      const answer = await this._confirm({ kind: 'sign', network: 'STELLAR', unsignedXdr, ...(buildData && { buildData }) });
      if (!answer.ok) return this._declined('signing', buildData, answer);
    }
    this._setTransactionState({ step: 'signing', ...(buildData && { buildData }) });

    // External adapter signs directly (smart sessions already returned above).
    if (stellarAdapter) {
      const accountToSign = this._stellarWallet()?.address;
      const signOpts = accountToSign
        ? { networkPassphrase: this._networkPassphrase(), accountToSign }
        : { networkPassphrase: this._networkPassphrase() };
      // Stellar XDR signing. A non-Stellar adapter never reaches the /tx pipeline
      // (Solana uses the atomic transfer), so a missing method is a bug, not flow.
      if (!stellarAdapter.signTransaction) {
        throw new Error(`[PollarClient] wallet adapter "${stellarAdapter.type}" cannot sign a Stellar transaction`);
      }
      try {
        const { signedTxXdr } = await stellarAdapter.signTransaction(unsignedXdr, signOpts);
        this._setTransactionState({
          step: 'signed',
          signedXdr: signedTxXdr,
          ...(buildData && { buildData }),
        });
        return { status: 'signed', signedXdr: signedTxXdr };
      } catch (err) {
        const details = err instanceof Error ? err.message : undefined;
        this._setTransactionState({
          step: 'error',
          phase: 'signing',
          ...(buildData && { buildData }),
          ...(details && { details }),
        });
        return this._walletRefused({ status: 'error', ...(details && { details }) });
      }
    }

    // Embedded path: backend signs and returns the XDR + idempotencyKey. By
    // default the backend also applies sponsorship (per the app's dashboard
    // config), returning a fee-bumped envelope the caller can broadcast directly
    // - the app pays the fee. Pass `skipSponsorship` to force the user to pay.
    const address = this._stellarWallet()?.address;
    if (!address) return this._walletRequired();
    try {
      const { data, error } = await this._api.POST('/tx/sign', {
        body: { address, unsignedXdr, ...(options?.skipSponsorship && { skipSponsorship: true }) },
      });
      if (!error && data?.success && data.content && 'signedXdr' in data.content) {
        const { signedXdr, idempotencyKey, sponsored } = data.content;
        this._setTransactionState({
          step: 'signed',
          signedXdr,
          submissionToken: idempotencyKey,
          sponsored,
          ...(buildData && { buildData }),
        });
        return { status: 'signed', signedXdr, submissionToken: idempotencyKey, sponsored };
      }
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosign(pendingRequest, {
          intent: 'sign',
          phase: 'signing',
          ...(buildData && { buildData }),
          expect: sameStellarTransaction(unsignedXdr),
        });
      }
      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'signing',
        ...(buildData && { buildData }),
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({
        step: 'error',
        phase: 'signing',
        ...(buildData && { buildData }),
        ...(details && { details }),
      });
      return { status: 'error', ...(details && { details }) };
    }
  }

  /**
   * The SEP-43 path of an external wallet: it is handed the preimage and answers the signature alone. The
   * confirmation reads the entry the preimage binds. Null for every other wallet, which signs the entry.
   */
  private async _signAuthPreimage(preimageXdr: string, entryXdr: string): Promise<SignAuthEntryOutcome | null> {
    if (this._stellarWallet()?.type === 'smart') return null;
    const stellarAdapter = this._stellarAdapter();
    if (!stellarAdapter) return null;
    if (!stellarAdapter.signAuthEntry) {
      throw new Error(`[PollarClient] wallet adapter "${stellarAdapter.type}" cannot sign a Soroban auth entry`);
    }
    const answer = await this._confirm(await this._authEntryConfirmation(entryXdr));
    if (!answer.ok) return { status: 'error', code: answer.code, details: answer.details };
    const accountToSign = this._stellarWallet()?.address;
    try {
      const { signedAuthEntry } = await stellarAdapter.signAuthEntry(preimageXdr, {
        networkPassphrase: this._networkPassphrase(),
        ...(accountToSign ? { accountToSign } : {}),
      });
      return { status: 'signed', signedAuthEntry };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      return { status: 'error', ...(details && { details }) };
    }
  }

  /**
   * Sign a single Soroban authorization entry (`SorobanAuthorizationEntry`).
   *
   * Use this when a contract is the transaction source (e.g. it sponsors the
   * gas and swaps the fee out of the user's token) and only needs the user's
   * address-credentials authorization, not a full signed envelope. The signed
   * entry is returned as base64 XDR for the caller to compose into its tx.
   *
   * - External wallets (Freighter/Albedo) sign the entry via the provider.
   * - Embedded wallets are signed by the backend, which FIRST validates the
   *   entry's invocation tree against the app's contract/function allowlist and
   *   caps the validity window - entries touching a non-allowlisted contract or
   *   function, or expiring too far ahead, are rejected.
   * - Co-signed wallets pass the same checks, then the device votes:
   *   it recomputes the entry's hash itself before approving, like a
   *   transaction. With `cosignManual` the outcome is `cosign_pending`.
   *
   * It passes the confirmation policy first. A token
   * `transfer` whose contract is a priced Stellar asset counts its USD value
   * against a window; any other entry has no known value and asks.
   *
   * @param entryXdr base64 XDR of the unsigned `SorobanAuthorizationEntry`.
   * @param options.validUntilLedger absolute ledger the signature expires at
   *   (computed from the network's latest ledger). Ignored on the external-wallet
   *   path, where the provider sets its own expiration.
   */
  async signAuthEntry(entryXdr: string, options: { validUntilLedger: number }): Promise<SignAuthEntryOutcome> {
    const noSigner = this._externalSignerMissing();
    if (noSigner) return noSigner;
    // Smart-wallet (C-address/passkey) sessions sign auth entries with their
    // passkey credential, NOT the embedded endpoint. Standalone signAuthEntry
    // doesn't run that ceremony, so return an explicit, actionable error instead
    // of silently POSTing to /tx/sign-auth-entry (which would sign with the wrong
    // key / 4xx). Mirrors the smart guards on the signing paths.
    if (this._stellarWallet()?.type === 'smart') {
      return {
        status: 'error',
        details: 'signAuthEntry is not supported for smart (passkey) wallets in this SDK build.',
      };
    }
    // Before the prompt: a user with no wallet, or a wallet that cannot sign an entry, is never asked to confirm one.
    const stellarAdapter = this._stellarAdapter();
    if (stellarAdapter && !stellarAdapter.signAuthEntry) {
      throw new Error(`[PollarClient] wallet adapter "${stellarAdapter.type}" cannot sign a Soroban auth entry`);
    }
    const address = this._stellarWallet()?.address;
    if (!stellarAdapter && !address) return this._walletRequired();
    const answer = await this._confirm(await this._authEntryConfirmation(entryXdr));
    if (!answer.ok) return { status: 'error', code: answer.code, details: answer.details };
    // External adapter: the provider signs the entry directly.
    if (stellarAdapter?.signAuthEntry) {
      const accountToSign = address;
      try {
        const { signedAuthEntry } = await stellarAdapter.signAuthEntry(entryXdr, {
          // Pass the CURRENT network (like signTx) so an external adapter signs
          // on the configured network even after a mid-session setNetwork(), not
          // a network captured when the adapter was constructed.
          networkPassphrase: this._networkPassphrase(),
          ...(accountToSign ? { accountToSign } : {}),
        });
        return { status: 'signed', signedAuthEntry };
      } catch (err) {
        const details = err instanceof Error ? err.message : undefined;
        return { status: 'error', ...(details && { details }) };
      }
    }

    // Embedded path: backend enforces the app's auth-entry policy, then signs.
    if (!address) return this._walletRequired();
    try {
      const { data, error } = await this._api.POST('/tx/sign-auth-entry', {
        body: { address, entryXdr, validUntilLedger: options.validUntilLedger },
      });
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosignAuthEntry(pendingRequest, { entryXdr, validUntilLedger: options.validUntilLedger });
      }
      if (!error && data?.success && data.content && 'signedAuthEntry' in data.content) {
        return { status: 'signed', signedAuthEntry: data.content.signedAuthEntry };
      }
      const { code, details } = this._resolveTxApiError(error, data);
      return { status: 'error', ...(code && { code }), ...(details && { details }) };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      return { status: 'error', ...(details && { details }) };
    }
  }

  // --- Stellar SEP ownership proofs (client.stellar.*) --------------------------

  /**
   * SEP-53 message signing (`client.stellar.sep53.signMessage`). Returns a base64
   * signature + signer address a verifier checks under the `sep53` scheme.
   *
   * - External wallets sign client-side via the adapter's `signStellarMessage`
   *   (Freighter/SWK produce the SEP-53 framing natively; Albedo has none).
   * - Embedded wallets sign server-side via `/stellar/sep53/sign`, where the
   *   backend applies the mandatory SEP-53 prefix.
   * - Smart (passkey) wallets cannot: a C-address has no classic ed25519 key.
   */
  private async _sep53SignMessage(message: string): Promise<StellarMessageProof> {
    const noSigner = this._externalSignerMissing();
    if (noSigner) return noSigner;
    if (this._stellarWallet()?.type === 'smart') {
      return { status: 'error', details: 'SEP-53 message signing is not supported for smart (passkey) wallets.' };
    }
    const address = this._stellarWallet()?.address;
    if (!address) return this._walletRequired();

    // External adapter signs directly (smart already returned above).
    const stellarAdapter = this._stellarAdapter();
    if (stellarAdapter && !stellarAdapter.signStellarMessage) {
      return { status: 'error', details: `Wallet "${stellarAdapter.type}" does not support message signing (SEP-53).` };
    }
    // A signed message can stand for the user anywhere it is accepted: they read it first, like a transaction.
    const answer = await this._confirm({ kind: 'sign_message', network: 'STELLAR', operation: 'sign_message', message });
    if (!answer.ok) return { status: 'error', code: answer.code, details: answer.details };
    if (stellarAdapter?.signStellarMessage) {
      try {
        const { signature, signerAddress } = await stellarAdapter.signStellarMessage(message, {
          networkPassphrase: this._networkPassphrase(),
          ...(address ? { accountToSign: address } : {}),
        });
        return { status: 'signed', signature, signerAddress: signerAddress ?? address, scheme: 'sep53' };
      } catch (err) {
        const details = err instanceof Error ? err.message : undefined;
        return { status: 'error', ...(details && { details }) };
      }
    }

    // Embedded: backend signs with the user's key (SEP-53 prefix enforced there).
    try {
      const { data, error } = await this._api.POST('/stellar/sep53/sign', { body: { address, message } });
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosignProof(pendingRequest, (approved) =>
          approved.signature
            ? { status: 'signed', signature: approved.signature, signerAddress: approved.signWith, scheme: 'sep53' }
            : { status: 'error', code: 'SDK_COSIGN_NO_SIGNATURE', details: 'the approved request carries no signature' },
        );
      }
      if (!error && data?.success && data.content && 'signature' in data.content) {
        return {
          status: 'signed',
          signature: data.content.signature,
          signerAddress: data.content.signerAddress,
          scheme: 'sep53',
        };
      }
      const { code, details } = apiErrorFields(error);
      return { status: 'error', ...(code && { code }), ...(details && { details }) };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      return { status: 'error', ...(details && { details }) };
    }
  }

  /**
   * SEP-10 challenge signing (`client.stellar.sep10.sign`). The verifier builds
   * the challenge; this signs it and returns the signed XDR for the verifier to
   * check with `WebAuth.readChallengeTx`.
   *
   * - External wallets sign the challenge transaction via the adapter.
   * - Embedded wallets sign via `/stellar/sep10/sign`, which reuses the audited
   *   sign-sep10-challenge endpoint (validates the challenge is un-submittable).
   * - Smart (passkey) wallets cannot: SEP-10 is for classic accounts.
   */
  private async _sep10Sign(params: Sep10SignParams): Promise<Sep10Proof> {
    const noSigner = this._externalSignerMissing();
    if (noSigner) return noSigner;
    if (this._stellarWallet()?.type === 'smart') {
      return {
        status: 'error',
        details: 'SEP-10 is for classic accounts; smart (passkey) wallets cannot sign a SEP-10 challenge.',
      };
    }
    const address = this._stellarWallet()?.address;
    if (!address) return this._walletRequired();

    const stellarAdapter = this._stellarAdapter();
    if (stellarAdapter) {
      if (!stellarAdapter.signTransaction) {
        return { status: 'error', details: `Wallet "${stellarAdapter.type}" cannot sign a SEP-10 challenge.` };
      }
      try {
        const { signedTxXdr } = await stellarAdapter.signTransaction(params.challengeXdr, {
          networkPassphrase: this._networkPassphrase(),
          ...(address ? { accountToSign: address } : {}),
        });
        return { status: 'signed', signedXdr: signedTxXdr, signerAddress: address };
      } catch (err) {
        const details = err instanceof Error ? err.message : undefined;
        return { status: 'error', ...(details && { details }) };
      }
    }

    // Embedded path.
    try {
      const { data, error } = await this._api.POST('/stellar/sep10/sign', {
        body: {
          address,
          challengeXdr: params.challengeXdr,
          ...(params.homeDomains !== undefined ? { homeDomains: params.homeDomains } : {}),
          ...(params.webAuthDomain !== undefined ? { webAuthDomain: params.webAuthDomain } : {}),
        },
      });
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosignProof(pendingRequest, (approved) =>
          approved.signedXdr
            ? { status: 'signed', signedXdr: approved.signedXdr, signerAddress: approved.account ?? approved.signWith }
            : { status: 'error', code: 'SDK_COSIGN_NO_SIGNATURE', details: 'the approved request carries no signature' },
        );
      }
      if (!error && data?.success && data.content && 'signedXdr' in data.content) {
        return { status: 'signed', signedXdr: data.content.signedXdr, signerAddress: data.content.signerAddress };
      }
      const { code, details } = apiErrorFields(error);
      return { status: 'error', ...(code && { code }), ...(details && { details }) };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      return { status: 'error', ...(details && { details }) };
    }
  }

  /**
   * The request a signing call answered with instead of a signature: a 2xx
   * whose code is `SDK_COSIGN_PENDING` (openapi-fetch files every 2xx under
   * `data`, so the 202 arrives here, not in `error`).
   */
  private _cosignPendingOf(data: unknown): CosignRequest | null {
    const d = data as
      | { code?: string; content?: { pendingSignature?: { kind?: string; request?: CosignRequest } } }
      | undefined;
    const request =
      d?.code === 'SDK_COSIGN_PENDING' && d.content?.pendingSignature?.kind === 'cosign'
        ? d.content.pendingSignature.request
        : null;
    if (!request) return null;
    // Every caller hands the request straight to a settle step that votes it
    // unless the app votes itself: marked before it reaches the store, so the
    // prompt never opens on a vote this client is about to cast.
    if (!this._cosignManual) this._autoHandling.add(request.id);
    this._noteCosignRequest(request);
    return request;
  }

  /** Current pending co-sign requests, as last learned from the API. */
  getCosignState(): CosignState {
    return { ...this._cosignState, pending: [...this._cosignState.pending] };
  }

  /**
   * Subscribe to a co-signed signature stopping because this device is not one
   * of the wallet's devices (another origin or install of the same user). The
   * signing call still ends in `SDK_COSIGN_DEVICE_NOT_ENROLLED`; this is the
   * cue to offer adding the device. No replay.
   */
  onCosignDeviceNotEnrolled(cb: () => void): () => void {
    this._deviceNotEnrolledListeners.add(cb);
    return () => {
      this._deviceNotEnrolledListeners.delete(cb);
    };
  }

  /**
   * Subscribe to the API refusing a call because the user's co-signed wallet has
   * no recovery method yet (`SDK_WALLET_RECOVERY_REQUIRED`): a signature, a send,
   * an on-ramp. The call still fails with that code; this is the cue to open the
   * recovery setup. No replay.
   */
  onWalletRecoveryRequired(cb: () => void): () => void {
    this._walletRecoveryRequiredListeners.add(cb);
    return () => {
      this._walletRecoveryRequiredListeners.delete(cb);
    };
  }

  private _emitWalletRecoveryRequired(): void {
    this._emit(this._walletRecoveryRequiredListeners, 'onWalletRecoveryRequired');
  }

  private _emitDeviceNotEnrolled(): void {
    this._emit(this._deviceNotEnrolledListeners, 'onCosignDeviceNotEnrolled');
  }

  /**
   * Refuse a vote this device cannot cast before stamping it. A failed check
   * lets the vote go ahead: the relay refuses a key that is not enrolled anyway.
   */
  /**
   * The ways the signed-in user signs in and whether they sign with a passkey, read
   * once per session. Null while nobody is signed in or it cannot be read.
   */
  async getSignInMethods(): Promise<SignInMethodsState | null> {
    await this._initialized;
    return this._session ? this._passkeyApprover.signIn() : null;
  }

  /** Subscribe to {@link getSignInMethods}: read, changed, or null at sign-out. No replay. */
  onSignInMethodsChange(cb: (state: SignInMethodsState | null) => void): () => void {
    this._signInListeners.add(cb);
    return () => {
      this._signInListeners.delete(cb);
    };
  }

  /**
   * Called when a signature was refused because the user has to create a passkey
   * that signs: the app requires one, or their wallet does not hold the one they
   * chose. `@pollar/react` opens the sign-in methods on it.
   */
  onPasskeySetupRequired(cb: () => void): () => void {
    this._passkeySetupListeners.add(cb);
    return () => {
      this._passkeySetupListeners.delete(cb);
    };
  }

  private async _assertDeviceEnrolled(): Promise<void> {
    const enrolled = await this.cosign.isDeviceEnrolled().catch(() => true);
    if (!enrolled)
      throw new PollarApiError('SDK_COSIGN_DEVICE_NOT_ENROLLED', { reason: 'this device is not one of the wallet devices' });
  }

  /** Subscribe to co-sign state. Replays the current value on subscribe. */
  onCosignStateChange(cb: (state: CosignState) => void): () => void {
    this._cosignStateListeners.add(cb);
    this._replay(cb, 'onCosignStateChange', this.getCosignState());
    return () => {
      this._cosignStateListeners.delete(cb);
    };
  }

  /** The confirmations waiting for the user under `confirmation: 'prompt'`. */
  getPendingConfirmations(): PendingConfirmation[] {
    return [...this._confirmations.values()];
  }

  /**
   * Subscribe to the confirmations a signing call is waiting on. Replays the
   * current list on subscribe. `@pollar/react` and `@pollar/react-native`
   * render them; a headless app shows each one and calls `confirm()` or
   * `reject()`. Under `'prompt'` a signing call fails with
   * `SDK_CONFIRMATION_UNAVAILABLE` while nothing is subscribed, rather than
   * signing unasked.
   */
  onConfirmationRequest(cb: (pending: PendingConfirmation[]) => void): () => void {
    this._confirmationListeners.add(cb);
    this._replay(cb, 'onConfirmationRequest', this.getPendingConfirmations());
    return () => {
      this._confirmationListeners.delete(cb);
    };
  }

  private _emitConfirmations(): void {
    this._emit(this._confirmationListeners, 'onConfirmationRequest', this.getPendingConfirmations());
  }

  /**
   * Ask the user before a signature, per the confirmation policy (see
   * `PollarClientConfig.confirmation`): `'auto'` answers yes at once, an open
   * window answers yes while the signature fits in it, and otherwise the
   * request goes to the subscribers until one of them settles it. A ramp leg
   * always asks. A smart (passkey) wallet's send does not come here: the
   * passkey ceremony asks.
   */
  private async _confirm(input: Omit<ConfirmationRequest, 'id' | 'createdAt'>): Promise<ConfirmationAnswer> {
    // The wallet's own setup takes no passkey (see CosignManager), so it follows the app's policy.
    const setup = input.operation === 'change_trust' || input.operation === 'create_account';
    const passkey = !setup && !!(await this._passkeyApprover.state())?.active;
    const policy: ConfirmationPolicy =
      // A passkey is asked for every signature, and the user reads what it signs first
      // wherever something can show it.
      this._rampSigning > 0 || (passkey && this._confirmationListeners.size > 0)
        ? 'prompt'
        : effectivePolicy(this._confirmation, await this._appSignConfirmation());
    if (policy === 'auto') return { ok: true };
    if (policy !== 'prompt' && this._confirmWindow.isOpen(policy.window.seconds, Date.now())) {
      const usd = usdValueOf(input, await this._usdPrices());
      if (this._confirmWindow.take(usd, policy.window.maxUsd)) return { ok: true };
    }
    const answer = await this._askUser(passkey ? { ...input, passkey } : input);
    if (answer.ok && policy !== 'prompt') this._confirmWindow.open(Date.now());
    return answer;
  }

  /**
   * Approve a provider's sign-in on this device without a prompt, when the
   * app's confirmation is `'auto'` (the stricter of the code's and the
   * dashboard's). Only a request `recognizedSignInRequest` reads as a sign-in
   * qualifies: it moves nothing and nothing is sent. It is the one step of a
   * ramp that `'auto'` covers; every other ramp signature asks. Resolves true
   * once the device voted, false when the request is left for the prompt
   * (another policy, `cosignManual`, not a sign-in, or a vote that failed).
   */
  async autoApproveSignIn(request: CosignRequest): Promise<boolean> {
    if (this._cosignManual || !recognizedSignInRequest(request).ok) return false;
    if (effectivePolicy(this._confirmation, await this._appSignConfirmation()) !== 'auto') return false;
    this._autoHandling.add(request.id);
    try {
      await this._assertDeviceEnrolled();
      await this.cosign.settle(await this.cosign.approve(request));
      return true;
    } catch (err) {
      this._log.warn('[PollarClient] a sign-in was not approved automatically; it is left for the prompt', err);
      return false;
    } finally {
      this._autoHandling.delete(request.id);
    }
  }

  /**
   * A request read from the server. Wallet setup the app's `'auto'` confirmation may cover is held back from the
   * store while {@link _autoApproveSetup} decides, so the prompt never opens on a vote this client casts.
   */
  private _receiveCosignRequest(request: CosignRequest): void {
    const mayBeAuto =
      !this._cosignManual &&
      (this._confirmation === undefined || this._confirmation === 'auto') &&
      !this._autoHandling.has(request.id) &&
      !this._autoSetupTried.has(request.id) &&
      isAutoApprovableSetup(request);
    if (mayBeAuto) {
      this._autoSetupTried.add(request.id);
      this._autoHandling.add(request.id);
      void this._autoApproveSetup(request);
    }
    this._noteCosignRequest(request);
  }

  /**
   * Vote the wallet's own setup without a prompt when the app's confirmation is `'auto'` (the stricter of the
   * code's and the dashboard's): the account's creation and the trustlines of the assets the app enables, paid by
   * the app. It moves nothing of the user's. The payload is read again after the rebuild that precedes a vote, so
   * what gets approved is what was recognized. Anything else, and any failure, leaves the request for the prompt.
   */
  private async _autoApproveSetup(request: CosignRequest): Promise<void> {
    const session = this._session?.clientSessionId;
    const signedIn = () => !!session && this._session?.clientSessionId === session;
    try {
      if (effectivePolicy(this._confirmation, await this._appSignConfirmation()) !== 'auto') {
        this._autoHandling.delete(request.id);
        if (signedIn()) this._noteCosignRequest(request);
        return;
      }
      // What the prompt checks before it lets the user approve: this device votes, on the quorum its custody promises.
      const quorum = await this.cosign.inspectQuorum();
      if (!quorum.ok) throw new Error(quorum.reason);
      const current = request.refreshable ? await this.cosign.refresh(request) : request;
      if (!isAutoApprovableSetup(current)) throw new Error('the rebuilt request is not wallet setup');
      if (!signedIn()) return;
      const resolved = await this.cosign.settle(await this.cosign.approve({ ...current, refreshable: false }));
      if (resolved.status === 'PENDING') this._reopenCosign(resolved);
    } catch (err) {
      if (!signedIn()) return;
      this._log.warn('[PollarClient] wallet setup was not approved automatically; it is left for the prompt', err);
      this._reopenCosign(request);
    } finally {
      this._autoHandling.delete(request.id);
    }
  }

  /**
   * Revealing the recovery phrase asks under every policy, `'auto'` and an open window included: no amount bounds
   * what the phrase gives away.
   */
  private async _confirmWalletExport(): Promise<void> {
    const network = this.getWallets()[0]?.chain ?? 'STELLAR';
    const answer = await this._askUser({ kind: 'export_wallet', network, operation: 'export_wallet' });
    if (!answer.ok) throw new PollarApiError(answer.code, { details: answer.details });
  }

  private _askUser(input: Omit<ConfirmationRequest, 'id' | 'createdAt'>): Promise<ConfirmationAnswer> {
    if (this._confirmationListeners.size === 0) {
      return Promise.resolve({
        ok: false,
        code: 'SDK_CONFIRMATION_UNAVAILABLE',
        details:
          "confirmation is 'prompt' but nothing shows the prompt: mount PollarProvider or subscribe with onConfirmationRequest",
      });
    }
    const id = randomUUID();
    return new Promise((resolve) => {
      const settle = (answer: ConfirmationAnswer) => () => {
        if (!this._confirmations.delete(id)) return;
        this._emitConfirmations();
        resolve(answer);
      };
      this._confirmations.set(id, {
        ...input,
        id,
        createdAt: new Date().toISOString(),
        confirm: settle({ ok: true }),
        reject: settle({ ok: false, code: 'SDK_CONFIRMATION_DECLINED', details: 'the user declined the transaction' }),
      });
      this._emitConfirmations();
    });
  }

  /** The outcome of a signing call the user did not confirm; the state machine ends in `error` for the modal UIs. */
  private _declined(
    phase: TxErrorPhase,
    buildData: TxBuildContent | undefined,
    answer: { code: string; details: string },
  ): { status: 'error'; code: string; details: string } {
    this._setTransactionState({
      step: 'error',
      phase,
      code: answer.code,
      details: answer.details,
      ...(buildData && { buildData }),
    });
    return { status: 'error', code: answer.code, details: answer.details };
  }

  /**
   * A request this call stops voting while it is still open. It was kept out of the store for the vote; it goes
   * back in, and the pending requests are read again, so the prompt offers what the call leaves behind.
   */
  private _reopenCosign(request: CosignRequest): void {
    this._autoHandling.delete(request.id);
    this._noteCosignRequest(request);
    void this.cosign.pending().catch((err) => {
      this._log.warn('[PollarClient] could not read the co-sign requests left open', err);
    });
  }

  /**
   * What a signing call does with the 202 a co-signed wallet answers with.
   * `cosignManual` hands the request back as `cosign_pending`. Otherwise the
   * device votes here: `approve` refreshes, verifies the payload against what
   * the signing provider is about to sign and stamps the approval; that vote completes the
   * quorum, so the request normally comes back final and the call ends the way
   * a custodial one does. Any failure on the way (a payload that does not
   * match what was asked, a rebuild that fails) rejects the request, which
   * ends it for good. The signing provider finishing late is polled
   * a few times; past that the request is returned pending and
   * `client.cosign.get(id, { sync: true })` reads its outcome.
   */
  private _settleCosign(request: CosignRequest, ctx: Extract<CosignSettleContext, { intent: 'sign' }>): Promise<SignOutcome>;
  private _settleCosign(
    request: CosignRequest,
    ctx: Extract<CosignSettleContext, { intent: 'sign_and_send' }>,
  ): Promise<SubmitOutcome>;
  private async _settleCosign(request: CosignRequest, ctx: CosignSettleContext): Promise<SignOutcome | SubmitOutcome> {
    const { buildData } = ctx;
    // Before anything else, the vote left to the app included: a request that is not what was asked is closed.
    const mismatch = ctx.expect?.(request) ?? null;
    if (mismatch) {
      const refused = await this._refuseCosign(request, mismatch);
      this._setTransactionState({ step: 'error', phase: ctx.phase, ...refused, ...(buildData && { buildData }) });
      return { status: 'error', ...refused, ...(buildData && { buildData }) };
    }
    this._setTransactionState({ step: 'awaiting_cosign', request, ...(buildData && { buildData }) });
    if (this._cosignManual) return { status: 'cosign_pending', request, ...(buildData && { buildData }) };
    this._autoHandling.add(request.id);
    try {
      await this._assertDeviceEnrolled();
      const resolved = await this.cosign.settle(await this.cosign.approve(request));
      if (resolved.status === 'PENDING') this._reopenCosign(resolved);
      return await this._outcomeOfCosign(resolved, ctx);
    } catch (err) {
      // A call that never answered says nothing about the vote: it may have landed
      // (the signing provider signed, Pollar voted, the transaction went out). The request says
      // what happened; rejecting it here could report a send that succeeded as failed.
      if (isRetryableTransportError(err)) {
        try {
          const resolved = await this.cosign.settle(await this.cosign.get(request.id, { sync: true }));
          if (resolved.status === 'PENDING') this._reopenCosign(resolved);
          return await this._outcomeOfCosign(resolved, ctx);
        } catch {
          this._reopenCosign(request);
          return { status: 'cosign_pending', request, ...(buildData && { buildData }) };
        }
      }
      // A rate limit refused the vote, not the request: it stays open for the user to approve in a moment.
      if (isRateLimited(err)) {
        this._reopenCosign(request);
        return { status: 'cosign_pending', request, ...(buildData && { buildData }) };
      }
      const code = err instanceof PollarApiError ? err.code : undefined;
      let details = err instanceof Error ? err.message : undefined;
      if (err instanceof PollarApiError && code === 'SDK_COSIGN_VERIFICATION_FAILED') {
        details = stringField(err.body.verification, 'reason') ?? details;
      }
      // This call reports the send as failed, so the request must not stay
      // approvable: the prompt would later offer a send the user was told failed.
      await this.cosign.reject(request).catch((rejectErr) => {
        this._log.warn('[PollarClient] could not reject a co-sign request after a failed send', rejectErr);
      });
      if (code === 'SDK_COSIGN_DEVICE_NOT_ENROLLED') this._emitDeviceNotEnrolled();
      this._setTransactionState({
        step: 'error',
        phase: ctx.phase,
        ...(buildData && { buildData }),
        ...(details && { details }),
        ...(code && { code }),
      });
      return { status: 'error', ...(details && { details }), ...(code && { code }) };
    } finally {
      this._autoHandling.delete(request.id);
    }
  }

  /**
   * What the confirmation shows for an auth entry: a token transfer with its
   * destination, and its asset and decimal amount when the contract is the
   * Stellar asset contract of a priced asset (the window counts it then). A
   * transfer on any other contract shows the amount in the token's base units
   * (`amountBaseUnits`), and any other entry is shown bare; both always ask.
   */
  private async _authEntryConfirmation(entryXdr: string): Promise<Omit<ConfirmationRequest, 'id' | 'createdAt'>> {
    const base = { kind: 'sign_auth_entry' as const, network: 'STELLAR' as const, authEntryXdr: entryXdr };
    const transfer = authEntryTransfer(entryXdr);
    if (!transfer) return { ...base, operation: 'invoke_contract' };
    const contract = encodeStellarAddress('contract', transfer.contract);
    const details: Record<string, unknown> = { destination: transfer.to, asset: contract, contract };
    const passphrase = this._networkPassphrase();
    for (const price of await this._usdPrices()) {
      if (price.chain !== 'STELLAR') continue;
      const id = await stellarAssetContractId(price.asset, passphrase);
      if (id && id.every((b, i) => b === transfer.contract[i])) {
        details.asset = price.asset === 'native' ? 'XLM' : price.asset.split(':')[0];
        details.assetKey = price.asset;
        // A Stellar asset contract counts in stroops; any other token's decimals are not known here.
        details.amount = formatStroops(transfer.amount);
        break;
      }
    }
    if (details.amount === undefined) details.amountBaseUnits = transfer.amount.toString();
    return { ...base, operation: 'transfer', details };
  }

  /** Closes a request that is not what the call asked for, and names the refusal. */
  private async _refuseCosign(
    request: CosignRequest,
    details: string,
  ): Promise<{ code: 'SDK_COSIGN_VERIFICATION_FAILED'; details: string }> {
    await this.cosign.reject(request).catch((err) => {
      this._log.warn('[PollarClient] could not reject a co-sign request that was not the one asked for', err);
    });
    return { code: 'SDK_COSIGN_VERIFICATION_FAILED', details };
  }

  /**
   * {@link _settleCosign} for an auth entry: the same vote and the same
   * failure handling, ending in the signed entry. An auth entry moves no
   * transaction state. `asked` is the entry the caller handed over: the
   * request has to sign that one, with the expiration asked for.
   */
  private async _settleCosignAuthEntry(
    request: CosignRequest,
    asked: { entryXdr: string; validUntilLedger: number },
  ): Promise<SignAuthEntryOutcome> {
    const mismatch = authEntryMismatch(request.unsignedPayload, asked.entryXdr, asked.validUntilLedger);
    if (mismatch) return { status: 'error', ...(await this._refuseCosign(request, mismatch)) };
    if (this._cosignManual) return { status: 'cosign_pending', request };
    this._autoHandling.add(request.id);
    try {
      await this._assertDeviceEnrolled();
      const resolved = await this.cosign.settle(await this.cosign.approve(request));
      if (resolved.status === 'PENDING') this._reopenCosign(resolved);
      return authEntryOutcomeOf(resolved);
    } catch (err) {
      if (isRetryableTransportError(err)) {
        try {
          const resolved = await this.cosign.settle(await this.cosign.get(request.id, { sync: true }));
          if (resolved.status === 'PENDING') this._reopenCosign(resolved);
          return authEntryOutcomeOf(resolved);
        } catch {
          this._reopenCosign(request);
          return { status: 'cosign_pending', request };
        }
      }
      if (isRateLimited(err)) {
        this._reopenCosign(request);
        return { status: 'cosign_pending', request };
      }
      const code = err instanceof PollarApiError ? err.code : undefined;
      let details = err instanceof Error ? err.message : undefined;
      if (err instanceof PollarApiError && code === 'SDK_COSIGN_VERIFICATION_FAILED') {
        details = stringField(err.body.verification, 'reason') ?? details;
      }
      await this.cosign.reject(request).catch((rejectErr) => {
        this._log.warn('[PollarClient] could not reject a co-sign request after a failed auth-entry signing', rejectErr);
      });
      if (code === 'SDK_COSIGN_DEVICE_NOT_ENROLLED') this._emitDeviceNotEnrolled();
      return { status: 'error', ...(details && { details }), ...(code && { code }) };
    } finally {
      this._autoHandling.delete(request.id);
    }
  }

  /**
   * Vote a co-sign request for an ownership proof (SEP-10, SEP-53) on this device
   * and read what the signing provider signed; `outcomeOf` reads the proof off the approved request.
   */
  private async _settleCosignProof<T extends { status: string }>(
    request: CosignRequest,
    outcomeOf: (approved: CosignRequest) => T,
  ): Promise<T | { status: 'cosign_pending'; request: CosignRequest } | { status: 'error'; details?: string; code?: string }> {
    if (this._cosignManual) return { status: 'cosign_pending', request };
    const read = (resolved: CosignRequest) => {
      if (resolved.status === 'PENDING') {
        this._reopenCosign(resolved);
        return { status: 'cosign_pending' as const, request: resolved };
      }
      if (resolved.status !== 'APPROVED') {
        return {
          status: 'error' as const,
          code: `SDK_COSIGN_${resolved.status}`,
          details: resolved.failureReason ?? `co-sign request ${resolved.status.toLowerCase()}`,
        };
      }
      return outcomeOf(resolved);
    };
    this._autoHandling.add(request.id);
    try {
      await this._assertDeviceEnrolled();
      return read(await this.cosign.settle(await this.cosign.approve(request)));
    } catch (err) {
      if (isRetryableTransportError(err)) {
        try {
          return read(await this.cosign.settle(await this.cosign.get(request.id, { sync: true })));
        } catch {
          this._reopenCosign(request);
          return { status: 'cosign_pending', request };
        }
      }
      if (isRateLimited(err)) {
        this._reopenCosign(request);
        return { status: 'cosign_pending', request };
      }
      const code = err instanceof PollarApiError ? err.code : undefined;
      let details = err instanceof Error ? err.message : undefined;
      if (err instanceof PollarApiError && code === 'SDK_COSIGN_VERIFICATION_FAILED') {
        details = stringField(err.body.verification, 'reason') ?? details;
      }
      await this.cosign.reject(request).catch((rejectErr) => {
        this._log.warn('[PollarClient] could not reject a co-sign request after a failed proof signing', rejectErr);
      });
      if (code === 'SDK_COSIGN_DEVICE_NOT_ENROLLED') this._emitDeviceNotEnrolled();
      return { status: 'error', ...(details && { details }), ...(code && { code }) };
    } finally {
      this._autoHandling.delete(request.id);
    }
  }

  /** The signing outcome a final (or still pending) co-sign request amounts to. */
  private async _outcomeOfCosign(resolved: CosignRequest, ctx: CosignSettleContext): Promise<SignOutcome | SubmitOutcome> {
    const { buildData } = ctx;
    const extra = buildData ? { buildData } : {};
    if (resolved.status === 'PENDING') return { status: 'cosign_pending', request: resolved, ...extra };
    if (resolved.status !== 'APPROVED') {
      return {
        status: 'error',
        code: `SDK_COSIGN_${resolved.status}`,
        details: resolved.failureReason ?? `co-sign request ${resolved.status.toLowerCase()}`,
        ...extra,
      };
    }
    if (ctx.intent === 'sign') {
      if (resolved.signedXdr) return { status: 'signed', signedXdr: resolved.signedXdr };
      return { status: 'error', code: 'SDK_COSIGN_NO_SIGNATURE', details: 'the approved request carries no signature' };
    }
    const submit = resolved.submit;
    if (!submit) {
      if (resolved.signedXdr) return this.submitTx(resolved.signedXdr);
      return {
        status: 'error',
        code: 'SDK_COSIGN_NO_SIGNATURE',
        details: 'the approved request carries no signature',
        ...extra,
      };
    }
    if (submit.status === 'SUCCESS') return { status: 'success', hash: submit.hash, ...extra };
    if (submit.status === 'PENDING') return this._awaitTxConfirmation(submit.hash, ctx.phase, buildData, extra);
    return {
      status: 'error',
      hash: submit.hash,
      ...(submit.code && { code: submit.code }),
      ...(submit.resultCode && { details: submit.resultCode, resultCode: submit.resultCode }),
      ...(submit.message && { message: submit.message }),
      ...extra,
    };
  }

  /**
   * Fold a request into the co-sign store and, when it is the one the
   * transaction state machine is waiting on, move that machine too: the vote
   * either produced a signed XDR (split flow), submitted the transaction
   * (atomic flows) or ended it.
   */
  private _noteCosignRequest(request: CosignRequest): void {
    if (isStaleCosignCopy(request, { settled: this._settledCosign, proposed: this._proposedCosign })) return;
    if (request.activityId) this._proposedCosign.add(request.id);
    const seenSettled = this._settledCosign.has(request.id);
    if (request.status !== 'PENDING') {
      // An approved derivation added a wallet on a new chain; the session
      // learns of it from the server, not from the request.
      if (request.kind === 'ACCOUNT' && request.status === 'APPROVED' && !this._settledCosign.has(request.id)) {
        void this.refreshWalletState();
      }
      // A created account or an added trustline makes sdk-api open the request
      // for the next asset the app enables, before this answer leaves it; read
      // it now so the prompt shows it instead of waiting for the next login.
      if (
        request.status === 'APPROVED' &&
        request.submit?.status === 'SUCCESS' &&
        (request.intent === 'account_create' || request.operation === 'change_trust') &&
        !this._settledCosign.has(request.id) &&
        !this._cosignManual
      ) {
        void this.cosign.pending().catch((err) => {
          this._log.warn('[PollarClient] could not read the next co-sign request', err);
        });
      }
      this._settledCosign.add(request.id);
    }
    const pending = this._cosignState.pending.filter((r) => r.id !== request.id);
    if (request.status === 'PENDING' && !this._autoHandling.has(request.id)) pending.push(request);
    // A request read again after it settled (its confirmation, followed until the chain answers) updates the last
    // resolved one only while it still is that one: a late answer never takes the place of a request resolved since.
    const shown = this._cosignState.lastResolved;
    const takesOver = request.status !== 'PENDING' && (!seenSettled || !shown || shown.id === request.id);
    const lastResolved = takesOver ? request : shown;
    this._cosignState = { pending, ...(lastResolved ? { lastResolved } : {}) };
    this._emit(this._cosignStateListeners, 'onCosignStateChange', this.getCosignState());

    const tx = this._transactionState;
    if (!tx || tx.step !== 'awaiting_cosign' || tx.request.id !== request.id || request.status === 'PENDING') return;
    const buildData = tx.buildData;
    if (request.status !== 'APPROVED') {
      this._setTransactionState({
        step: 'error',
        phase: 'signing',
        details: request.failureReason ?? `co-sign request ${request.status.toLowerCase()}`,
        code: `SDK_COSIGN_${request.status}`,
        ...(buildData && { buildData }),
      });
      return;
    }
    if (request.submit) {
      const { sponsored } = request.submit;
      if (request.submit.status === 'SUCCESS') {
        this._setTransactionState({
          step: 'success',
          hash: request.submit.hash,
          ...(sponsored !== undefined && { sponsored }),
          ...(buildData && { buildData }),
        });
      } else if (request.submit.status === 'PENDING') {
        this._setTransactionState({
          step: 'submitted',
          hash: request.submit.hash,
          ...(sponsored !== undefined && { sponsored }),
          ...(buildData && { buildData }),
        });
      } else {
        this._setTransactionState({
          step: 'error',
          phase: 'submitting',
          ...(request.submit.code && { code: request.submit.code }),
          ...(request.submit.resultCode && { details: request.submit.resultCode }),
          ...(request.submit.message && { message: request.submit.message }),
          ...(buildData && { buildData }),
        });
      }
      return;
    }
    if (request.signedXdr) {
      this._setTransactionState({ step: 'signed', signedXdr: request.signedXdr, ...(buildData && { buildData }) });
    }
  }

  /**
   * Normalize a backend API error into { details, code, message }. `code` is the
   * precise backend ErrorCode (e.g. `TX_FEE_LIMIT_EXCEEDED`) for programmatic
   * handling; `message` is a friendly string from the error catalog; `details`
   * is the raw diagnostic. Lets tx flows surface a typed reason instead of an
   * opaque details string.
   */
  private _resolveTxApiError(error: unknown, data?: unknown): { details?: string; code?: string; message?: string } {
    // On a non-2xx the failure envelope is in `error`; on a 2xx with
    // `success:false` it rides in `data` - fall back to it so the backend's
    // code/message contract isn't dropped on the 2xx-failure path.
    const e = apiErrorFields(error ?? data);
    const details = e.details ?? e.message;
    const code = e.code;
    if (!code) return details ? { details } : {};
    const { message } = resolveAuthError(code, details ?? code);
    // A wallet its app has not funded answers the code of one still being created. `details` carries the
    // reason, so the text and a headless caller tell the two apart, and the session learns it from the server.
    if (code === WALLET_NOT_READY_CODE && stringField(error ?? data, 'reason') === WALLET_UNFUNDED_REASON) {
      void this.refreshWalletState();
      return { code, message, details: WALLET_UNFUNDED_REASON };
    }
    // The same code for a creation that failed: "try again in a moment" is false for it.
    if (code === WALLET_NOT_READY_CODE && stringField(error ?? data, 'provisioning') === 'FAILED') {
      return { code, message, details: WALLET_FAILED_REASON };
    }
    return { code, message, ...(details && { details }) };
  }

  /**
   * Fetch a transaction's on-chain status by hash via `GET /tx/status`.
   * `PENDING` means it is not yet ledger-confirmed (or outside the RPC retention
   * window). Useful for headless callers polling a `pending` {@link SubmitOutcome}
   * themselves; the built-in submit flow already polls internally (see
   * {@link _awaitTxConfirmation}).
   */
  async getTxStatus(hash: string): Promise<{
    hash: string;
    status: 'PENDING' | 'SUCCESS' | 'FAILED';
    resultCode?: string;
    /** A Stellar tx that failed on its operations: each operation's result code (e.g. `paymentNoDestination`). */
    operationCodes?: string[];
    message?: string;
    ledger?: number;
  }> {
    const { data, error } = await this._api.GET('/tx/status', {
      params: { query: { hash } },
    });
    if (!error && data?.success && data.content) return data.content;
    const { details } = this._resolveTxApiError(error, data);
    throw new Error(details ?? 'Failed to fetch transaction status');
  }

  /**
   * A submit endpoint acked the tx (`PENDING`) without waiting for ledger
   * confirmation, because the SDK sends `waitForConfirmation: false`, so the
   * one HTTP call returns in ~1-3s instead of blocking up to ~30s (longer than
   * the request timeout). We finish the job here by polling `GET /tx/status` with
   * short, DPoP-authed GETs, driving the state machine `submitted` to `success` /
   * `error` and returning the final outcome. If the window elapses still-pending,
   * we leave `submitted` and return `pending` (the tx may yet confirm; the caller
   * can re-check via {@link getTxStatus}).
   *
   * `errorPhase` matches the calling flow so a FAILED tx stamps the right phase.
   */
  private async _awaitTxConfirmation(
    hash: string,
    errorPhase: 'submitting' | 'signing-submitting' | 'building-signing-submitting',
    buildData: TxBuildContent | undefined,
    outcomeExtra: { buildData?: TxBuildContent },
  ): Promise<SubmitOutcome> {
    const gen = this._txStartGen;
    // ~40s window (ledgers close every ~5s). Polls are cheap; poll a bit faster
    // than ledger cadence so we observe confirmation promptly without hammering.
    const POLL_INTERVAL_MS = 2_500;
    const MAX_POLLS = 16;
    for (let i = 0; i < MAX_POLLS; i++) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      // A logout / new login landed mid-poll; this tx belongs to the old
      // session. Stop touching state and report the last known status.
      if (this._sessionGeneration !== gen) return { status: 'pending', hash, ...outcomeExtra };
      let status: Awaited<ReturnType<PollarClient['getTxStatus']>>;
      try {
        status = await this.getTxStatus(hash);
      } catch {
        continue; // transient RPC / network blip; keep polling
      }
      const settled = this._settleTxStatus(status, hash, errorPhase, buildData, outcomeExtra);
      if (settled) return settled;
      // PENDING: keep polling
    }
    // Still pending after the window: the call answers `pending` and the transaction is read on in the background.
    this._watchSlowTx(hash, errorPhase, buildData, gen);
    return { status: 'pending', hash, ...outcomeExtra };
  }

  /** The state and outcome of a transaction the network settled; null while it is still pending. */
  private _settleTxStatus(
    status: Awaited<ReturnType<PollarClient['getTxStatus']>>,
    hash: string,
    errorPhase: 'submitting' | 'signing-submitting' | 'building-signing-submitting',
    buildData: TxBuildContent | undefined,
    outcomeExtra: { buildData?: TxBuildContent },
  ): SubmitOutcome | null {
    if (status.status === 'SUCCESS') {
      this._setTransactionState({ step: 'success', hash, ...(buildData && { buildData }) });
      return { status: 'success', hash, ...outcomeExtra };
    }
    if (status.status === 'FAILED') {
      const code = onChainErrorCode(status.resultCode, ...(status.operationCodes ?? []));
      this._setTransactionState({
        step: 'error',
        phase: errorPhase,
        ...(buildData && { buildData }),
        ...(status.resultCode && { details: status.resultCode }),
        ...(code && { code }),
        ...(status.message && { message: status.message }),
      });
      return {
        status: 'error',
        hash,
        ...outcomeExtra,
        ...(status.resultCode && { details: status.resultCode, resultCode: status.resultCode }),
        ...(code && { code }),
        ...(status.message && { message: status.message }),
      };
    }
    return null;
  }

  /**
   * A transaction still pending when its confirmation window closed. The call
   * that sent it has already answered `pending`; the transaction state goes on
   * to `success` or `error` by itself, read further and further apart, so a
   * prompt showing it never stays on a spinner. The longest validity window
   * the server builds is five minutes: past {@link SLOW_TX_GIVE_UP_MS} the
   * transaction can no longer land, and a read that still finds it pending
   * ends it as `TX_NOT_CONFIRMED`; when that read fails it ends as
   * `TX_SUBMIT_UNCONFIRMED`, since nothing says whether it landed. Reading
   * stops at logout, at destroy, and once another transaction replaces it.
   */
  private _watchSlowTx(
    hash: string,
    errorPhase: 'submitting' | 'signing-submitting' | 'building-signing-submitting',
    buildData: TxBuildContent | undefined,
    gen: number,
  ): void {
    const current = () => {
      const state = this._transactionState;
      return !this._destroyed && this._sessionGeneration === gen && state?.step === 'submitted' && state.hash === hash;
    };
    if (!current()) return;
    this._setTransactionState({ step: 'submitted', hash, ...(buildData && { buildData }), slow: true });
    const startedAt = Date.now();
    let attempt = 0;
    const schedule = () => {
      const delay = SLOW_TX_POLL_MS[Math.min(attempt++, SLOW_TX_POLL_MS.length - 1)]!;
      const timer = setTimeout(() => {
        this._slowTxTimers.delete(timer);
        void tick();
      }, delay);
      // A transaction still being read must not keep a Node process (a script, a test) alive.
      (timer as { unref?: () => void }).unref?.();
      this._slowTxTimers.add(timer);
    };
    const tick = async () => {
      if (!current()) return;
      // The clock alone never ends it: a device asleep past the window wakes to a transaction that may have landed.
      // "Nothing moved" is said only by a read that still finds it pending; with no read to go by, it ends as sent
      // and unconfirmed, which tells the user to check before sending again.
      const expired = Date.now() - startedAt > SLOW_TX_GIVE_UP_MS;
      const giveUp = (code: 'TX_NOT_CONFIRMED' | 'TX_SUBMIT_UNCONFIRMED') =>
        this._setTransactionState({ step: 'error', phase: errorPhase, ...(buildData && { buildData }), code });
      let status: Awaited<ReturnType<PollarClient['getTxStatus']>>;
      try {
        status = await this.getTxStatus(hash);
      } catch {
        if (!current()) return;
        if (expired) giveUp('TX_SUBMIT_UNCONFIRMED');
        else schedule(); // transient RPC / network blip; keep reading
        return;
      }
      if (!current()) return;
      if (this._settleTxStatus(status, hash, errorPhase, buildData, {})) return;
      if (expired) giveUp('TX_NOT_CONFIRMED');
      else schedule();
    };
    schedule();
  }

  /**
   * Submits a signed XDR via `/tx/submit` regardless of wallet type
   * (embedded or external). Routing through sdk-api gives us:
   *   - End-to-end tx_records persistence with full phase lifecycle so the
   *     developer dashboard can show every tx (both embedded and external
   *     wallet flows) at `/apps/:id/monitor/transactions`.
   *   - Idempotency tracking via `submissionToken` (returned by `signTx`).
   *   - A single response shape (SUCCESS / PENDING / FAILED) shared by both
   *     flows (a direct-to-Horizon submit is synchronous, so on its own it can
   *     only report SUCCESS or error).
   *
   * The extra hop adds ~50-150 ms vs. submitting straight to Horizon; the
   * persistence + observability win is worth it.
   *
   * Drives `_setTransactionState`: emits `submitting` while in flight,
   * `submitted` on Horizon ack (pending), `success` on ledger confirmation,
   * or `error[phase: 'submitting']` on failure.
   */
  async submitTx(signedXdr: string, opts?: { submissionToken?: string }): Promise<SubmitOutcome> {
    this._txStartGen = this._sessionGeneration;
    const buildData = this._currentBuildData();
    const outcomeExtra: { buildData?: TxBuildContent } = buildData ? { buildData } : {};
    this._setTransactionState({ step: 'submitting', signedXdr, ...(buildData && { buildData }) });

    const address = this._stellarWallet()?.address ?? '';
    try {
      const { data, error } = await this._api.POST('/tx/submit', {
        body: {
          address,
          signedXdr,
          ...(opts?.submissionToken && { idempotencyKey: opts.submissionToken }),
          // Return on network ack (fast) instead of blocking ~30s for ledger
          // confirmation; we poll GET /tx/status below. Keeps the one request
          // well under the timeout, so it can't trip a transport-retry replay.
          waitForConfirmation: false,
        },
        // Embedded submit does server-side work (wallet-service sign + network
        // submit) that can exceed the 10s default; give it the longer budget.
        headers: { 'x-pollar-timeout-ms': String(this._submitTimeoutMs) },
      });
      if (!error && data?.success && data.content) {
        const { hash, status: backendStatus } = data.content;
        const sponsored = 'sponsored' in data.content ? data.content.sponsored : undefined;
        const resultCode = 'resultCode' in data.content ? data.content.resultCode : undefined;
        if (backendStatus === 'SUCCESS') {
          this._setTransactionState({
            step: 'success',
            hash,
            ...(sponsored !== undefined && { sponsored }),
            ...(buildData && { buildData }),
          });
          return { status: 'success', hash, ...outcomeExtra };
        }
        if (backendStatus === 'PENDING') {
          this._setTransactionState({
            step: 'submitted',
            hash,
            ...(sponsored !== undefined && { sponsored }),
            ...(buildData && { buildData }),
          });
          return this._awaitTxConfirmation(hash, 'submitting', buildData, outcomeExtra);
        }
        const code = onChainErrorCode(resultCode);
        this._setTransactionState({
          step: 'error',
          phase: 'submitting',
          ...(buildData && { buildData }),
          ...(resultCode && { details: resultCode }),
          ...(code && { code }),
        });
        return {
          status: 'error',
          hash,
          ...outcomeExtra,
          ...(resultCode && { details: resultCode, resultCode }),
          ...(code && { code }),
        };
      }
      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'submitting',
        ...(buildData && { buildData }),
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return {
        status: 'error',
        ...outcomeExtra,
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({
        step: 'error',
        phase: 'submitting',
        ...(buildData && { buildData }),
        ...(details && { details }),
      });
      return { status: 'error', ...outcomeExtra, ...(details && { details }) };
    }
  }

  /**
   * Signs and submits in one logical step. Returns a {@link SubmitOutcome}.
   *
   * - **External wallets**: composes `signTx` + `submitTx` client-side. State
   *   machine sees the full granular sequence `signing -> signed -> submitting
   *   -> success` because the underlying methods each emit.
   * - **Embedded wallets**: atomic `/tx/sign-and-send` round-trip. State
   *   machine emits the compound `signing-submitting` step (the SDK can't
   *   observe when one phase ends and the next begins inside that single
   *   backend call) and then transitions to `submitted` (Horizon ack only) or
   *   `success` (ledger-confirmed), or `error[phase: 'signing-submitting']`.
   */
  async signAndSubmitTx(unsignedXdr?: string): Promise<SubmitOutcome> {
    this._beginTx();
    const noSigner = this._externalSignerMissing();
    if (noSigner) return noSigner;
    // Smart wallet: there is no unsigned XDR - sign the prepared auth digest
    // with the passkey and submit, using the build already on the state machine.
    if (this._stellarWallet()?.type === 'smart') {
      const buildData = this._currentBuildData();
      if (!buildData?.smart) {
        const details = 'no prepared smart transaction; call buildTx first';
        this._setTransactionState({ step: 'error', phase: 'signing', details });
        return { status: 'error', details };
      }
      return this._signSubmitSmart(buildData);
    }

    if (!unsignedXdr) {
      this._setTransactionState({ step: 'error', phase: 'signing', details: 'missing unsigned transaction' });
      return { status: 'error', details: 'missing unsigned transaction' };
    }
    if (!this._stellarAdapter() && !this._stellarWallet()?.address) return this._walletRequired();

    const confirmBuild = this._buildDataOf(unsignedXdr);
    const answer = await this._confirm({
      kind: 'sign_and_send',
      network: 'STELLAR',
      unsignedXdr,
      ...(confirmBuild && { buildData: confirmBuild }),
    });
    if (!answer.ok) return this._declined('signing-submitting', confirmBuild, answer);

    if (this._stellarAdapter()) {
      // External - the composed signTx+submitTx already emit the granular
      // state-machine sequence. We just pass outcomes through.
      const signed = await this._signTx(unsignedXdr, undefined, false);
      if (signed.status === 'error') {
        return {
          status: 'error',
          ...(confirmBuild && { buildData: confirmBuild }),
          ...(signed.code && { code: signed.code }),
          ...(signed.details && { details: signed.details }),
        };
      }
      if (signed.status === 'cosign_pending') return { status: 'cosign_pending', request: signed.request };
      return this.submitTx(signed.signedXdr);
    }

    // Embedded - atomic single backend call. Compound state.
    const buildData = confirmBuild;
    const outcomeExtra: { buildData?: TxBuildContent } = buildData ? { buildData } : {};

    this._setTransactionState({ step: 'signing-submitting', ...(buildData && { buildData }) });

    const body: TxSignAndSendBody = {
      address: this._stellarWallet()?.address ?? '',
      unsignedXdr,
      // Async ack + client-side status poll (see submitTx / _awaitTxConfirmation).
      waitForConfirmation: false,
    };
    try {
      const { data, error } = await this._api.POST('/tx/sign-and-send', {
        body,
        headers: { 'x-pollar-timeout-ms': String(this._submitTimeoutMs) },
      });
      if (!error && data?.success && data.content && 'hash' in data.content) {
        const { hash, status: backendStatus } = data.content;
        const sponsored = 'sponsored' in data.content ? data.content.sponsored : undefined;
        const resultCode = 'resultCode' in data.content ? data.content.resultCode : undefined;
        if (backendStatus === 'SUCCESS') {
          this._setTransactionState({
            step: 'success',
            hash,
            ...(sponsored !== undefined && { sponsored }),
            ...(buildData && { buildData }),
          });
          return { status: 'success', hash, ...outcomeExtra };
        }
        if (backendStatus === 'PENDING') {
          this._setTransactionState({
            step: 'submitted',
            hash,
            ...(sponsored !== undefined && { sponsored }),
            ...(buildData && { buildData }),
          });
          return this._awaitTxConfirmation(hash, 'signing-submitting', buildData, outcomeExtra);
        }
        // backendStatus === 'FAILED'
        const code = onChainErrorCode(resultCode);
        this._setTransactionState({
          step: 'error',
          phase: 'signing-submitting',
          ...(buildData && { buildData }),
          ...(resultCode && { details: resultCode }),
          ...(code && { code }),
        });
        return {
          status: 'error',
          hash,
          ...outcomeExtra,
          ...(resultCode && { details: resultCode, resultCode }),
          ...(code && { code }),
        };
      }
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosign(pendingRequest, {
          intent: 'sign_and_send',
          phase: 'signing-submitting',
          ...(buildData && { buildData }),
          expect: sameStellarTransaction(unsignedXdr),
        });
      }
      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'signing-submitting',
        ...(buildData && { buildData }),
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return {
        status: 'error',
        ...outcomeExtra,
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({
        step: 'error',
        phase: 'signing-submitting',
        ...(buildData && { buildData }),
        ...(details && { details }),
      });
      return { status: 'error', ...outcomeExtra, ...(details && { details }) };
    }
  }

  /**
   * One-shot: build -> sign -> submit, returning the final {@link SubmitOutcome}.
   *
   * - **External wallets**: composes `buildTx` + `signAndSubmitTx` client-side.
   *   State machine sees the full granular sequence (`building -> built ->
   *   signing -> signed -> submitting -> success`) because each composed call
   *   emits its own transitions.
   * - **Embedded wallets**: single round-trip to `/tx/build-sign-submit`. The
   *   signed XDR never leaves the backend. State machine emits the compound
   *   `building-signing-submitting` step (the SDK can't observe individual
   *   phase boundaries inside one atomic call) and then transitions to
   *   `submitted` / `success` / `error[phase: 'building-signing-submitting']`.
   *
   * If you need granular UI feedback for embedded flows (separate
   * "Building...", "Signing...", "Submitting..." indicators), call `buildTx`,
   * `signTx`, and `submitTx` separately instead.
   *
   * `submit.idempotencyKey` names one transaction on the embedded path: a retry
   * with the same key answers with the transaction the backend already sent.
   */
  async buildAndSignAndSubmitTx(
    operation: TxBuildBody['operation'],
    params: TxBuildBody['params'],
    options?: TxBuildBody['options'],
    submit?: { idempotencyKey?: string },
  ): Promise<SubmitOutcome> {
    this._beginTx();
    const noSigner = this._externalSignerMissing();
    if (noSigner) return noSigner;
    // Smart wallet (passkey / C-address): build (prepare) -> sign the auth digest
    // with the passkey -> submit. The signed entry is assembled server-side.
    if (this._stellarWallet()?.type === 'smart') {
      return this._runSmartTx(operation, params, options);
    }

    if (this._stellarAdapter()) {
      const built = await this.buildTx(operation, params, options);
      if (built.status === 'error') {
        return {
          status: 'error',
          ...(built.details && { details: built.details }),
          ...(built.code && { code: built.code }),
          ...(built.message && { message: built.message }),
        };
      }
      if (!built.buildData.unsignedXdr) {
        return { status: 'error', details: 'build returned no unsigned transaction' };
      }
      return this.signAndSubmitTx(built.buildData.unsignedXdr);
    }

    // Embedded path - single backend call, compound state-machine step.
    const stellarAddress = this._stellarWallet()?.address;
    if (!stellarAddress) {
      this._setTransactionState({ step: 'error', phase: 'building-signing-submitting', details: 'No wallet connected' });
      return { status: 'error', details: 'No wallet connected' };
    }
    const answer = await this._confirm({
      kind: 'build_sign_submit',
      network: 'STELLAR',
      operation,
      // The memo routes the funds at an exchange: it is part of what the user confirms.
      details: { ...(params as Record<string, unknown>), ...(options?.memo && { memo: options.memo }) },
    });
    if (!answer.ok) return this._declined('building-signing-submitting', undefined, answer);
    this._setTransactionState({ step: 'building-signing-submitting' });
    try {
      const { data, error } = await this._api.POST('/tx/build-sign-submit', {
        body: {
          address: stellarAddress,
          operation,
          params,
          options: options ?? {},
          ...(submit?.idempotencyKey && { idempotencyKey: submit.idempotencyKey }),
          // Async ack + client-side status poll (see submitTx / _awaitTxConfirmation).
          waitForConfirmation: false,
        } as TxBuildBody & { idempotencyKey?: string; waitForConfirmation?: boolean },
        // Atomic build + sign + submit is the slowest tx call; give it the
        // longer submit budget so a real success isn't cut at the 10s default.
        headers: { 'x-pollar-timeout-ms': String(this._submitTimeoutMs) },
      });
      if (!error && data?.success && data.content && 'hash' in data.content) {
        // This endpoint is multichain, so its 200 is a union and only the
        // Stellar member carries `resultCode`. This call always sends a Stellar
        // body, but the type still has to be narrowed to say so.
        const { hash, status: backendStatus } = data.content;
        const sponsored = 'sponsored' in data.content ? data.content.sponsored : undefined;
        const resultCode = 'resultCode' in data.content ? data.content.resultCode : undefined;
        if (backendStatus === 'SUCCESS') {
          this._setTransactionState({ step: 'success', hash, ...(sponsored !== undefined && { sponsored }) });
          return { status: 'success', hash };
        }
        if (backendStatus === 'PENDING') {
          this._setTransactionState({ step: 'submitted', hash, ...(sponsored !== undefined && { sponsored }) });
          return this._awaitTxConfirmation(hash, 'building-signing-submitting', undefined, {});
        }
        const code = onChainErrorCode(resultCode);
        this._setTransactionState({
          step: 'error',
          phase: 'building-signing-submitting',
          ...(resultCode && { details: resultCode }),
          ...(code && { code }),
        });
        return { status: 'error', hash, ...(resultCode && { details: resultCode, resultCode }), ...(code && { code }) };
      }
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosign(pendingRequest, {
          intent: 'sign_and_send',
          phase: 'building-signing-submitting',
          ...(operation === 'payment' && {
            expect: samePayment(params as { destination: string; amount: string; asset?: unknown }),
          }),
        });
      }
      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'building-signing-submitting',
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({
        step: 'error',
        phase: 'building-signing-submitting',
        ...(details && { details }),
      });
      return { status: 'error', ...(details && { details }) };
    }
  }

  /**
   * Send a payment on any chain the user holds a wallet on.
   *
   * One entry point, two mechanisms, because the chains genuinely differ:
   * Stellar routes through {@link buildAndSignAndSubmitTx} (which still handles
   * external adapters and passkey wallets via the split flow), while a chain
   * whose signature expires does the whole thing in one server-side call.
   *
   * A Solana wallet the user signs with themselves (SIWS login) is the one
   * exception to the single call: the backend builds, the wallet signs here,
   * the backend submits ({@link _sendSolanaExternal}). An external EVM wallet
   * is refused: EVM sends are custodial or co-signed, both in one call.
   *
   * `idempotencyKey` names one payment the user means to make: send the same key
   * when retrying it (a response that never arrived) and the backend answers
   * with the transfer it already sent instead of sending again. Without one,
   * every call is a new payment. On Stellar the key reaches the backend for a
   * wallet Pollar signs for; a wallet that signs for itself submits under the
   * key of its own signature.
   */
  async sendPayment(params: SendPaymentParams): Promise<SubmitOutcome> {
    if (params.chain === undefined || params.chain === 'STELLAR') {
      return this.buildAndSignAndSubmitTx(
        'payment',
        { destination: params.destination, amount: params.amount, asset: params.asset },
        params.options,
        params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : undefined,
      );
    }

    const send = params as Extract<SendPaymentParams, { chain: 'SOLANA' | 'HEDERA' | EvmChain }>;
    const chain = send.chain;
    const label = isEvmChain(chain) ? EVM_CHAIN_INFO[chain].label : { SOLANA: 'Solana', HEDERA: 'Hedera' }[chain];
    this._beginTx();
    // `session.wallet` is the Stellar wallet by contract (null after a SIWS
    // login), so the other chains' wallets are looked up in `wallets[]`.
    const wallet = this.getWallets().find((w) => w.chain === chain);
    if (!wallet) {
      this._setTransactionState({ step: 'error', phase: 'building-signing-submitting', details: `No ${label} wallet` });
      return { status: 'error', details: `No ${label} wallet` };
    }
    if (isEvmChain(chain) && wallet.custody === 'external') {
      const details = `An external ${label} wallet signs its own transactions; Pollar does not send from it.`;
      this._setTransactionState({ step: 'error', phase: 'building-signing-submitting', details });
      return { status: 'error', details };
    }
    const answer = await this._confirm({
      kind: 'build_sign_submit',
      network: chain,
      operation: 'payment',
      details: { destination: send.destination, amount: send.amount, ...(send.mint ? { mint: send.mint } : {}) },
    });
    if (!answer.ok) return this._declined('building-signing-submitting', undefined, answer);

    if (chain === 'SOLANA' && wallet.custody === 'external')
      return this._sendSolanaExternal(send as Extract<SendPaymentParams, { chain: 'SOLANA' }>);

    this._setTransactionState({ step: 'building-signing-submitting' });
    try {
      const { data, error } = await this._api.POST('/tx/build-sign-submit', {
        body: {
          chain,
          operation: 'payment',
          params: {
            destination: send.destination,
            amount: send.amount,
            // The asset is the chain-specific part: an SPL mint on Solana, an
            // ERC-20 contract on an EVM chain, an HTS token id on Hedera (`token` on the wire for both).
            ...(send.mint ? (chain === 'SOLANA' ? { mint: send.mint } : { token: send.mint }) : {}),
          },
          // The submit is a single shot and the backend dedupes on this key: the caller's own key makes a
          // retry of the same payment return the transfer it already sent.
          idempotencyKey: send.idempotencyKey ?? randomUUID(),
          waitForConfirmation: false,
        },
        headers: { 'x-pollar-timeout-ms': String(this._submitTimeoutMs) },
      });

      if (!error && data?.success && data.content && 'hash' in data.content) {
        const { hash, status: backendStatus } = data.content;
        const sponsored = 'sponsored' in data.content ? data.content.sponsored : undefined;
        if (backendStatus === 'SUCCESS') {
          this._setTransactionState({ step: 'success', hash, ...(sponsored !== undefined && { sponsored }) });
          return { status: 'success', hash };
        }
        if (backendStatus === 'PENDING') {
          this._setTransactionState({ step: 'submitted', hash, ...(sponsored !== undefined && { sponsored }) });
          return this._awaitTxConfirmation(hash, 'building-signing-submitting', undefined, {});
        }
        this._setTransactionState({ step: 'error', phase: 'building-signing-submitting' });
        return { status: 'error', hash };
      }
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosign(pendingRequest, {
          intent: 'sign_and_send',
          phase: 'building-signing-submitting',
          ...(chain !== 'HEDERA' && { expect: sameTransfer({ destination: send.destination, amount: send.amount }) }),
        });
      }

      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'building-signing-submitting',
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'building-signing-submitting', ...(details && { details }) });
      return { status: 'error', ...(details && { details }) };
    }
  }

  /**
   * A Solana transfer from a wallet the user signs with themselves: the backend
   * compiles it around the user's address (`/tx/build`), the connected wallet
   * signs it, and the backend broadcasts it (`/tx/submit`), adding the app's
   * sponsor signature when the token is sponsored. One `idempotencyKey` ties
   * the two calls to one record. The blockhash the build binds lasts about a
   * minute, which is why the wallet is asked to sign right away.
   */
  private async _sendSolanaExternal(params: Extract<SendPaymentParams, { chain: 'SOLANA' }>): Promise<SubmitOutcome> {
    const noSigner = this._externalSignerMissing('SOLANA');
    if (noSigner) {
      this._setTransactionState({ step: 'error', phase: 'building', details: noSigner.details });
      return noSigner;
    }
    const adapter = this._walletAdapter;
    if (!adapter?.signSolanaTransaction) {
      const details = `Wallet "${adapter?.type}" cannot sign a Solana transaction.`;
      this._setTransactionState({ step: 'error', phase: 'building', details });
      return { status: 'error', details };
    }
    const idempotencyKey = params.idempotencyKey ?? randomUUID();
    const body = {
      chain: 'SOLANA' as const,
      operation: 'payment' as const,
      params: { destination: params.destination, amount: params.amount, ...(params.mint ? { mint: params.mint } : {}) },
      idempotencyKey,
    };

    this._setTransactionState({ step: 'building' });
    let unsignedTransaction: string;
    try {
      const { data, error } = await this._api.POST('/tx/build', { body });
      const content = !error && data?.success && data.content && 'unsignedTransaction' in data.content ? data.content : null;
      if (!content?.unsignedTransaction) {
        const { details, code, message } = this._resolveTxApiError(error, data);
        this._setTransactionState({
          step: 'error',
          phase: 'building',
          ...(details && { details }),
          ...(code && { code }),
          ...(message && { message }),
        });
        return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
      }
      unsignedTransaction = content.unsignedTransaction;
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'building', ...(details && { details }) });
      return { status: 'error', ...(details && { details }) };
    }

    return this._signAndSubmitSolana(adapter.signSolanaTransaction.bind(adapter), unsignedTransaction, idempotencyKey);
  }

  /**
   * The second half of a Solana split flow: the connected wallet signs the
   * transaction the backend built, and the backend broadcasts it under the
   * build's `idempotencyKey` (`/tx/submit`), adding the app's sponsor signature
   * when the build was sponsored. Shared by an external wallet's transfer and swap.
   */
  private async _signAndSubmitSolana(
    sign: (transaction: Uint8Array, chain: string) => Promise<Uint8Array>,
    unsignedTransaction: string,
    idempotencyKey: string,
  ): Promise<SubmitOutcome> {
    this._setTransactionState({ step: 'signing' });
    let signedTransaction: string;
    try {
      const signed = await sign(hexToBytes(unsignedTransaction), this._solanaChainId());
      signedTransaction = bytesToHex(signed);
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'signing', ...(details && { details }) });
      return this._walletRefused({ status: 'error', ...(details && { details }) });
    }

    this._setTransactionState({ step: 'submitting' });
    try {
      const { data, error } = await this._api.POST('/tx/submit', {
        body: { chain: 'SOLANA', signedTransaction, idempotencyKey, waitForConfirmation: false },
        headers: { 'x-pollar-timeout-ms': String(this._submitTimeoutMs) },
      });
      if (!error && data?.success && data.content && 'hash' in data.content) {
        const { hash, status: backendStatus } = data.content;
        const sponsored = 'sponsored' in data.content ? data.content.sponsored : undefined;
        if (backendStatus === 'SUCCESS') {
          this._setTransactionState({ step: 'success', hash, ...(sponsored !== undefined && { sponsored }) });
          return { status: 'success', hash };
        }
        if (backendStatus === 'PENDING') {
          this._setTransactionState({ step: 'submitted', hash, ...(sponsored !== undefined && { sponsored }) });
          return this._awaitTxConfirmation(hash, 'submitting', undefined, {});
        }
        this._setTransactionState({ step: 'error', phase: 'submitting' });
        return { status: 'error', hash };
      }
      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'submitting',
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'submitting', ...(details && { details }) });
      return { status: 'error', ...(details && { details }) };
    }
  }

  /**
   * Signs a serialized Solana transaction with the user's own connected wallet
   * and returns it signed, without broadcasting. The wallet shows the
   * transaction and the user approves it there; Pollar adds no prompt of its
   * own. Hex or base64 in, answered in the same encoding: ramp and bridge
   * payloads carry hex (Pollar's Solana service), Solana RPC carries base64.
   * Throws when the session has no external Solana wallet that can sign.
   */
  async signSolanaTransaction(transaction: string): Promise<string> {
    const noSigner = this._externalSignerMissing('SOLANA');
    if (noSigner) throw new Error(noSigner.details);
    const adapter = this._walletAdapter;
    if (!adapter?.signSolanaTransaction)
      throw new Error(`Wallet "${adapter?.type ?? 'none'}" cannot sign a Solana transaction.`);
    // A serialized transaction in base64 always has a character outside 0-9a-f.
    const hex = /^(?:[0-9a-fA-F]{2})+$/.test(transaction);
    const signed = await adapter.signSolanaTransaction(
      hex ? hexToBytes(transaction) : base64urlDecode(transaction.replace(/\+/g, '-').replace(/\//g, '_')),
      this._solanaChainId(),
    );
    if (hex) return bytesToHex(signed);
    const encoded = base64urlEncode(signed).replace(/-/g, '+').replace(/_/g, '/');
    return encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=');
  }

  /** The Wallet Standard chain id the connected Solana wallet signs for; testnet means devnet here. */
  private _solanaChainId(): 'solana:mainnet' | 'solana:devnet' {
    return this.getNetwork() === 'mainnet' ? 'solana:mainnet' : 'solana:devnet';
  }

  /** Alias for {@link buildAndSignAndSubmitTx} - shorter "just do the thing" name. */
  async runTx(
    operation: TxBuildBody['operation'],
    params: TxBuildBody['params'],
    options?: TxBuildBody['options'],
    submit?: { idempotencyKey?: string },
  ): Promise<SubmitOutcome> {
    return this.buildAndSignAndSubmitTx(operation, params, options, submit);
  }

  /**
   * Smart-wallet (passkey / C-address) transaction: build (server prepares the
   * SAC transfer + returns the auth digest) -> sign the digest with the passkey
   * -> submit (server assembles the signed auth entry and broadcasts; the
   * sponsor pays the fee). State machine: building -> built -> signing ->
   * submitting -> success.
   */
  private async _runSmartTx(
    operation: TxBuildBody['operation'],
    params: TxBuildBody['params'],
    options?: TxBuildBody['options'],
  ): Promise<SubmitOutcome> {
    this._txStartGen = this._sessionGeneration;
    const address = this._stellarWallet()?.address;
    if (!address) {
      this._setTransactionState({ step: 'error', phase: 'building', details: 'No wallet connected' });
      return { status: 'error', details: 'No wallet connected' };
    }
    if (!this._passkeySign) {
      const details = 'Passkey signer not configured';
      this._setTransactionState({ step: 'error', phase: 'signing', details });
      return { status: 'error', details };
    }

    // 1. Build (prepare) - returns the auth digest to sign, not an unsigned XDR.
    this._setTransactionState({ step: 'building' });
    let buildData: TxBuildContent;
    try {
      const body = {
        address,
        operation,
        params,
        options: options ?? {},
      } as TxBuildBody;
      const { data, error } = await this._api.POST('/tx/build', { body });
      const built = !error && data?.success ? stellarBuildOf(data.content) : null;
      if (!built?.smart) {
        const { code } = apiErrorFields(error);
        const details = apiErrorFields(error).details ?? 'Failed to build transaction';
        this._setTransactionState({ step: 'error', phase: 'building', details, ...(code && { code }) });
        return { status: 'error', details, ...(code && { code }) };
      }
      buildData = built;
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'building', ...(details && { details }) });
      return { status: 'error', ...(details && { details }) };
    }
    this._setTransactionState({ step: 'built', buildData });

    return this._signSubmitSmart(buildData);
  }

  /**
   * Steps 2-3 of the smart-wallet flow: sign the prepared auth digest with the
   * passkey, then submit. Shared by `_runSmartTx` (atomic) and `signAndSubmitTx`
   * (split flow, when a smart build is already on the state machine).
   */
  private async _signSubmitSmart(buildData: TxBuildContent): Promise<SubmitOutcome> {
    this._txStartGen = this._sessionGeneration;
    const address = this._stellarWallet()?.address;
    const smart = buildData.smart;
    if (!address || !smart) {
      const details = 'no prepared smart transaction';
      this._setTransactionState({ step: 'error', phase: 'signing', buildData, details });
      return { status: 'error', buildData, details };
    }
    if (!this._passkeySign) {
      const details = 'Passkey signer not configured';
      this._setTransactionState({ step: 'error', phase: 'signing', buildData, details });
      return { status: 'error', buildData, details };
    }

    // 2. Sign the auth digest with the passkey (biometric prompt).
    this._setTransactionState({ step: 'signing', buildData });
    let assertion: Awaited<ReturnType<PasskeySigner>>;
    try {
      assertion = await this._passkeySign({ credentialId: smart.credentialId, challenge: smart.digest });
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'signing', buildData, ...(details && { details }) });
      return { status: 'error', buildData, ...(details && { details }) };
    }

    // 3. Submit - server assembles the signed auth entry and broadcasts.
    this._setTransactionState({ step: 'submitting', buildData });
    const outcomeExtra: { buildData: TxBuildContent } = { buildData };
    try {
      const { data, error } = await this._api.POST('/tx/submit', {
        body: {
          address,
          smart: { entryXdr: smart.entryXdr, funcXdr: smart.funcXdr, assertion },
        },
        headers: { 'x-pollar-timeout-ms': String(this._submitTimeoutMs) },
      });
      if (!error && data?.success && data.content) {
        const { hash, status: backendStatus } = data.content;
        const sponsored = 'sponsored' in data.content ? data.content.sponsored : undefined;
        const resultCode = 'resultCode' in data.content ? data.content.resultCode : undefined;
        if (backendStatus === 'SUCCESS') {
          this._setTransactionState({ step: 'success', hash, ...(sponsored !== undefined && { sponsored }), buildData });
          return { status: 'success', hash, ...outcomeExtra };
        }
        if (backendStatus === 'PENDING') {
          this._setTransactionState({ step: 'submitted', hash, ...(sponsored !== undefined && { sponsored }), buildData });
          return this._awaitTxConfirmation(hash, 'submitting', buildData, outcomeExtra);
        }
        const code = onChainErrorCode(resultCode);
        this._setTransactionState({
          step: 'error',
          phase: 'submitting',
          buildData,
          ...(resultCode && { details: resultCode }),
          ...(code && { code }),
        });
        return {
          status: 'error',
          hash,
          ...outcomeExtra,
          ...(resultCode && { details: resultCode, resultCode }),
          ...(code && { code }),
        };
      }
      const { details, code, message } = this._resolveTxApiError(error, data);
      this._setTransactionState({
        step: 'error',
        phase: 'submitting',
        buildData,
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      });
      return {
        status: 'error',
        ...outcomeExtra,
        ...(details && { details }),
        ...(code && { code }),
        ...(message && { message }),
      };
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'submitting', buildData, ...(details && { details }) });
      return { status: 'error', ...outcomeExtra, ...(details && { details }) };
    }
  }

  // --- App config -----------------------------------------------------------

  /** The dashboard's confirmation setting, read at most once a minute; null when it cannot be read. */
  private async _appSignConfirmation(): Promise<AppSignConfirmation | null> {
    const cached = this._appSignConfirmationCache;
    if (cached && Date.now() - cached.at < CONFIRMATION_DATA_TTL_MS) return cached.value;
    const config = (await this.getAppConfig()) as { application?: { signConfirmation?: AppSignConfirmation } } | null;
    const value = config?.application?.signConfirmation ?? null;
    this._appSignConfirmationCache = { at: Date.now(), value };
    return value;
  }

  /** USD prices for the confirmation window, read at most once a minute; empty when they cannot be read. */
  private async _usdPrices(): Promise<UsdPrice[]> {
    const cached = this._usdPricesCache;
    if (cached && Date.now() - cached.at < CONFIRMATION_DATA_TTL_MS) return cached.value;
    let value: UsdPrice[] = [];
    try {
      const { data } = await this._api.GET('/prices/usd');
      value = data?.content.prices ?? [];
    } catch {
      // No prices: every signature in the window asks.
    }
    this._usdPricesCache = { at: Date.now(), value };
    return value;
  }

  async getAppConfig(): Promise<unknown> {
    try {
      const { data, error } = await this._api.GET('/applications/config');
      if (!data || error) return null;
      this._followAppNetwork(data.content);
      return data.content;
    } catch (err) {
      // `_logHttp` only sees requests that got a response; a blocked or failed one lands here.
      this._log.error('[PollarClient] /applications/config request threw', err);
      return null;
    }
  }

  // --- Requirement steps ------------------------------------------------------

  getAppRequirements(): Promise<AppRequirements> {
    return getAppRequirements(this._api);
  }

  getRequirementForm(formId: string): Promise<RequirementForm> {
    return getRequirementForm(this._api, formId);
  }

  submitRequirementForm(formId: string, answers: RequirementFormAnswers): Promise<RequirementFormSubmitted> {
    return submitRequirementForm(this._api, formId, answers);
  }

  getRegistryCheck(optionId: string): Promise<RegistryCheck> {
    return getRegistryCheck(this._api, optionId);
  }

  submitRegistryCheck(optionId: string, edit: RegistryCheckEdit): Promise<RegistryCheckSubmitted> {
    return submitRegistryCheck(this._api, optionId, edit);
  }

  getProviderRegistration(corridorId: string): Promise<ProviderRegistration> {
    return getProviderRegistration(this._api, corridorId);
  }

  /**
   * Sending it is the user's consent. `fields` is the list they were shown (`getProviderRegistration().fields`):
   * with it the server refuses, with `KYC_REGISTRATION_CONSENT_INVALID`, a registration that would share another list.
   */
  submitProviderRegistration(corridorId: string, fields?: readonly string[]): Promise<ProviderRegistrationSubmitted> {
    return submitProviderRegistration(this._api, corridorId, fields);
  }

  // --- KYC ------------------------------------------------------------------

  /** With `corridorId` or `cardProviderId` the read is scoped to that route's or provider's steps. */
  getKycStatus(providerId?: string, corridorId?: string, cardProviderId?: string) {
    return getKycStatus(this._api, providerId, corridorId, cardProviderId);
  }

  /** The options for `country` (ISO 3166-1 alpha-2), or every option the app offers without it. */
  getKycProviders(country?: string, corridorId?: string, cardProviderId?: string) {
    return getKycProviders(this._api, country, corridorId, cardProviderId);
  }

  startKyc(body: KycStartBody & { cardProviderId?: string }): Promise<KycStartResponse> {
    return startKyc(this._api, body);
  }

  resolveKyc(
    providerId: string,
    level?: KycLevel,
    country?: string,
    corridorId?: string,
    idempotencyKey?: string,
    cardProviderId?: string,
  ) {
    return resolveKyc(this._api, providerId, level, country, corridorId, idempotencyKey, cardProviderId);
  }

  pollKycDecision(
    providerId: string,
    opts?: { intervalMs?: number; timeoutMs?: number; corridorId?: string; cardProviderId?: string; signal?: AbortSignal },
  ): Promise<KycStatusContent> {
    return pollKycDecision(this._api, providerId, opts);
  }

  pollKycStatus(
    providerId: string,
    opts?: { intervalMs?: number; timeoutMs?: number; corridorId?: string; cardProviderId?: string; signal?: AbortSignal },
  ): Promise<KycStatus> {
    return pollKycStatus(this._api, providerId, opts);
  }

  // --- Ramps ----------------------------------------------------------------

  /** The fiat and asset pairs the app can ramp between in a direction. Nothing is quoted. */
  getRampRoutes(direction: RampDirection): Promise<RampRoutesResponse> {
    return getRampRoutes(this._api, direction);
  }

  /** Every route between the fiat and the asset, quoted leg by leg, best first. */
  quoteRamp(body: RampQuoteRequest): Promise<RampQuotesResponse> {
    return quoteRamp(this._api, body);
  }

  /**
   * Turns a quote the user accepted into an order. `payee` holds a value for each
   * of the quote's `requiredFields` (`rampQuoteFields`); a missing or wrong one is
   * refused before anything moves. The same quote always answers the same order.
   */
  createRampOrder(body: RampOrderRequest): Promise<RampOrder> {
    return createRampOrder(this._api, body);
  }

  getRampOrder(id: string): Promise<RampOrder> {
    return getRampOrder(this._api, id);
  }

  /** Asks about the order's fiat payment now, for a user who says they paid. */
  checkRampOrder(id: string): Promise<RampOrder> {
    return checkRampOrder(this._api, id);
  }

  /** Runs the user's held order again from where it stopped (their failure to resolve, e.g. an approval). */
  retryRampOrder(id: string): Promise<RampOrder> {
    return retryRampOrder(this._api, id);
  }

  /** Cancels the user's order while nothing has moved; refused once a payment, burn or swap was sent. */
  cancelRampOrder(id: string): Promise<RampOrder> {
    return cancelRampOrder(this._api, id);
  }

  /**
   * Sets up the user's wallet on a chain a dropped route passes through
   * (`set_up_wallet`, the chain in the failure's `detail`): a co-signed or self-custody wallet with
   * this device as its first credential, in the app's custody. `custody` is the
   * user's pick when the app leaves it to them. Like any new co-signed or self-custody wallet, it
   * signs once it has a recovery method (`recoveryConfigured`); then quote again.
   */
  async setUpRampWallet(chain: RampWalletSetupChain, custody?: CosignCustody): Promise<RampWalletSetup> {
    const devicePublicKey = await this.cosign.publicKeyHex();
    const wallet = await setUpRampWallet(this._api, chain, { devicePublicKey, ...(custody ? { custody } : {}) });
    await this.cosign
      .inspectQuorum()
      .catch((err: unknown) => this._log.warn('[PollarClient] could not read the quorum of the new wallet', err));
    return wallet;
  }

  /**
   * Runs the wallet step a dropped route asks for (`rampWalletStep`): creates the
   * wallet on the app's chains, sets one up on the route's chain, or moves the
   * wallets Pollar still holds to the app's custody. `custody` is the user's pick
   * when the app leaves it to them. `recoveryRequired` when the co-signed or self-custody wallet it
   * leaves needs a recovery method before it signs: the route quotes, but its
   * steps would wait on it. A `set_up_recovery` step does nothing itself: its
   * `recoveryRequired` tells the caller to open the recovery flow.
   */
  async runRampWalletStep(step: RampWalletStep, custody?: CosignCustody): Promise<{ recoveryRequired: boolean }> {
    if (step.action === 'create_wallet') await this.createWallet(custody ? { custody } : undefined);
    else if (step.action === 'set_up_wallet' && step.chain) await this.setUpRampWallet(step.chain, custody);
    else if (step.action === 'migrate_custody') await this.cosign.migrateWallets(custody);
    // Recovery is added in the recovery flow; the status below tells the caller to open it.
    else if (step.action !== 'set_up_recovery')
      throw new PollarApiError('VALIDATION_ERROR', { reason: `no wallet step ${step.action}` });
    const recovery = await this.cosign.recovery.status().catch(() => null);
    return { recoveryRequired: !!recovery?.required && !recovery.configured };
  }

  /**
   * The user's orders, newest first; `pending: 'true'` keeps the ones waiting on the
   * user, `open: 'true'` every one not final yet (what a client resumes).
   */
  listRampOrders(query: Partial<RampOrdersQuery> = {}): Promise<RampOrdersPage> {
    return listRampOrders(this._api, query);
  }

  /**
   * Reads the order at the pace the server suggests until it settles (or `until`
   * holds), slower once it has waited on the user unchanged for 10 minutes. A failed
   * read goes to `onError` and is read again; only an order that no longer exists
   * for this user ends it.
   */
  pollRampOrder(
    id: string,
    opts?: {
      signal?: AbortSignal;
      onUpdate?: (order: RampOrder) => void;
      onError?: (error: unknown) => void;
      until?: (order: RampOrder) => boolean;
    },
  ): Promise<RampOrder> {
    return pollRampOrder(this._api, id, opts);
  }

  /** Register a signer for a chain and payload encoding; returns its cleanup function. */
  registerRampSigningHandler(chain: RampChain, encoding: string, handler: RampSigningHandler): () => void {
    return this._rampSigners.register(chain, encoding, handler);
  }

  /**
   * Signs the order's SIGNATURE action through the handler registered for its
   * chain and encoding, and sends it. Call it only from the user's explicit
   * Authorize: the action is read again and must still be the one the user saw
   * (`actionId`). Every pair, `STELLAR`/`xdr` included, needs a registered handler.
   * The server runs the leg before it answers, so the call waits as long as a
   * submit does; when it still gets no answer the order is read again, and
   * returned if it moved past this action.
   */
  async signRampLeg(orderId: string, actionId: string): Promise<RampOrder> {
    const order = await getRampOrder(this._api, orderId);
    const action = order.pendingAction;
    if (action?.kind !== 'SIGNATURE' || action.actionId !== actionId || !(Date.parse(action.expiresAt) > serverNow()))
      throw new Error('The ramp action changed. Refresh before signing.');
    const handler = this._rampSigners.resolve(action.chain, action.payload.encoding);
    if (!handler) throw new Error(`Register a ramp signing handler for ${action.chain}/${action.payload.encoding}.`);
    // A ramp leg moves the user's funds through a rail wallet: whatever the
    // policy, the signature the handler asks for is confirmed by the user.
    this._rampSigning++;
    let signedPayload: string;
    try {
      signedPayload = await handler(action);
    } finally {
      this._rampSigning--;
    }
    try {
      return await submitRampLegSignature(
        this._api,
        orderId,
        action.legIndex,
        { actionId, signedPayload },
        { timeoutMs: this._submitTimeoutMs },
      );
    } catch (err) {
      if (!isRetryableTransportError(err)) throw err;
      // The call never answered, and the server may have taken the signature and run the leg. The order says:
      // one that no longer waits on this action moved on, and signing again would be a second payment.
      const after = await getRampOrder(this._api, orderId).catch(() => null);
      if (!after || after.pendingAction?.actionId === actionId) throw err;
      return after;
    }
  }

  // --- Bridge (USDC between the user's own wallets) -------------------------

  /** The directions the user can bridge USDC in now: both chains on the app, a wallet on each. Off mainnet `available` is false. */
  getBridgeConfig(): Promise<BridgeConfig> {
    return getBridgeConfig(this._api);
  }

  /** What a bridge of `amount` USDC delivers, Pollar's fee to the app and how the source wallet signs. Nothing moves. */
  quoteBridge(params: BridgeQuoteParams): Promise<BridgeQuote> {
    return quoteBridge(this._api, params);
  }

  /**
   * Starts moving `amount` USDC from the user's wallet on `fromChain` to theirs on
   * `toChain`, by Circle CCTP. A custodial wallet burns at once. An external
   * wallet's transfer waits on a SIGNATURE action: sign it with
   * {@link signBridgeStep} from the user's explicit Authorize. A co-signed
   * wallet's waits on COSIGN_APPROVAL, the request its device approves. The mint
   * on `toChain` follows once the source chain is final (`etaSeconds`); follow it with
   * {@link pollBridgeTransfer}.
   *
   * `idempotencyKey` names one transfer the user means to make: a retry with it
   * returns the transfer it already started and moves nothing.
   */
  bridge(params: BridgeQuoteParams & { idempotencyKey?: string }): Promise<BridgeTransfer> {
    return createBridgeTransfer(this._api, params, { timeoutMs: this._submitTimeoutMs });
  }

  getBridgeTransfer(transferId: string): Promise<BridgeTransfer> {
    return getBridgeTransfer(this._api, transferId);
  }

  /** The user's latest bridges, newest first. */
  listBridgeTransfers(): Promise<BridgeTransfer[]> {
    return listBridgeTransfers(this._api);
  }

  /** Reads the transfer until it settles or waits on the user, unless `until` says otherwise. */
  pollBridgeTransfer(
    transferId: string,
    opts?: {
      signal?: AbortSignal;
      onUpdate?: (transfer: BridgeTransfer) => void;
      onError?: (error: unknown) => void;
      until?: (transfer: BridgeTransfer) => boolean;
    },
  ): Promise<BridgeTransfer> {
    return pollBridgeTransfer(this._api, transferId, opts);
  }

  /**
   * Signs the transfer's SIGNATURE action with the handler registered for its
   * chain and encoding ({@link registerRampSigningHandler}: a bridge step signs
   * like a ramp leg) and sends it. Call it only from the user's explicit
   * Authorize: the action is read again and must still be the one the user saw.
   * The call waits as long as a submit does; when it still gets no answer the
   * transfer is read again, and returned if it moved past this action.
   */
  async signBridgeStep(transferId: string, actionId: string): Promise<BridgeTransfer> {
    const transfer = await getBridgeTransfer(this._api, transferId);
    const action = transfer.pendingAction;
    if (action?.kind !== 'SIGNATURE' || action.actionId !== actionId || !(Date.parse(action.expiresAt) > serverNow()))
      throw new Error('The bridge step changed. Refresh before signing.');
    // Only a wallet the user connected asks for a signature, and those live on the chains a ramp signs on.
    const { chain } = action;
    assertRampChain(chain);
    const handler = this._rampSigners.resolve(chain, action.payload.encoding);
    if (!handler) throw new Error(`Register a ramp signing handler for ${chain}/${action.payload.encoding}.`);
    // A bridge moves the user's funds between chains: the signature is confirmed by the user whatever the policy.
    this._rampSigning++;
    let signedPayload: string;
    try {
      signedPayload = await handler({ ...action, chain, legIndex: 0 });
    } finally {
      this._rampSigning--;
    }
    try {
      return await submitBridgeSignature(
        this._api,
        transferId,
        { actionId, signedPayload },
        { timeoutMs: this._submitTimeoutMs },
      );
    } catch (err) {
      if (!isRetryableTransportError(err)) throw err;
      // As in `signRampLeg`: a transfer that no longer waits on this action took the signature.
      const after = await getBridgeTransfer(this._api, transferId).catch(() => null);
      if (!after || after.pendingAction?.actionId === actionId) throw err;
      return after;
    }
  }

  // --- Distribution ---------------------------------------------------------

  listDistributionRules(): Promise<DistributionRule[]> {
    return listDistributionRules(this._api);
  }

  claimDistributionRule(body: DistributionClaimBody): Promise<DistributionClaimContent> {
    return claimDistributionRule(this._api, body);
  }

  // --- Swap (DEX/AMM) -------------------------------------------------------

  /**
   * The swap venues this app exposes to end-users (operator's dashboard
   * selection, intersected with server capability). An empty array means swap is
   * disabled for this app - hide any swap UI. `'auto'` is not returned here; add
   * it client-side when the list is non-empty.
   */
  async getSwapConfig(): Promise<SwapVenue[]> {
    const content = await getSwapConfig(this._api);
    return content.venues;
  }

  /**
   * The curated "buy" tokens this app opted into (admin catalog), for the key's
   * network. The SDK merges these into the swap buy list on top of the wallet's
   * balances and the app's enabled assets.
   */
  async getSwapTokens(): Promise<SwapToken[]> {
    const content = await getSwapTokens(this._api);
    return content.tokens;
  }

  /**
   * Quote an asset-to-asset swap across the requested venue(s). Read-only: no
   * funds move. Returns quotes ranked by output (best first) - pick `[0]` for the
   * best price, or let the user choose a route. An empty array means no route
   * exists for the pair on this network. `provider` defaults to `'auto'` (the best
   * of every available venue); `slippageBps` defaults to 50 (0.5%) and sets the
   * on-chain minimum each quote's `build` will accept.
   */
  async getSwapQuote(params: SwapQuoteParams): Promise<SwapQuote[]> {
    const wallet = this.getWallet();
    if (!wallet) throw new Error('No wallet connected');
    const body: SwapQuoteBody = {
      address: wallet.address,
      sellAsset: params.sellAsset,
      buyAsset: params.buyAsset,
      amount: params.amount,
      ...(params.provider !== undefined && { provider: params.provider }),
      ...(params.slippageBps !== undefined && { slippageBps: params.slippageBps }),
    };
    const content = await quoteSwap(this._api, body);
    return content.quotes;
  }

  /**
   * Execute a swap from a quote returned by {@link getSwapQuote}. When the asset
   * being received is a credit asset on a classic (G-address) wallet, its
   * trustline is established first (unless `opts.autoTrustline` is false); native
   * XLM and smart (C-address) wallets need none. A trustline left waiting for the
   * user's vote (`cosignManual`) ends the call as `cosign_pending` with that
   * request: swap again once it is approved. The quote's `build` payload then
   * runs through the normal tx pipeline, so it re-simulates server-side and the
   * on-chain `minReceived` enforces slippage. Drives the same transaction state
   * machine as {@link runTx} - subscribe via {@link onTransactionStateChange}.
   */
  async swap(quote: SwapQuote, opts?: { autoTrustline?: boolean }): Promise<SubmitOutcome> {
    const wallet = this.getWallet();
    if (!wallet) return { status: 'error', details: 'No wallet connected' };

    // Limit: smart (passkey C-address) wallets cannot swap. The server's
    // smart-account build supports only `payment`, so this fails fast with a
    // clear message instead of the "smart-account build supports only payment"
    // error `runTx` would answer.
    if (wallet.custody === 'smart') {
      return { status: 'error', details: 'Swaps are not yet supported for smart (passkey) wallets' };
    }

    // Smart (C-address) wallets already returned above; here custody is G-address
    // or external, so a credit buy-asset may need a classic trustline first.
    const buy = quote.buyAsset;
    const needsTrustline = (opts?.autoTrustline ?? true) && buy.type !== 'native';
    if (needsTrustline && (buy.type === 'credit_alphanum4' || buy.type === 'credit_alphanum12')) {
      let assetsState = this.getEnabledAssetsState();
      if (assetsState.step !== 'loaded') {
        await this.refreshAssets();
        assetsState = this.getEnabledAssetsState();
      }
      const record =
        assetsState.step === 'loaded'
          ? assetsState.data.assets.find((a) => a.code === buy.code && a.issuer === buy.issuer)
          : undefined;
      if (!record?.trustlineEstablished) {
        // The server decides the sponsorship from the app config: no flag.
        const tl = await this.setTrustline({ code: buy.code, issuer: buy.issuer });
        if (tl.status === 'error') {
          return {
            status: 'error',
            ...(tl.code && { code: tl.code }),
            details: `Trustline for ${buy.code} failed: ${tl.details ?? 'unknown error'}`,
          };
        }
        // The trustline waits for the user's vote: a swap built now would reach the network before it exists.
        if (tl.status === 'cosign_pending') return tl;
        await this.refreshAssets();
      }
    }

    // Soroswap returns a prebuilt XDR (submit as-is); Aquarius/SDEX return an
    // operation + params that runTx re-builds server-side (fresh sequence).
    const build = quote.build;
    if ('unsignedXdr' in build) return this.signAndSubmitTx(build.unsignedXdr);
    return this.runTx(build.operation, build.params);
  }

  /**
   * The Solana swap venues this app exposes (`jupiter`, `titan`), mainnet only.
   * An empty array means no swap on Solana for this app.
   */
  async getSolanaSwapConfig(): Promise<SolanaSwapVenue[]> {
    const content = await getSolanaSwapConfig(this._api);
    return content.venues;
  }

  /**
   * The Solana venues and the chains a Solana swap can deliver to besides
   * Solana itself (`POLYGON`, when a venue that crosses chains is enabled), in
   * one read. `destinationChains` is empty when every swap stays on Solana.
   */
  async getSolanaSwapOptions(): Promise<SolanaSwapOptions> {
    const content = await getSolanaSwapConfig(this._api);
    return {
      venues: content.venues ?? [],
      destinationChains: (content.destinationChains ?? []).filter((chain) => chain !== 'SOLANA'),
    };
  }

  /**
   * Quote a swap from the session user's Solana wallet, best output first.
   * Read-only. Amounts are integer base units of each mint; an empty array
   * means no route. With `destinationChain: 'POLYGON'` the route delivers to
   * the user's own Polygon wallet and `outputMint` is the ERC-20 address. A
   * quote may carry `feeBreakdown` and `expiresAt`, after which it is quoted
   * again. The quotes carry no transaction: {@link swapSolana} has the picked
   * one built when it runs.
   */
  async getSolanaSwapQuote(params: SolanaSwapQuoteParams): Promise<SolanaSwapQuote[]> {
    const content = await quoteSolanaSwap(this._api, {
      chain: 'SOLANA',
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      amount: params.amount,
      ...(params.provider !== undefined && { provider: params.provider }),
      ...(params.slippageBps !== undefined && { slippageBps: params.slippageBps }),
      ...(params.destinationChain !== undefined && { destinationChain: params.destinationChain }),
    });
    return content.quotes;
  }

  /**
   * Where a swap built under `idempotencyKey` stands. A cross-chain swap keeps
   * `status: 'BUILT'` after its Solana transaction lands and turns `CONFIRMED`
   * once the destination wallet is paid (`settlement.destinationTxHash`), or
   * `FAILED` if it failed or was refunded; a settlement `HELD` is being checked
   * by support. Throws `PollarApiError` (`SDK_SWAP_NOT_FOUND` for an unknown key).
   */
  getSwapStatus(idempotencyKey: string): Promise<SwapStatus> {
    return getSwapStatus(this._api, idempotencyKey);
  }

  /**
   * Run a Solana swap from a quote returned by {@link getSolanaSwapQuote}. The
   * backend asks the quote's venue for the route again and builds it for the
   * user's wallet, refusing one whose simulation pays the user less than its
   * minimum, so the amounts can move a little from the quote. A co-signed wallet
   * approves it on the device; an external wallet signs it in the connected
   * wallet and the backend broadcasts it. Custodial wallets cannot swap on
   * Solana. Drives the same transaction state machine as {@link sendPayment}.
   *
   * A quote past its `expiresAt` is refused with `SDK_SWAP_QUOTE_EXPIRED`
   * before anything is built: quote again. A quote with a `destinationChain`
   * settles after the Solana transaction lands; pass `idempotencyKey` and
   * follow it with {@link getSwapStatus}.
   */
  async swapSolana(quote: SolanaSwapQuote, opts?: { slippageBps?: number; idempotencyKey?: string }): Promise<SubmitOutcome> {
    this._beginTx();
    const wallet = this.getWallets().find((w) => w.chain === 'SOLANA');
    if (!wallet) {
      this._setTransactionState({ step: 'error', phase: 'building', details: 'No Solana wallet' });
      return { status: 'error', details: 'No Solana wallet' };
    }
    if (quote.expiresAt && Date.parse(quote.expiresAt) <= Date.now()) {
      const code = 'SDK_SWAP_QUOTE_EXPIRED';
      const details = 'The quote expired; quote again.';
      this._setTransactionState({ step: 'error', phase: 'building', code, details });
      return { status: 'error', code, details };
    }
    const destinationChain =
      quote.destinationChain !== undefined && quote.destinationChain !== 'SOLANA' ? quote.destinationChain : undefined;
    // Before the prompt: a wallet that cannot sign the swap is never asked to confirm one. A custodial wallet
    // reads like a co-signed one here, so the backend is the one that refuses it.
    const external = wallet.custody === 'external';
    const adapter = this._walletAdapter;
    if (external) {
      const noSigner = this._externalSignerMissing('SOLANA');
      if (noSigner) {
        this._setTransactionState({ step: 'error', phase: 'building', details: noSigner.details });
        return noSigner;
      }
      if (!adapter?.signSolanaTransaction) {
        const details = `Wallet "${adapter?.type}" cannot sign a Solana transaction.`;
        this._setTransactionState({ step: 'error', phase: 'building', details });
        return { status: 'error', details };
      }
    }
    const answer = await this._confirm({
      kind: 'build_sign_submit',
      network: 'SOLANA',
      operation: 'swap',
      details: {
        provider: quote.provider,
        inputMint: quote.inputMint,
        outputMint: quote.outputMint,
        inAmount: quote.inAmount,
        outAmount: quote.outAmount,
        minOut: quote.minOut,
        ...(destinationChain && { destinationChain }),
        ...tokenLabel('input', this._tokenOf(quote.inputMint)),
        ...tokenLabel('output', this._tokenOf(quote.outputMint)),
      },
    });
    if (!answer.ok) return this._declined('building', undefined, answer);

    // One key ties the build to its submit (external) or to the co-sign request.
    const idempotencyKey = opts?.idempotencyKey ?? randomUUID();
    this._setTransactionState({ step: 'building' });
    let unsignedTransaction: string;
    try {
      const { data, error } = await buildSolanaSwap(this._api, {
        chain: 'SOLANA',
        provider: quote.provider,
        inputMint: quote.inputMint,
        outputMint: quote.outputMint,
        amount: quote.inAmount,
        ...(opts?.slippageBps !== undefined && { slippageBps: opts.slippageBps }),
        ...(destinationChain && { destinationChain }),
        idempotencyKey,
      });
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosign(pendingRequest, {
          intent: 'sign_and_send',
          phase: 'building-signing-submitting',
          expect: sameSwap({ inputMint: quote.inputMint, outputMint: quote.outputMint, inAmount: quote.inAmount }),
        });
      }
      const content = !error && data?.success && data.content && 'unsignedTransaction' in data.content ? data.content : null;
      if (!content) {
        const { details, code, message } = this._resolveTxApiError(error, data);
        this._setTransactionState({
          step: 'error',
          phase: 'building',
          ...(details && { details }),
          ...(code && { code }),
          ...(message && { message }),
        });
        return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
      }
      unsignedTransaction = content.unsignedTransaction;
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'building', ...(details && { details }) });
      return { status: 'error', ...(details && { details }) };
    }

    if (!adapter?.signSolanaTransaction) {
      const details = 'This Solana wallet signs on the device; the build did not open a co-sign request.';
      this._setTransactionState({ step: 'error', phase: 'building', details });
      return { status: 'error', details };
    }
    return this._signAndSubmitSolana(adapter.signSolanaTransaction.bind(adapter), unsignedTransaction, idempotencyKey);
  }

  // --- Solana program calls ---------------------------------------------------

  /** {@link SolanaApi.callProgram}. */
  private async _callSolanaProgram(
    params: SolanaProgramCallParams,
    opts?: { idempotencyKey?: string },
  ): Promise<SubmitOutcome> {
    this._beginTx();
    const wallet = this.getWallets().find((w) => w.chain === 'SOLANA');
    if (!wallet) {
      this._setTransactionState({ step: 'error', phase: 'building', details: 'No Solana wallet' });
      return { status: 'error', details: 'No Solana wallet' };
    }
    let body: { instructions: ReturnType<typeof wireInstruction>[]; lookupTables: string[]; computeUnits?: number };
    try {
      body = {
        instructions: params.instructions.map(wireInstruction),
        lookupTables: params.lookupTables ?? [],
        ...(params.computeUnits !== undefined && { computeUnits: params.computeUnits }),
      };
    } catch (err) {
      const details = err instanceof Error ? err.message : 'The instructions cannot be read';
      this._setTransactionState({ step: 'error', phase: 'building', details });
      return { status: 'error', details };
    }

    // Before the prompt, as in `swapSolana`: a wallet that cannot sign is never asked to confirm.
    const adapter = this._walletAdapter;
    if (wallet.custody === 'external') {
      const noSigner = this._externalSignerMissing('SOLANA');
      if (noSigner) {
        this._setTransactionState({ step: 'error', phase: 'building', details: noSigner.details });
        return noSigner;
      }
      if (!adapter?.signSolanaTransaction) {
        const details = `Wallet "${adapter?.type}" cannot sign a Solana transaction.`;
        this._setTransactionState({ step: 'error', phase: 'building', details });
        return { status: 'error', details };
      }
    }

    // Under a confirmation window, a call that takes nothing from the wallet passes as $0: the simulation says what it takes.
    const policy = this._rampSigning > 0 ? 'prompt' : effectivePolicy(this._confirmation, await this._appSignConfirmation());
    const simulated =
      policy !== 'prompt' && policy !== 'auto' ? await simulateSolanaProgramCall(this._api, body).catch(() => null) : null;
    const answer = await this._confirm({
      kind: 'build_sign_submit',
      network: 'SOLANA',
      operation: 'program_call',
      details: {
        programs: [...new Set(body.instructions.map((ix) => ix.programId))],
        instructions: body.instructions.length,
        ...(simulated && { walletChanges: simulated.walletChanges, sponsored: simulated.sponsored }),
      },
    });
    if (!answer.ok) return this._declined('building', undefined, answer);

    // One key ties the call to its submit (external) or to the co-sign request, and makes a retry safe.
    const idempotencyKey = opts?.idempotencyKey ?? randomUUID();
    this._setTransactionState({ step: 'building' });
    let unsignedTransaction: string;
    try {
      const { data, error } = await callSolanaProgram(this._api, { ...body, idempotencyKey, waitForConfirmation: false });
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosign(pendingRequest, {
          intent: 'sign_and_send',
          phase: 'building-signing-submitting',
          expect: operationIs('program_call'),
        });
      }
      const content = !error && data?.success && data.content && 'kind' in data.content ? data.content : null;
      if (!content) {
        const { details, code, message } = this._resolveTxApiError(error, data);
        this._setTransactionState({
          step: 'error',
          phase: 'building',
          ...(details && { details }),
          ...(code && { code }),
          ...(message && { message }),
        });
        return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
      }
      if (content.kind === 'submitted') {
        const { hash, status, sponsored } = content;
        if (status === 'SUCCESS') {
          this._setTransactionState({ step: 'success', hash, sponsored });
          return { status: 'success', hash };
        }
        if (status === 'PENDING') {
          this._setTransactionState({ step: 'submitted', hash, sponsored });
          return this._awaitTxConfirmation(hash, 'submitting', undefined, {});
        }
        this._setTransactionState({ step: 'error', phase: 'submitting' });
        return { status: 'error', hash };
      }
      unsignedTransaction = content.unsignedTransaction;
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'building', ...(details && { details }) });
      return { status: 'error', ...(details && { details }) };
    }

    if (!adapter?.signSolanaTransaction) {
      const details = 'This Solana wallet signs on the device; the call did not open a co-sign request.';
      this._setTransactionState({ step: 'error', phase: 'building', details });
      return { status: 'error', details };
    }
    return this._signAndSubmitSolana(adapter.signSolanaTransaction.bind(adapter), unsignedTransaction, idempotencyKey);
  }

  /** {@link SolanaApi.simulateProgramCall}. */
  private async _simulateSolanaProgramCall(params: SolanaProgramCallParams): Promise<SolanaProgramSimulation> {
    return simulateSolanaProgramCall(this._api, {
      instructions: params.instructions.map(wireInstruction),
      lookupTables: params.lookupTables ?? [],
      ...(params.computeUnits !== undefined && { computeUnits: params.computeUnits }),
    });
  }

  // --- Earn (yield vaults / lending) ------------------------------------------

  /**
   * The yield providers this app exposes to end-users (enabled + server-capable).
   * An empty array means Earn is disabled for this app - hide any Earn UI.
   */
  async getEarnProviders(): Promise<EarnProviderId[]> {
    const content = await getEarnProviders(this._api);
    return content.providers;
  }

  /**
   * The vaults (DeFindex) or pools (Blend) a provider exposes on this app's
   * network, each with its live APY. Read-only.
   */
  async getEarnOpportunities(provider: EarnProviderId): Promise<EarnOpportunity[]> {
    const content = await getEarnOpportunities(this._api, provider);
    return content.opportunities;
  }

  /**
   * The connected wallet's position (balance + APY) in a specific vault/pool.
   * Read-only - poll it to show the position updating live. `withdrawUnit` tells
   * you whether {@link earnWithdraw} expects an asset amount (Blend) or a share
   * count (DeFindex); `withdrawable` is the max in that unit.
   */
  async getEarnPosition(params: EarnPositionParams): Promise<EarnPosition> {
    const wallet = this.getWallet();
    if (!wallet) throw new Error('No wallet connected');
    return getEarnPosition(this._api, {
      provider: params.provider,
      opportunity: params.opportunity,
      address: wallet.address,
    });
  }

  /**
   * Deposit into a vault/pool. The provider builds the unsigned XDR server-side
   * (contract-direct for Blend, via the DeFindex API for DeFindex) and this signs
   * + submits it, driving the same transaction state machine as {@link runTx}.
   *
   * The `amount` is the underlying asset amount. The deposit asset's trustline
   * must already exist on classic (G-address) wallets: the opportunity does
   * not expose the asset's classic issuer, so the SDK cannot add it.
   */
  async earnDeposit(params: EarnTxParams): Promise<SubmitOutcome> {
    return this._earnBuildAndSubmit('deposit', params);
  }

  /**
   * Withdraw from a vault/pool. The `amount` is in the position's `withdrawUnit`
   * (asset amount for Blend, share count for DeFindex) - read it from
   * {@link getEarnPosition}. Signs + submits the provider-built XDR.
   */
  async earnWithdraw(params: EarnTxParams): Promise<SubmitOutcome> {
    return this._earnBuildAndSubmit('withdraw', params);
  }

  private async _earnBuildAndSubmit(action: 'deposit' | 'withdraw', params: EarnTxParams): Promise<SubmitOutcome> {
    const wallet = this.getWallet();
    if (!wallet) return { status: 'error', details: 'No wallet connected' };

    // Both providers return a prebuilt XDR, which smart (passkey C-address)
    // wallets cannot sign: they sign a passkey digest the server prepares.
    if (wallet.custody === 'smart') {
      return { status: 'error', details: 'Earn is not yet supported for smart (passkey) wallets' };
    }

    const { build } = await buildEarnTx(this._api, {
      action,
      provider: params.provider,
      opportunity: params.opportunity,
      amount: params.amount,
      address: wallet.address,
    });
    // Both current providers return a prebuilt XDR (submit as-is); the
    // invoke_contract shape is reserved for a future provider and runs through
    // runTx (re-simulated server-side), mirroring swap.
    if ('unsignedXdr' in build) return this.signAndSubmitTx(build.unsignedXdr);
    return this.runTx(build.operation, build.params);
  }

  // --- Earn on Solana -----------------------------------------------------------

  /** The Earn providers this app exposes on Solana. An empty array means no Earn on Solana. */
  async getSolanaEarnProviders(): Promise<SolanaEarnProviderId[]> {
    return (await getChainEarnProviders(this._api, 'SOLANA')).providers ?? [];
  }

  /**
   * The Solana opportunities this app opted into. `apy` is the expected APY
   * after fees, as a percentage; `actions` lists what each one takes right now
   * (a paused one may take only `withdraw`, or nothing). A provider that is
   * busy (503) is asked again a couple of times before this throws.
   */
  async getSolanaEarnOpportunities(): Promise<SolanaEarnOpportunity[]> {
    return (await getChainEarnOpportunities(this._api, 'SOLANA')).opportunities ?? [];
  }

  /**
   * The session user's position in a Solana opportunity, read from their own
   * Solana wallet: `balance`, `principal`, `profit` after fees and `apy`.
   * `withdrawable` is in the asset, the unit {@link earnSolanaWithdraw} takes.
   */
  getSolanaEarnPosition(opportunity: string): Promise<SolanaEarnPosition> {
    return getChainEarnPosition(this._api, 'SOLANA', opportunity);
  }

  /**
   * Deposit into a Solana opportunity from the session user's Solana wallet,
   * which pays its own network fee. An external wallet signs the transaction
   * the backend built and it is submitted under the same `idempotencyKey`; a
   * co-signed wallet approves it on the device and the platform broadcasts it.
   * Custodial and contract wallets are refused with
   * `SDK_EARN_WALLET_UNSUPPORTED`; an opportunity that does not take deposits
   * right now with `SDK_EARN_ACTION_UNAVAILABLE`, and an amount it does not
   * take with `SDK_EARN_AMOUNT_INVALID`.
   */
  earnSolanaDeposit(params: SolanaEarnTxParams): Promise<SubmitOutcome> {
    return this._earnSolana('deposit', params);
  }

  /** Withdraw from a Solana opportunity; `amount` is in the asset, at most the position's `withdrawable`. */
  earnSolanaWithdraw(params: SolanaEarnTxParams): Promise<SubmitOutcome> {
    return this._earnSolana('withdraw', params);
  }

  private async _earnSolana(action: 'deposit' | 'withdraw', params: SolanaEarnTxParams): Promise<SubmitOutcome> {
    this._beginTx();
    const wallet = this.getWallets().find((w) => w.chain === 'SOLANA');
    if (!wallet) {
      this._setTransactionState({ step: 'error', phase: 'building', details: 'No Solana wallet' });
      return { status: 'error', details: 'No Solana wallet' };
    }
    // Before the prompt, as in `swapSolana`: a wallet that cannot sign is never asked to confirm.
    const adapter = this._walletAdapter;
    if (wallet.custody === 'external') {
      const noSigner = this._externalSignerMissing('SOLANA');
      if (noSigner) {
        this._setTransactionState({ step: 'error', phase: 'building', details: noSigner.details });
        return noSigner;
      }
      if (!adapter?.signSolanaTransaction) {
        const details = `Wallet "${adapter?.type}" cannot sign a Solana transaction.`;
        this._setTransactionState({ step: 'error', phase: 'building', details });
        return { status: 'error', details };
      }
    }

    const answer = await this._confirm({
      kind: 'build_sign_submit',
      network: 'SOLANA',
      operation: action === 'deposit' ? 'earn_deposit' : 'earn_withdraw',
      details: { action, opportunity: params.opportunity, amount: params.amount },
    });
    if (!answer.ok) return this._declined('building', undefined, answer);

    const idempotencyKey = params.idempotencyKey ?? randomUUID();
    this._setTransactionState({ step: 'building' });
    let unsignedTransaction: string;
    try {
      const body = { chain: 'SOLANA' as const, action, opportunity: params.opportunity, amount: params.amount, idempotencyKey };
      let built = await buildChainEarn(this._api, body);
      // 503: the provider is busy, and the same build under the same key can succeed in a moment.
      for (let attempt = 1; built.response.status === 503 && attempt < EARN_BUSY_ATTEMPTS; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, EARN_BUSY_BACKOFF_MS * attempt));
        built = await buildChainEarn(this._api, body);
      }
      const { data, error } = built;
      const pendingRequest = this._cosignPendingOf(data);
      if (pendingRequest) {
        return this._settleCosign(pendingRequest, {
          intent: 'sign_and_send',
          phase: 'building-signing-submitting',
          expect: operationIs(action === 'deposit' ? 'earn_deposit' : 'earn_withdraw'),
        });
      }
      const content = !error && data?.success && data.content && 'unsignedTransaction' in data.content ? data.content : null;
      if (!content) {
        const { details, code, message } = this._resolveTxApiError(error, data);
        this._setTransactionState({
          step: 'error',
          phase: 'building',
          ...(details && { details }),
          ...(code && { code }),
          ...(message && { message }),
        });
        return { status: 'error', ...(details && { details }), ...(code && { code }), ...(message && { message }) };
      }
      unsignedTransaction = content.unsignedTransaction;
    } catch (err) {
      const details = err instanceof Error ? err.message : undefined;
      this._setTransactionState({ step: 'error', phase: 'building', ...(details && { details }) });
      return { status: 'error', ...(details && { details }) };
    }

    if (!adapter?.signSolanaTransaction) {
      const details = 'This Solana wallet signs on the device; the build did not open a co-sign request.';
      this._setTransactionState({ step: 'error', phase: 'building', details });
      return { status: 'error', details };
    }
    return this._signAndSubmitSolana(adapter.signSolanaTransaction.bind(adapter), unsignedTransaction, idempotencyKey);
  }

  // --- Cards -------------------------------------------------------------------

  /**
   * The card providers this app enabled on its network. An empty array means
   * Cards is off for this app - hide any card UI. `cardProviderId` can be left
   * out of every other cards call while there is exactly one.
   */
  async getCardProviders(): Promise<CardProvider[]> {
    return (await getCardProviders(this._api)).providers;
  }

  /**
   * The platform's steps before the provider's own onboarding (KYC, forms, registry
   * checks, registration) and where the user stands. Complete a KYC step with
   * {@link resolveKyc} passing `cardProviderId`, a form with {@link submitRequirementForm},
   * a registry check with {@link submitRegistryCheck}, a registration with
   * {@link submitCardProviderRegistration}.
   */
  async getCardRequirements(params: CardProviderParams = {}): Promise<CardRequirements> {
    return getCardRequirements(this._api, params.cardProviderId);
  }

  /** The provider registration step: whether the user is registered, can be now, and what is shared. */
  getCardProviderRegistration(cardProviderId: string): Promise<CardProviderRegistration> {
    return getCardProviderRegistration(this._api, cardProviderId);
  }

  /** The user's consent: signs them up with the card provider from the verified identity and form answers. */
  submitCardProviderRegistration(cardProviderId: string): Promise<CardProviderRegistrationSubmitted> {
    return submitCardProviderRegistration(this._api, cardProviderId);
  }

  /** The user's registration with the provider, or null before {@link createCardHolder}. */
  async getCardHolder(params: CardProviderParams = {}): Promise<CardHolder | null> {
    return (await getCardHolder(this._api, params.cardProviderId)).holder;
  }

  /**
   * Register the user with the card provider. Name and email default to the
   * profile the session carries; pass them when the app collects its own.
   */
  async createCardHolder(
    params: CardProviderParams & { firstName?: string; lastName?: string; email?: string } = {},
  ): Promise<CardHolder> {
    return (await createCardHolder(this._api, params)).holder;
  }

  /**
   * Send the user's identity data to the provider. `termsAccepted` must be true:
   * the provider's terms (see `CardProvider.termsUrl`) are shown by the app.
   * The returned holder carries the `verificationLink` the user opens to finish.
   */
  async submitCardKyc(params: CardProviderParams & { termsAccepted: boolean; kyc: CardKycInput }): Promise<CardHolder> {
    return (await submitCardKyc(this._api, params)).holder;
  }

  /** Occupation codes the KYC form accepts. */
  async getCardOccupations(params: CardProviderParams = {}): Promise<CardOccupation[]> {
    return (await getCardOccupations(this._api, params.cardProviderId)).occupations;
  }

  /** The user's cards. Never includes card numbers; see {@link revealCardSecrets}. */
  async getCards(params: CardProviderParams = {}): Promise<CardInfo[]> {
    return (await getCards(this._api, params.cardProviderId)).cards;
  }

  /**
   * Issue a virtual card. Needs an approved KYC.
   *
   * `idempotencyKey` names one card the user means to have. Send the same key
   * when retrying it (a double click, a response that never arrived) and the
   * server returns the card that key issued instead of issuing another; a new
   * card needs a new key. While that key's first request has no card yet the
   * retry throws {@link CARD_ISSUE_IN_PROGRESS_CODE}: read {@link getCards}
   * before issuing under another key. Without a key every call issues a card.
   */
  async issueCard(
    params: CardProviderParams & {
      nickname?: string;
      limit?: { amount: number; frequency: string };
      idempotencyKey?: string;
    } = {},
  ): Promise<CardInfo> {
    return (await issueCard(this._api, params)).card;
  }

  /** Credit limit, spending power and balance due, read live from the provider. */
  async getCardBalance(params: CardProviderParams = {}): Promise<CardBalance | null> {
    return (await getCardBalance(this._api, params.cardProviderId)).balance;
  }

  /** Deposits, purchases and fees, newest first. */
  async getCardTransactions(
    params: CardProviderParams & { cardId?: string; limit?: number; offset?: number } = {},
  ): Promise<CardTransactionsPage> {
    return getCardTransactions(this._api, params);
  }

  /** Where the card's collateral is deposited, one address per network the provider accepts. */
  async getCardDepositAddresses(params: CardProviderParams = {}): Promise<CardDepositAddress[]> {
    return (await getCardDepositAddresses(this._api, params.cardProviderId)).depositAddresses;
  }

  /**
   * Move USDC from the user's wallet on `chain` (Stellar by default) to the
   * card's collateral. Like every call that moves funds, it passes the
   * signature confirmation first, whoever holds the key: asked once, before
   * any funding exists. Then a custodial wallet pays at once; an external
   * wallet, Stellar or Solana, signs the payment here; a co-signed wallet
   * approves the request on this device. `cancelled` means the user declined:
   * at the confirmation, where there is no funding yet, in their own wallet,
   * or by rejecting the co-sign request. Any other failure to sign or send
   * throws: a {@link PollarApiError} with the failure's code when it has one.
   * The returned funding then advances on its own; follow it with
   * {@link getCardFunding}.
   *
   * `idempotencyKey` names one funding the user means to make. Send the same key
   * when retrying it (a double click, a response that never arrived) and the
   * server returns the funding it already started instead of paying again;
   * a new funding needs a new key.
   *
   * With `chain`, Pollar finds the route to the provider from that chain
   * ({@link getCardFundingRoutes}): a transfer on a chain it credits, or CCTP
   * across to one. An external wallet signs that burn through `signBridgeStep`,
   * by default {@link signBridgeStep} with the handlers the app registered.
   */
  async fundCard(
    params: CardProviderParams & {
      amount: string;
      chain?: CardFundingChain;
      idempotencyKey?: string;
      signBridgeStep?: (transferId: string, actionId: string) => Promise<BridgeTransfer>;
    },
  ): Promise<CardFundingOutcome> {
    const { signBridgeStep, ...body } = params;
    this._beginTx();
    const answer = await this._confirm({
      kind: 'build_sign_submit',
      network: params.chain ?? 'STELLAR',
      operation: 'fund_card',
      details: { amount: params.amount, asset: 'USDC' },
    });
    if (!answer.ok) {
      if (answer.code === 'SDK_CONFIRMATION_DECLINED') return { status: 'cancelled' };
      throw new PollarApiError(answer.code, { details: answer.details });
    }
    const started = await createCardFunding(this._api, body);
    const pending = started.pendingSignature;
    if (!pending) return { status: 'ok', funding: started.funding };

    if (pending.kind === 'bridge') {
      return this._settleCardTransfer(
        started.funding,
        pending.transferId,
        signBridgeStep ?? ((transferId, actionId) => this.signBridgeStep(transferId, actionId)),
      );
    }

    if (pending.kind === 'cosign') {
      const { request } = pending;
      // As `_cosignPendingOf` does for every other 202: marked before it reaches
      // the store, so the prompt never opens on a vote this call is about to cast.
      if (!this._cosignManual) this._autoHandling.add(request.id);
      this._noteCosignRequest(request);
      const settled = await this._settleCosign(request, {
        intent: 'sign_and_send',
        phase: 'signing-submitting',
        expect: sameFundingAmount(params.amount),
      });
      if (settled.status === 'cosign_pending') {
        return { status: 'cosign_pending', funding: started.funding, request: settled.request };
      }
      if (settled.status === 'error') {
        if (settled.code === 'SDK_COSIGN_REJECTED') return { status: 'cancelled', funding: started.funding };
        throw this._fundingError(settled);
      }
      // The payment is out; the server moves the funding from here.
      return { status: 'ok', funding: (await getCardFunding(this._api, started.funding.id)).funding };
    }

    if (pending.kind === 'solana') {
      // The transfer the backend built for the funding, signed in the connected
      // wallet right away (its blockhash lasts about a minute) and broadcast
      // like any Solana send; the server reads the signature off that send.
      const noSigner = this._externalSignerMissing('SOLANA');
      if (noSigner) throw new Error(noSigner.details);
      const adapter = this._walletAdapter;
      if (!adapter?.signSolanaTransaction) {
        throw new Error(`Wallet "${adapter?.type}" cannot sign a Solana transaction.`);
      }
      const sent = await this._signAndSubmitSolana(
        adapter.signSolanaTransaction.bind(adapter),
        pending.unsignedTransaction,
        pending.idempotencyKey,
      );
      if (sent.status === 'error') {
        // Nothing went out when the wallet did not sign: the user declined.
        if (this._walletRefusals.has(sent)) return { status: 'cancelled', funding: started.funding };
        throw this._fundingError(sent);
      }
      return { status: 'ok', funding: (await getCardFunding(this._api, started.funding.id)).funding };
    }

    // Already confirmed above: the wallet's own prompt is the only one left.
    const signed = await this._signTx(pending.unsignedXdr, undefined, false);
    if (signed.status === 'cosign_pending') {
      return { status: 'cosign_pending', funding: started.funding, request: signed.request };
    }
    if (signed.status === 'error') {
      if (this._walletRefusals.has(signed)) return { status: 'cancelled', funding: started.funding };
      throw this._fundingError(signed);
    }
    const { funding } = await submitCardFundingSignature(this._api, started.funding.id, { signedXdr: signed.signedXdr });
    return { status: 'ok', funding };
  }

  /**
   * Takes a funding's transfer through what it waits on from this device, every
   * step of the burn: a co-signed wallet votes each request here, an external
   * one signs each payload. Once the burn is out, the server moves it.
   */
  private async _settleCardTransfer(
    funding: CardFunding,
    transferId: string,
    signStep: (transferId: string, actionId: string) => Promise<BridgeTransfer>,
  ): Promise<CardFundingOutcome> {
    let seen: string | null = null;
    for (;;) {
      const previous = seen;
      const transfer = await pollBridgeTransfer(this._api, transferId, {
        until: (t) => t.status !== 'PENDING' && (t.pendingAction?.actionId ?? null) !== previous,
      });
      if (transfer.status === 'FAILED') {
        throw this._fundingError({ code: transfer.failure?.code, details: 'The funding payment failed' });
      }
      const action = transfer.pendingAction;
      if (!action) return { status: 'ok', funding: (await getCardFunding(this._api, funding.id)).funding };
      seen = action.actionId;
      if (action.kind === 'SIGNATURE') {
        await signStep(transferId, action.actionId);
        continue;
      }
      const request = await this.cosign.get(action.cosignRequestId);
      const settled = await this._settleCosign(request, { intent: 'sign_and_send', phase: 'signing-submitting' });
      if (settled.status === 'cosign_pending') return { status: 'cosign_pending', funding, request: settled.request };
      if (settled.status === 'error') {
        if (settled.code === 'SDK_COSIGN_REJECTED') return { status: 'cancelled', funding };
        throw this._fundingError(settled);
      }
    }
  }

  /** The chains the user can fund the card from, and how each reaches the provider. Empty off mainnet. */
  async getCardFundingRoutes(params: CardProviderParams = {}): Promise<CardFundingRoute[]> {
    return (await getCardFundingRoutes(this._api, params.cardProviderId)).routes;
  }

  async getCardFunding(fundingId: string): Promise<CardFunding> {
    return (await getCardFunding(this._api, fundingId)).funding;
  }

  /** The user's fundings, newest first. */
  async listCardFundings(params: CardProviderParams = {}): Promise<CardFunding[]> {
    return (await listCardFundings(this._api, params.cardProviderId)).fundings;
  }

  /**
   * The full card number and CVC, decrypted on this device with a one-shot key
   * the server never sees. Show them and drop them: never store or log the
   * result. On WebCrypto where the runtime has it, in plain JavaScript on React
   * Native.
   */
  async revealCardSecrets(cardId: string, params: CardProviderParams = {}): Promise<CardSecrets> {
    const { publicKeyPem } = await getCardSecretsPublicKey(this._api, params.cardProviderId);
    const session = await createCardSecretsSession(publicKeyPem);
    const encrypted = await getCardSecrets(this._api, cardId, { ...params, sessionId: session.sessionId });
    return openCardSecrets(session, encrypted);
  }

  private _setTxHistoryState(next: TxHistoryState): void {
    this._txHistoryState = next;
    this._emit(this._txHistoryStateListeners, 'onTxHistoryStateChange', next);
  }

  private _setSessionsState(next: SessionsState): void {
    this._sessionsState = next;
    this._emit(this._sessionsStateListeners, 'onSessionsStateChange', next);
  }

  private _setWalletBalanceState(next: WalletBalanceState): void {
    this._walletBalanceState = next;
    this._emit(this._walletBalanceStateListeners, 'onWalletBalanceStateChange', next);
  }

  private _setEnabledAssetsState(next: EnabledAssetsState): void {
    this._enabledAssetsState = next;
    this._emit(this._enabledAssetsStateListeners, 'onEnabledAssetsStateChange', next);
  }

  // --- Private --------------------------------------------------------------

  private _newController(): AbortController {
    this._loginController?.abort();
    this._loginController = new AbortController();
    return this._loginController;
  }

  /**
   * Signal for a continuation of the current login (e.g. `sendEmailCode`,
   * `providerAction`). Reuses the active login controller, but mints a fresh one
   * if there's none OR the existing one is already aborted - a prior terminal
   * flow can leave `_loginController` set-but-aborted, and reusing that dead
   * signal would make the continuation's first request reject immediately and
   * drop the user to `idle`.
   */
  private _activeLoginSignal(): AbortSignal {
    if (this._loginController && !this._loginController.signal.aborted) return this._loginController.signal;
    return this._newController().signal;
  }

  /**
   * Build the {@link AuthProviderContext} facade for one login attempt. Wraps
   * the internal `FlowDeps` so providers get only the curated primitives -
   * `createSession`, `authenticate`, `requestChallenge`, `startHostedOAuth` -
   * while storage / wallet-adapter / key-manager internals stay private. All
   * legs share the same `signal`, so `cancelLogin()` aborts the whole chain.
   */
  private _providerContext(signal: AbortSignal): AuthProviderContext {
    const deps = this._flowDeps(signal);
    return {
      signal,
      api: this._api,
      basePath: this.basePath,
      apiKey: this.apiKey,
      logger: this._log,
      // Use the signal-guarded wrapper from `deps` (see `_flowDeps`) so a
      // cancelled/superseded provider flow can't clobber the active state.
      setAuthState: deps.setAuthState,
      createSession: () => createAuthSession(deps),
      authenticate: (clientSessionId: string) => authenticate(clientSessionId, deps),
      requestChallenge: (clientSessionId: string, walletAddress: string) =>
        requestWalletChallenge(clientSessionId, walletAddress, deps),
      startHostedOAuth: async (provider) => {
        // The defaults open a browser window and come back to this page's
        // origin. A runtime with neither (React Native) would mint a login
        // session and wait on a page that never opened, until the timeout.
        if (this._hostedOAuthMissing) {
          this._log.error(`[PollarClient] ${provider} sign-in cannot start: ${this._hostedOAuthMissing}`);
          deps.setAuthState({
            step: 'error',
            previousStep: 'creating_session',
            message: 'This sign-in method is not set up in this app',
            errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
          });
          return;
        }
        await loginOAuth(provider, {
          ...deps,
          basePath: this.basePath,
          apiKey: this.apiKey,
          openAuthUrl: this._openAuthUrl,
          redirectUri: this._oauthRedirectUri,
        });
      },
    };
  }

  private _flowDeps(signal: AbortSignal) {
    return {
      api: this._api,
      logger: this._log,
      basePath: this.basePath,
      networkPassphrase: this._networkPassphrase(),
      // SSE status streaming works on web; React Native's `fetch` has no
      // readable `response.body`, so those clients poll the non-streaming
      // status endpoint instead. `isBrowser` is false in RN and SSR alike.
      useStreaming: isBrowser,
      loginTimeoutMs: this._loginTimeoutMs,
      fetch: this._fetch,
      signal,
      // Suppress terminal writes from a flow that was CANCELLED or SUPERSEDED
      // (its `signal` is aborted) so a late-resolving loser can't clobber the
      // active flow's state or, via clearSession, tear down a newer session.
      // The active flow's signal is never aborted, so the
      // happy path is unchanged. (Completes the cancelled-flow guard - covers error/clear
      // writes, not just storeSession.)
      setAuthState: (state: AuthState) => {
        if (!signal.aborted) this._setAuthState(state);
      },
      storeSession: (session: PollarApplicationConfigContent, boundDpopJkt?: string) =>
        signal.aborted ? Promise.resolve() : this._storeSession(session, boundDpopJkt),
      clearSession: async () => {
        if (!signal.aborted) await this._clearSession();
      },
      onPasskeyCreated: (registration: PasskeyRegistration | null) => {
        if (!signal.aborted) this.cosign.recovery.holdPasskey(registration);
      },
      getPublicJwk: async () => {
        const jwk = await this._keyManager.getPublicJwk();
        // The login is about to bind its tokens to this key (`cnf.jkt`). Verify
        // the key is durably persisted (re-writing it if needed) and warn loudly
        // when it isn't: a non-persisted key means the session cannot survive a
        // reload - every resume/refresh will 401 with `thumbprint-mismatch`,
        // which reads as an unexplained logout on the next page load.
        // Best-effort and optional: a custom KeyManager without
        // `ensurePersisted` is not checked.
        try {
          // `undefined` (method not implemented) intentionally does not warn.
          if ((await this._keyManager.ensurePersisted?.()) === false) {
            this._log.warn(
              '[PollarClient] The DPoP keypair could not be persisted (IndexedDB/secure storage ' +
                'unavailable?). Login will work, but the session will NOT survive a reload — the ' +
                'user will be logged out on the next page load.',
            );
          }
        } catch (err) {
          this._log.warn('[PollarClient] DPoP keypair persistence check failed', err);
        }
        return jwk;
      },
      storeWalletAdapter: async (adapter: WalletAdapter, id: WalletId) => {
        // A cancelled/superseded flow must not leave a dangling adapter +
        // persisted walletType row with no session (the same reason the other
        // flow deps no-op on an aborted signal). The active flow is never
        // aborted, so the happy path is unchanged.
        if (signal.aborted) return;
        this._walletAdapter = adapter;
        this._walletAdapterOwner = { login: signal, id };
        try {
          await writeWalletType(this._storage, this.apiKeyHash, id);
        } catch (err) {
          // The adapter is set in memory and works for this session; persistence
          // is best-effort (the wallet just won't auto-restore on next cold
          // start). Never let a storage failure break the login.
          this._log.warn('[PollarClient] Could not persist wallet type', err);
        }
      },
      ...(this._passkey ? { passkey: this._passkey } : {}),
      ...(this._deviceLabel ? { deviceLabel: this._deviceLabel } : {}),
      getDevicePublicKey: () =>
        this.cosign.publicKeyHex().catch((err: unknown) => {
          this._log.warn('[PollarClient] Could not produce the co-signing device key; logging in without it', err);
          return undefined;
        }),
    };
  }

  private _handleFlowError(error: unknown, signal?: AbortSignal): void {
    // A cancelled/superseded flow's signal is aborted - drop its terminal write
    // so it can't clobber the active flow (e.g. flash `idle`/`error` over a new
    // login). cancelLogin already set the right state.
    if (signal?.aborted) return;
    if (error instanceof Error && error.name === 'AbortError') {
      this._log.debug('[PollarClient] Login cancelled');
      this._setAuthState({ step: 'idle' });
      return;
    }
    if (error instanceof Error && (error as { code?: string }).code === AUTH_ERROR_CODES.WALLET_RESOLVER_TIMEOUT) {
      this._log.error('[PollarClient] Wallet resolver timeout', error.message);
      this._setAuthState({
        step: 'error',
        previousStep: this._authState.step,
        message: error.message,
        errorCode: AUTH_ERROR_CODES.WALLET_RESOLVER_TIMEOUT,
      });
      return;
    }
    this._log.error('[PollarClient] Unexpected error in auth flow', error);
    this._setAuthState({
      step: 'error',
      previousStep: this._authState.step,
      message: 'An unexpected error occurred',
      errorCode: AUTH_ERROR_CODES.UNEXPECTED_ERROR,
    });
  }

  /**
   * Every branch below that surfaces a session arms the provisioning watch.
   *
   * The watch is what ends a "preparing your account" screen, and each branch
   * can restore a wallet mid-creation: a cross-tab rotation, an expired token
   * refreshed inline (which never reaches `_resume`), and the optimistic path
   * (whose `_resume` can fail on a flaky network and back off for 30s).
   * `_startProvisioningWatch` is idempotent per session, so arming it here and
   * again from `_doResume` costs nothing.
   */
  private async _restoreSession(lateRead?: { stored: PollarPersistedSession }): Promise<void> {
    if (this._destroyed) return;
    // Capture the pre-restore state so we can tell a genuine restore (cold
    // start, or another user's session) apart from a cross-tab token ROTATION
    // of the session we already have verified.
    const prevState = this._authState;
    const prevSession = this._session;
    let stored: PollarPersistedSession | null;
    if (lateRead) {
      stored = lateRead.stored;
    } else {
      const gen = this._sessionGeneration;
      const read = readStorage(this._storage, this.apiKeyHash, this._log);
      let answer: PollarPersistedSession | null | typeof TIMED_OUT;
      try {
        answer = await settleWithin(() => read, SESSION_READ_TIMEOUT_MS);
      } catch (err) {
        // A storage that cannot be read says nothing about the session: the one
        // held in memory stays, and a cold start goes on logged out.
        this._log.error('[PollarClient] Could not read the session from storage', err);
        return;
      }
      if (answer === TIMED_OUT) {
        this._log.warn(
          `[PollarClient] Storage did not answer the session read in ${SESSION_READ_TIMEOUT_MS}ms; going on without a session`,
        );
        // The read is still out. A session it brings is adopted only into a client nothing happened to meanwhile:
        // no session, no login begun, no session stored or cleared.
        void read
          .then((late) => {
            const untouched = this._session === null && this._authState.step === 'idle' && this._sessionGeneration === gen;
            if (!late || this._destroyed || !untouched) return;
            this._log.info('[PollarClient] The session read answered late; restoring it');
            return this._restoreSession({ stored: late });
          })
          .catch((err: unknown) => this._log.error('[PollarClient] Could not read the session from storage', err));
        return;
      }
      stored = answer;
    }
    if (this._destroyed) return;
    this._session = stored;
    if (this._session) {
      this._recordOwnedSession(this._session.clientSessionId);
      // The row carries the provisioning value the tab that wrote it found. A
      // `/wallet/state` check this tab issued before adopting it is older than
      // the row, and must not walk the value back when it lands.
      this._provisioningAppliedSeq = ++this._provisioningSeq;
      // A DIFFERENT session was restored (e.g. a cross-tab login as another user
      // overwrote storage): invalidate any refresh/resume still in flight against
      // the OLD session, so its rotated token can't be written over the
      // newly-restored one. (A same-session cross-tab rotation keeps the same
      // clientSessionId and is handled by the verified fast path below - no bump,
      // so it doesn't disturb an in-flight refresh of the very same session.)
      if (prevSession && prevSession.clientSessionId !== this._session.clientSessionId) {
        this._sessionGeneration++;
      }

      // DPoP key binding precheck: the persisted session records the thumbprint
      // of the keypair its tokens are bound to (`dpopJkt`, = the token's
      // `cnf.jkt`). If the keypair we just loaded is a DIFFERENT one - the
      // stored key was lost (IndexedDB evicted, unavailable, or reset by
      // another tab) and a fresh key was generated - then EVERY proof-bound
      // call is guaranteed to 401 (`thumbprint-mismatch`): resume, refresh,
      // signing, all of them. Converge to logged-out locally, with a diagnostic
      // that names the real cause, instead of burning a doomed resume round
      // trip that can only fail with an opaque 401. Sessions persisted by older
      // SDKs have no `dpopJkt` and skip
      // this - their resume decides. If the thumbprint can't be
      // computed (key manager init failed), skip too: the key may load on a
      // later try, and the resume decides.
      if (this._session.dpopJkt) {
        // A thumbprint that can't be computed (key manager unavailable) reads
        // as null and skips the check - the resume path decides.
        const readJkt = async (): Promise<string | null> => {
          const jkt = await settleWithin(() => this._keyManager.getThumbprint(), KEY_MANAGER_TIMEOUT_MS).catch(() => null);
          if (jkt !== TIMED_OUT) return jkt;
          this._log.warn(`[PollarClient] KeyManager did not answer its thumbprint in ${KEY_MANAGER_TIMEOUT_MS}ms`);
          return null;
        };
        // The key in use stands in for a stored one that could not be read: reading again waits on the same store.
        const storedKeyUnread = (): boolean => this._keyManager.storedKeyUnread?.() === true;
        let currentJkt = await readJkt();
        if (currentJkt !== null && currentJkt !== this._session.dpopJkt && this._keyManager.resync && !storedKeyUnread()) {
          // The cached key may simply be stale: another tab can rotate the
          // shared persisted key (logout -> fresh login) and then write the
          // session this restore is picking up. Re-read persistent storage
          // and re-compare before concluding the key is really lost -
          // without this, a stale cache would clear the session the other
          // tab just created.
          this._keyManager.resync();
          currentJkt = await readJkt();
        }
        if (currentJkt !== null && currentJkt !== this._session.dpopJkt && storedKeyUnread()) {
          // The key this session is bound to may be intact in a store that failed or did not answer in time.
          // Ending the session over that would log the user out for good, so its row stays for the next start
          // and this one goes on without it.
          this._log.error(
            '[PollarClient] The device key could not be read from its store, so the stored session cannot be ' +
              'used now. It is left in storage: the next start restores it if the key is still there.',
          );
          this._session = prevSession;
          return;
        }
        if (currentJkt !== null && currentJkt !== this._session.dpopJkt) {
          this._log.error(
            '[PollarClient] Stored session is bound to a DPoP key that no longer exists locally ' +
              '(key persistence failed or the key was reset). The session cannot be resumed or ' +
              'refreshed — clearing it. The user must log in again.',
            { expectedJkt: this._session.dpopJkt, currentJkt },
          );
          await this._clearSession();
          return;
        }
      }
      // Only restore an adapter for an EXTERNAL session - those are the only ones
      // signed via an adapter. `internal` is embedded (server-signed) and `smart`
      // is passkey-signed; attaching an adapter to either (from a stale walletType
      // row left by a prior external login that was switched away from without a
      // logout) would mis-route their signing to the wrong key. (`_storeSession`
      // nulls the in-memory adapter on a switch but doesn't remove the persisted
      // row, so guard on the SESSION type here, not the row's presence.)
      const storedType =
        this._session.wallet?.type === 'external'
          ? await settleWithin(() => readWalletType(this._storage, this.apiKeyHash), OPTIONAL_READ_TIMEOUT_MS)
              .then((type) => (type === TIMED_OUT ? null : type))
              .catch(() => null)
          : null;
      if (storedType) {
        // Look the adapter up in the registry. If it's no longer registered
        // (e.g. the consumer dropped the kit-adapter package), the session stays
        // valid; signing stays unavailable until the user reconnects the wallet.
        const restored = this._walletAdapters.get(storedType);
        if (restored) {
          this._walletAdapter = restored;
          this._walletAdapterOwner = { login: null, id: storedType };
        } else this._log.warn('[PollarClient] No registered wallet adapter for stored id', { id: storedType });
      }

      // Cross-tab token rotation of the SAME already-verified session: another
      // tab just refreshed and wrote a fresh token. The server issued that
      // token, so the session is still valid - keep `verified: true`, pick up
      // the new token, and skip the redundant `/auth/session/resume`. Without
      // this, every sibling tab's rotation would flap `verified` true->false->true
      // and fire an extra resume round-trip.
      // Key on `clientSessionId` - the canonical per-session identity, always
      // present. Do NOT also require `userId`: a valid session can have
      // `userId: null` (isValidSession allows it), and gating on it would make
      // those sessions miss this fast path and keep flapping `verified` on every
      // cross-tab rotation. Two different users can't share a clientSessionId.
      const isSameVerifiedSession =
        prevState.step === 'authenticated' &&
        prevState.verified &&
        prevSession != null &&
        !!prevSession.clientSessionId &&
        prevSession.clientSessionId === this._session.clientSessionId;
      if (isSameVerifiedSession) {
        this._log.info('[PollarClient] Session token rotated (cross-tab); keeping verified');
        this._setAuthState({ step: 'authenticated', session: this._session, verified: true });
        // The row may carry more than a token: a sibling tab's watch writes the
        // provisioning value it found, and this tab's own poll will find nothing
        // left to report once the row is adopted.
        this._emitWalletStateIfChanged(prevSession, this._session);
        this._scheduleNextRefresh();
        this._startProvisioningWatch();
        return;
      }

      // If the stored access token is ALREADY expired, refresh inline BEFORE
      // surfacing the session - otherwise a consumer reading `session.token` in
      // the optimistic `verified:false` window forwards a token we already know is
      // dead. A successful refresh both rotates the token AND proves the session
      // is alive server-side, so emit `verified:true` and skip the resume.
      // `_doRefresh` already re-armed the proactive timer and, on failure, cleared
      // the session (so we just return). A deferred refresh (429/5xx, timeout)
      // keeps the session: surface it unverified, and the armed retry renews it.
      if (this._session.token.expiresAt < this._serverNowSec()) {
        this._log.info('[PollarClient] Restored session has an expired access token; refreshing before surfacing it');
        try {
          await this.refresh();
        } catch {
          if (this._session) {
            this._setAuthState({ step: 'authenticated', session: this._session, verified: false });
            this._emitWalletStateIfChanged(prevSession, this._session);
          }
          return;
        }
        if (this._session) {
          this._setAuthState({ step: 'authenticated', session: this._session, verified: true });
          this._emitWalletStateIfChanged(prevSession, this._session);
          this._startProvisioningWatch();
        }
        return;
      }

      this._log.info('[PollarClient] Session restored from storage');
      // Emit through the setter so listeners that subscribe after
      // _initialize() resolves still get notified. A direct assignment to
      // _authState would race past any onAuthStateChange subscription that
      // hasn't run yet (e.g. PollarProvider's useEffect).
      // Optimistic: storage is trusted enough to show `authenticated`, but the
      // server hasn't confirmed the session is still alive (it may have been
      // revoked elsewhere), so `verified: false`.
      this._setAuthState({ step: 'authenticated', session: this._session, verified: false });
      this._emitWalletStateIfChanged(prevSession, this._session);
      this._scheduleNextRefresh();
      this._startProvisioningWatch();
      // Fire-and-forget: revalidate + repopulate the profile in the background.
      // Deliberately NOT awaited so `_initialized` resolves immediately and the
      // UI never blocks on a network round-trip at startup.
      void this._resume();
    } else {
      this._log.info('[PollarClient] No session in storage');
      // Another tab (or this one) wiped the session key. If we were
      // authenticated, propagate the logout: tear down in-memory state, the
      // refresh timer, and emit `idle` (the DPoP keypair survives - see
      // `_clearSession`). Guarded so the cold-start
      // call (step already `idle`) is a no-op and we never recurse - the
      // `removeStorage` inside `_clearSession` targets an already-removed key.
      if (this._authState.step !== 'idle') {
        await this._clearSession();
      }
    }
  }

  /**
   * Validate the restored session against the server and repopulate the
   * in-memory profile (PII is never persisted, so it's null after a cold
   * reload). Goes through the normal authed client, so it coalesces with any
   * in-flight refresh (onRequest awaits `_refreshPromise`) and, being a GET,
   * is auto-retried after a 401-triggered refresh.
   *
   * - 200            -> store profile, mark the session `verified`.
   * - 401            -> the session is gone: the server answers it for a revoked
   *                    session, and the refresh-on-401 path already ran. If the
   *                    family was revoked, that refresh failed and
   *                    `_clearSession()` took us to idle; we also clear here.
   * - 403 / 410      -> the server refused the request (API key, origin or IP
   *                    not allowed) or the API version, not the session: keep
   *                    it unverified and retry with the backoff below.
   * - 404/429/5xx    -> endpoint mismatch / rate limit / transient: do NOT log
   *                    out; keep the optimistic session for a later retry.
   * - network error  -> stay optimistic; revalidated on `visibilitychange`/use.
   */
  private _resume(): Promise<void> {
    if (this._destroyed) return Promise.resolve();
    // Coalesce: a resume already in flight IS the validation every caller
    // wants - join it instead of aborting and restarting (which multiplied one
    // failure into a burst when the startup restore and visibility handler
    // fired together).
    if (this._resumePromise) return this._resumePromise;
    // Backoff after non-terminal failures (network, 5xx, 429): a visibility
    // flap must not hammer the endpoint. Terminal outcomes (verified, or the
    // session cleared) reset this.
    if (Date.now() < this._resumeBackoffUntil) return Promise.resolve();
    this._resumePromise = this._doResume().finally(() => {
      this._resumePromise = null;
    });
    return this._resumePromise;
  }

  /** Record a retryable resume failure: exponential backoff, 1s -> 30s cap. */
  private _noteResumeFailure(): void {
    this._resumeFailStreak++;
    const delayMs = Math.min(1_000 * 2 ** (this._resumeFailStreak - 1), 30_000);
    this._resumeBackoffUntil = Date.now() + delayMs;
  }

  private _resetResumeBackoff(): void {
    this._resumeFailStreak = 0;
    this._resumeBackoffUntil = 0;
  }

  private async _doResume(): Promise<void> {
    if (!this._session) return;
    const gen = this._sessionGeneration;
    const controller = new AbortController();
    this._resumeController = controller;
    try {
      const { data, error, response } = await this._api.GET('/auth/session/resume', { signal: controller.signal });
      // Bail if the session was cleared/replaced (logout / refresh / new login)
      // or the client destroyed while resume was in flight - don't emit over, or
      // clear, a session that's no longer the one we started with.
      if (this._destroyed || this._sessionGeneration !== gen || !this._session) return;

      if (error || !data) {
        // Only a 401 says "this session is gone". A 403 is about the request
        // (an API key, origin or IP the server refuses), a 410 about the API
        // version, a 404 a deploy mismatch, a 429 or 5xx transient: none of them
        // may strand the user logged out.
        const status = response?.status ?? 0;
        // A 401 while the refresh is deferred is the expired access token the
        // pending retry is about to renew, not a revoked session.
        const refreshDeferred = Date.now() < this._refreshRetryAt;
        if (status === 401 && !refreshDeferred) {
          await this._clearSession();
        } else {
          this._noteResumeFailure();
        }
        return;
      }

      const content = data.content;
      if (!content) return;
      this._profile = { ...content };
      this._resetResumeBackoff();
      this._setAuthState({ step: 'authenticated', session: this._session, verified: true });
      // A wallet restored mid-creation resumes its watch here. The server's own
      // resume re-enqueues a creation that never landed, so by the time the
      // first check fires there is something to wait for again.
      this._startProvisioningWatch();
      // A ready platform wallet is read once more for the wallets the restored
      // session lacks: a chain account derived after its login.
      const wallet = this._session.wallet;
      if (wallet.type === 'internal' && wallet.address && wallet.provisioning !== 'CREATING') {
        void this.refreshWalletState();
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      // Network failure (no response) - keep the optimistic (unverified) session
      // and retry (with backoff) when the app next becomes visible or on the
      // next authed request.
      this._noteResumeFailure();
      this._log.warn('[PollarClient] resume failed (network); will retry', err);
    } finally {
      if (this._resumeController === controller) this._resumeController = null;
    }
  }

  private async _storeSession(session: PollarApplicationConfigContent, boundDpopJkt?: string): Promise<void> {
    this._log.info('[PollarClient] Session stored');

    // The wire response still carries the legacy `publicKey` alias (kept for
    // older SDKs); the persisted session standardizes on `address` only.
    // `type` needs no remap: the wire speaks the same vocabulary as the SDK
    // surface ('internal' | 'smart' | 'external').
    //
    // Applied identically to `wallet` and to every entry of `wallets[]` so the
    // back-compat field and the array can't end up describing the same wallet
    // differently.

    // Record which DPoP key this session's tokens are bound to (= the token's
    // `cnf.jkt`) so a later restore can detect key loss up front instead of
    // discovering it through a burst of thumbprint-mismatch 401s.
    //
    // Prefer `boundDpopJkt` - the thumbprint of the JWK the login flow ACTUALLY
    // sent to /auth/login. Re-reading `getThumbprint()` here records whatever
    // key is loaded NOW, which is the wrong key if it rotated between the bind
    // and this store (a reset racing the login, a cross-tab rotation): the
    // field would then vouch for a key the server never bound, and the restore
    // precheck would wave through a session guaranteed to 401. The fallback
    // read covers the refresh path and custom flows that don't thread the
    // bound value; best-effort - if the key manager is unavailable, omit the
    // field and the restore-time check is skipped.
    const dpopJkt = boundDpopJkt ?? (await this._keyManager.getThumbprint().catch(() => null));

    const persisted: PollarPersistedSession = {
      clientSessionId: session.clientSessionId,
      userId: session.userId ?? null,
      status: session.status,
      token: session.token,
      user: session.user,
      ...(dpopJkt ? { dpopJkt } : {}),
      wallet: toPersistedWallet(session.wallet),
      // Absent on logins against an sdk-api that predates `wallets[]` - persist
      // nothing rather than an empty array, so consumers can tell "not reported"
      // apart from "genuinely none".
      ...(session.wallets ? { wallets: session.wallets.map(toPersistedWallet) } : {}),
    };
    // A fresh login replaces the session: invalidate any refresh/resume still
    // in flight against the previous one, and drop any resume backoff the old
    // session accumulated.
    this._sessionGeneration++;
    this._resetResumeBackoff();
    const gen = this._sessionGeneration;
    const prevSession = this._session;
    this._session = persisted;
    this._recordOwnedSession(persisted.clientSessionId);

    if (session.data) {
      this._profile = {
        mail: session.data.mail,
        first_name: session.data.first_name,
        last_name: session.data.last_name,
        avatar: session.data.avatar,
        providers: session.data.providers,
      };
    }

    try {
      await this._persistSession(gen, persisted);
    } catch (err) {
      // The session is live in memory and works for this process: a storage
      // that refused the write costs the next launch a login, not this one.
      this._log.error('[PollarClient] Failed to persist the session; it will not survive a reload', err);
    }
    // A logout / destroy / newer login landed DURING the persist await - bail so
    // we don't emit `authenticated` (resurrecting a session that was just
    // cleared) or re-arm the refresh timer for a session this call no longer
    // owns. Mirrors the generation guard in `_doRefresh`.
    if (this._destroyed || this._sessionGeneration !== gen) return;
    // Drop a stale external adapter when switching to a non-external session
    // (e.g. external-wallet login -> later email/passkey login). The wallet flow
    // sets `_walletAdapter` BEFORE calling us (storeWalletAdapter -> authenticate
    // -> storeSession), so only clear it when the NEW session isn't external -
    // that preserves the adapter an external login just stored for itself, while
    // fixing getWalletType()/signing reporting a stale wallet after a switch.
    if (persisted.wallet.type !== 'external') {
      this._walletAdapter = null;
      this._walletAdapterOwner = null;
    } else if (this._walletAdapter && this._walletAdapterOwner) {
      // The clear of a logout this login overtook removes the wallet-type row together with the old session's.
      // Queued behind that removal, the row is written again.
      const id = this._walletAdapterOwner.id;
      this._persistQueue = this._persistQueue
        .then(async () => {
          if (!this._destroyed && this._sessionGeneration === gen) await writeWalletType(this._storage, this.apiKeyHash, id);
        })
        .catch((err: unknown) => this._log.warn('[PollarClient] Could not persist wallet type', err));
    }
    // Account switch without a logout (login-over-login) bypasses _clearSession,
    // so reset the read/tx stores here too - otherwise the previous user's
    // balance/history/tx-state would linger and an in-flight fetch could land
    // their data in the new session's store. On a first login (from idle) the
    // stores are already idle, so this is a harmless no-op.
    this._resetReactiveStores();
    // Fresh login/refresh response came straight from the server, so the
    // session is already server-validated -> `verified: true`.
    this._setAuthState({ step: 'authenticated', session: persisted, verified: true });
    this._emitWalletStateIfChanged(prevSession, persisted);
    this._refreshFailStreak = 0;
    this._refreshRetryAt = 0;
    this._scheduleNextRefresh();
    // A login that returned before the account was on the ledger leaves the
    // wallet CREATING. Nothing else would tell the app when that ends.
    this._startProvisioningWatch();
  }

  /**
   * Tear down the local session and converge to `idle`.
   *
   * Returns whether this client actually removed the shared persisted row -
   * i.e. whether it still owned the session it was clearing. `logout()` gates
   * the DPoP keypair rotation on that answer: the keypair is the most shared
   * piece of state on the origin, so a client that was not entitled to drop the
   * row is not entitled to destroy the key either.
   *
   * `loginAtStart` is the login this clear knows about. `logout()` passes
   * `null`, having aborted its own: any login after that is a newer one.
   */
  private async _clearSession(loginAtStart: AbortController | null = this._loginController): Promise<boolean> {
    this._log.info('[PollarClient] Session cleared');
    this._stopProvisioningWatch();
    // Identify the session being torn down BEFORE dropping it: the persisted
    // row is shared by every document (and every client instance) on this
    // origin using this API key, so it may only be removed by the client that
    // actually owns it. See `_persistSession`.
    const owned = this._session?.clientSessionId ?? null;
    // Invalidate any in-flight refresh/resume so a result that lands after this
    // clear (e.g. a refresh racing a logout) is discarded instead of
    // resurrecting the session, and abort the resume so it can't re-emit
    // `authenticated` after we go `idle`.
    this._sessionGeneration++;
    const gen = this._sessionGeneration;
    this.cosign.recovery.holdPasskey(null);
    this._passkeyApprover.remember(null);
    this._resumeController?.abort();
    this._resumeController = null;
    this._resetResumeBackoff();
    this._clearRefreshTimer();
    this._refreshFailStreak = 0;
    this._refreshRetryAt = 0;
    this._session = null;
    this._profile = null;
    // A login that began after the logout this clear belongs to keeps the adapter it stored.
    const newer = this._loginController;
    const newerLoginAdapter =
      newer !== null && newer !== loginAtStart && !newer.signal.aborted && this._walletAdapterOwner?.login === newer.signal;
    if (!newerLoginAdapter) {
      this._walletAdapter = null;
      this._walletAdapterOwner = null;
    }
    // The DPoP keypair deliberately SURVIVES this teardown. It is device-scoped,
    // not session-scoped: nothing about a dropped session invalidates the key,
    // and `_clearSession` also runs on failure paths (a rejected resume, a
    // failed refresh, a cross-tab clear, a login attempt superseding another).
    // Resetting it here made every such failure destructive - any session still
    // bound to the key (persisted, or a token a consumer held elsewhere) became
    // permanently unverifiable, and a stale clear racing a fresh login could
    // discard the very key the login had just bound (persisting a session that
    // could never resume). The keypair is rotated ONLY on explicit `logout()`.
    // The in-memory CACHE is dropped, though: the persisted key is shared per
    // origin across tabs, and a cross-tab logout (one of the paths that land
    // here) deletes/rotates it - the next use must re-read storage instead of
    // signing with a stale cached copy. Persistent storage is untouched, so
    // after a same-tab failure clear the next init re-loads the very same key.
    this._keyManager.resync?.();
    // `_dpopNonce` likewise survives, in memory AND in storage: it is
    // origin-scoped server state, not session state. sdk-api nonces verify for
    // days (24h active + a 3-day rotation overlap, see its lib/dpop-nonce.ts),
    // so the stored one stays usable across page loads and saves the guaranteed
    // `use_dpop_nonce` 401 on the next first proof. See `dpopNonceStorageKey`.
    let droppedOwnRow = false;
    try {
      droppedOwnRow = await this._persistSession(gen, null, owned);
    } catch (err) {
      // The session is gone from memory either way; a storage that refused the
      // removal must not leave the client reporting `authenticated`.
      this._log.error('[PollarClient] Failed to remove the session from storage', err);
    }
    if (droppedOwnRow && owned) this._droppedRowOf = owned;
    this._resetReactiveStores();
    // A login the app started while the row was being removed owns the auth
    // state from its first step on. Callers such as a login modal's retry fire
    // `logout()` and begin a login without awaiting, and `idle` here would land
    // over that login's step. `authenticated` is the cleared session's own
    // state, so it is replaced either way, unless a session is held: this clear
    // dropped its own, so one held now landed while the row was being removed.
    const login = this._loginController;
    const loginBegan = login !== null && login !== loginAtStart && !login.signal.aborted;
    if (this._session === null && (!loginBegan || this._authState.step === 'authenticated')) {
      this._setAuthState({ step: 'idle' });
    }
    // Only now tell the same-document siblings, and only if we actually dropped
    // the shared row. They never see the `storage` event that removal emits -
    // browsers fire it at OTHER documents only - so a second instance in this
    // document would otherwise keep its session and re-persist the row a moment
    // later. (`PollarProvider` reuses one client per config under StrictMode,
    // but a consumer can still hold two clients, and non-React callers always
    // could.) This mirrors the cross-document handler.
    //
    // It runs AFTER the teardown above on purpose: announcing first put the
    // siblings' handlers between this client and its own terminal state, so
    // anything that went wrong inside one of them left this client mid-teardown.
    if (droppedOwnRow) notifySiblingClients(this, this.apiKey, this._log);
    return droppedOwnRow;
  }

  /**
   * A sibling client in THIS document dropped the shared session row. Same
   * reasoning as the cross-document `storage` handler: propagate the logout
   * from the notification without re-reading storage, and guard on holding a
   * session rather than on the auth step, so a login in flight (which owns no
   * session yet) is left alone.
   */
  private _onSiblingSessionCleared(): void {
    if (this._destroyed || !this._session) return;
    this._log.info('[PollarClient] Session cleared by another client in this document');
    void this._clearSession().catch((err) => this._log.error('[PollarClient] Same-document logout failed', err));
  }

  /** Record a session this instance held; bounded so a long-lived SPA cannot grow it unboundedly. */
  private _recordOwnedSession(id: string): void {
    if (this._ownedSessionIds.has(id)) return;
    this._ownedSessionIds.add(id);
    if (this._ownedSessionIds.size > 10) {
      const oldest = this._ownedSessionIds.values().next().value;
      if (oldest !== undefined) this._ownedSessionIds.delete(oldest);
    }
  }

  /**
   * Single writer for the shared `pollar:<apiKeyHash>:session` row.
   *
   * Every document on the origin - and every client instance inside one
   * document - writes that same row, and each mutation is preceded by an await
   * (the network round-trip, the storage adapter itself). Without this queue two
   * hazards are reachable:
   *
   *   - ORDERING: two overlapping writes land in the order their adapter
   *     resolves, so an older session can win over a newer one.
   *   - RESURRECTION: a write that started before a logout lands after it and
   *     re-creates a row the user just cleared. Re-checking the generation only
   *     *after* the write would skip the state emission but leave the row
   *     behind, so the session would come back on the next reload and the
   *     write's own `storage` event could log other documents back in.
   *
   * So the generation is re-checked HERE, immediately before the mutation, with
   * writes serialized against each other. `gen` is the caller's snapshot of
   * `_sessionGeneration`; a mismatch means a logout or a newer login superseded
   * this write while it was queued and the mutation is dropped.
   *
   * `session === null` removes the row, but only when it still holds the
   * session named by `ownedId` - a client must never delete a row that now
   * belongs to a newer login in another document or another instance. Without
   * the ownership check, a second client sitting on a stale session would
   * delete the row a fresh login had just written, about one round trip after
   * "Session stored".
   *
   * Returns whether the mutation was applied.
   */
  private async _persistSession(
    gen: number,
    session: PollarPersistedSession | null,
    ownedId: string | null = null,
  ): Promise<boolean> {
    const run = this._persistQueue.then(async (): Promise<boolean> => {
      // `destroy()` does not bump the generation, so check it explicitly: a
      // write still queued when the client is torn down must not land.
      if (this._destroyed || this._sessionGeneration !== gen) {
        this._log.debug('[PollarClient] Session write dropped: superseded before it reached storage');
        return false;
      }
      if (session) {
        await writeStorage(this._storage, this.apiKeyHash, session);
        return true;
      }
      if (!ownedId) return false;
      let current: string | null;
      try {
        current = await this._storage.get(sessionStorageKey(this.apiKeyHash));
      } catch {
        current = null;
      }
      // Already gone (another document removed it, or a foreign clear wiped
      // the area): there is nothing of ours left to drop.
      if (current === null) return false;
      let owns: boolean;
      try {
        const rowId = (JSON.parse(current) as { clientSessionId?: unknown }).clientSessionId;
        // Membership in the instance's session history, not equality with the
        // one being cleared - see `_ownedSessionIds` for the race this covers.
        owns = typeof rowId === 'string' && (rowId === ownedId || this._ownedSessionIds.has(rowId));
      } catch {
        // Unparseable row inside our own namespace: nobody can use it, so it is
        // ours to clean up.
        owns = true;
      }
      if (!owns) {
        this._log.debug('[PollarClient] Session row now belongs to a newer session; leaving shared storage untouched');
        return false;
      }
      await removeStorage(this._storage, this.apiKeyHash);
      return true;
    });
    // Keep the chain resolved: a rejected mutation must not poison every write
    // queued behind it. The rejection still reaches this call's caller.
    this._persistQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private _networkPassphrase(): string {
    return this.getNetwork() === 'mainnet'
      ? 'Public Global Stellar Network ; September 2015'
      : 'Test SDF Network ; September 2015';
  }

  /** The application's own network replaces the one read from the key when the two differ. */
  private _followAppNetwork(config: unknown): void {
    if (!this._networkFollowsApp) return;
    const network = (config as { application?: { network?: unknown } } | null)?.application?.network;
    if ((network === 'mainnet' || network === 'testnet') && network !== this.getNetwork()) {
      this._setNetworkState({ step: 'connected', network });
    }
  }

  private _setNetworkState(next: NetworkState): void {
    this._networkState = next;
    const label = next.step === 'connected' ? next.network : next.step;
    this._log.debug(`[PollarClient] network:${label}`);
    this._emit(this._networkStateListeners, 'onNetworkStateChange', next);
  }

  private _setAuthState(next: AuthState): void {
    const wasAuthenticated = this._authState.step === 'authenticated';
    this._authState = next;
    this._log.debug(`[PollarClient] auth:${next.step}`);
    // Dispatch a clone: `next.session` is the live `_session` the middleware
    // signs with, so a subscriber that mutates `state.session.token` would
    // otherwise corrupt it. `getAuthState()` already clones; this makes the
    // push path symmetric. (`@pollar/react` dedupes by value, so a fresh object
    // per emission is safe.)
    this._emit(this._authStateListeners, 'onAuthStateChange', this._cloneAuthState(next));
    // Nobody is left to answer a prompt once the session is gone; the signing
    // calls waiting on one end as declined instead of hanging.
    if (next.step === 'idle') {
      for (const c of [...this._confirmations.values()]) c.reject();
      this._confirmWindow.close();
    }
    // A co-signed wallet may have setup waiting for the user's vote (its
    // account creation, a trustline the app enabled): read the list once the
    // session is in place so the store, and the UI, show it. Custodial wallets
    // get an empty list back. A user who signed in with their own wallet holds
    // their co-signed and self-custody wallets in `wallets[]` only, and the request that adds a
    // chain to them waits there too.
    const holdsPlatformWallet = (w: PollarPersistedWallet | undefined) => w?.type === 'internal' && !!w.address;
    if (
      !wasAuthenticated &&
      next.step === 'authenticated' &&
      (holdsPlatformWallet(next.session?.wallet) || (next.session?.wallets ?? []).some(holdsPlatformWallet)) &&
      !this._cosignManual
    ) {
      void this.cosign.pending().catch((err) => {
        this._log.warn('[PollarClient] could not read the pending co-sign requests', err);
      });
    }
  }

  /**
   * A token's symbol and decimals by its mint (or contract address), from the
   * balances and app assets the client already read: what a confirmation needs
   * to show `1 SOL` instead of a mint and base units. Wrapped SOL is SOL.
   */
  private _tokenOf(address: string): { symbol: string; decimals: number } | undefined {
    if (address === WRAPPED_SOL_MINT) return { symbol: 'SOL', decimals: 9 };
    const same = (issuer: string | undefined) =>
      !!issuer && (issuer === address || (address.startsWith('0x') && issuer.toLowerCase() === address.toLowerCase()));
    const balances = this._walletBalanceState.step === 'loaded' ? this._walletBalanceState.data.balances : [];
    const assets = this._enabledAssetsState.step === 'loaded' ? this._enabledAssetsState.data.assets : [];
    const found = [...balances, ...assets].find((record) => same(record.issuer) && typeof record.decimals === 'number');
    return found ? { symbol: found.code, decimals: found.decimals! } : undefined;
  }

  /**
   * A transaction that asks for the user's yes before its first step. The
   * outcome of a finished one is cleared first: a modal retrying in place would
   * otherwise show the last error or "Done!" under the new confirmation, and the
   * stale error hides its Confirm button. A live state (`built`, in flight, a
   * slow `submitted` still being read) is the same or a running transaction and
   * stays.
   */
  private _beginTx(): void {
    this._txStartGen = this._sessionGeneration;
    const step = this._transactionState?.step;
    if (step === 'success' || step === 'error') this._setTransactionState({ step: 'idle' });
  }

  private _setTransactionState(next: TransactionState): void {
    // Drop a write from a tx whose session was torn down (logout) or replaced
    // (new login) after it started - see `_txStartGen`.
    if (this._sessionGeneration !== this._txStartGen) return;
    next = this._withSponsorship(next);
    this._transactionState = next;
    this._log.debug(`[PollarClient] transaction:${next.step}`);
    this._dispatchTransactionState(next);
  }

  /**
   * Carries `sponsored` from the step before when `next` continues the same
   * transaction: a signed or submitting one, or the confirmation of the hash
   * that was submitted. A later step that does not say keeps what was learned.
   */
  private _withSponsorship(next: TransactionState): TransactionState {
    const prev = this._transactionState;
    if (!prev || !('sponsored' in prev) || prev.sponsored === undefined) return next;
    if (next.step !== 'submitting' && next.step !== 'submitted' && next.step !== 'success') return next;
    if (next.sponsored !== undefined) return next;
    const sameTx =
      prev.step === 'signed' ||
      prev.step === 'submitting' ||
      (prev.step === 'submitted' && (next.step === 'success' || next.step === 'submitted') && prev.hash === next.hash);
    return sameTx ? { ...next, sponsored: prev.sponsored } : next;
  }

  private _dispatchTransactionState(state: TransactionState): void {
    this._emit(this._transactionStateListeners, 'onTransactionStateChange', state);
  }

  /**
   * Reset the tx store + the 4 reactive read stores (txHistory / balance /
   * assets / sessions) to idle and bump their generations. Called on ANY session
   * change - logout (`_clearSession`) AND login-over-login (`_storeSession`, a
   * no-logout account switch) - so the previous user's balance/history/sessions
   * and the last tx's terminal state can't linger or be repopulated by an
   * in-flight fetch that resolves into the new session's store.
   *
   * The tx store is dispatched DIRECTLY (not via `_setTransactionState`) on
   * purpose: re-arming `_txStartGen` to satisfy that method's session-generation guard
   * would also let an in-flight tx's late write through. Leaving `_txStartGen`
   * untouched keeps a late tx write dropped by the guard. Callers must bump
   * `_sessionGeneration` BEFORE calling this (both already do).
   */
  private _resetReactiveStores(): void {
    this._transactionState = { step: 'idle' };
    this._dispatchTransactionState(this._transactionState);
    this._txHistoryGen++;
    this._walletBalanceGen++;
    this._enabledAssetsGen++;
    this._sessionsGen++;
    this._setTxHistoryState({ step: 'idle' });
    this._setWalletBalanceState({ step: 'idle' });
    this._setEnabledAssetsState({ step: 'idle' });
    this._setSessionsState({ step: 'idle' });
  }

  /**
   * The build on the state machine when it is the build of this very transaction. A build left there by a flow the
   * user walked away from (a send reviewed and closed) describes another transaction: shown beside this one, the
   * user would approve one while reading the other.
   */
  private _buildDataOf(unsignedXdr: string): TxBuildContent | undefined {
    const live = this._currentBuildData();
    return live?.unsignedXdr === unsignedXdr ? live : undefined;
  }

  /**
   * Threads `buildData` through state transitions. When the user has already
   * called `buildTx`, every subsequent state (signing, signed, submitting,
   * submitted, success, error) should carry the build summary so modal UIs
   * can keep showing "Send 5 USDC to G..." through the whole flow.
   */
  private _currentBuildData(): TxBuildContent | undefined {
    const s = this._transactionState;
    if (!s) return undefined;
    // A terminal step belongs to a FINISHED tx. Between txs the state machine is
    // only reset by `resetTransactionState()` (modal open) or a session change
    // (`_resetReactiveStores`), so without this a standalone signTx/submitTx
    // (no preceding buildTx) would thread the previous tx's buildData into the
    // new one - mislabeling its UI summary. Only carry buildData forward from
    // live, in-progress steps; the composed paths (buildTx->signTx->submitTx) read
    // it while non-terminal (`built`/`signed`), so they're unaffected.
    if (s.step === 'success' || s.step === 'submitted' || s.step === 'error') return undefined;
    if ('buildData' in s && s.buildData) return s.buildData;
    return undefined;
  }
}

/**
 * The Stellar build out of a `/tx/build` answer. The route also answers a Solana
 * build for an external wallet (`chain: 'SOLANA'`), which no Stellar flow reads.
 */
function stellarBuildOf(content: TxBuildResponse['content'] | undefined): TxBuildContent | null {
  if (!content || ('chain' in content && content.chain === 'SOLANA')) return null;
  return content as TxBuildContent;
}

/** A 429, from the API's own limiter or passed on from the wallet provider: the same call can go again shortly. */
function isRateLimited(err: unknown): boolean {
  return err instanceof PollarApiError && (err.code === 'RATE_LIMITED' || err.body.httpStatus === 429);
}

/** What a final (or still pending) co-sign request for an auth entry amounts to. */
function authEntryOutcomeOf(resolved: CosignRequest): SignAuthEntryOutcome {
  if (resolved.status === 'PENDING') return { status: 'cosign_pending', request: resolved };
  if (resolved.status !== 'APPROVED') {
    return {
      status: 'error',
      code: `SDK_COSIGN_${resolved.status}`,
      details: resolved.failureReason ?? `co-sign request ${resolved.status.toLowerCase()}`,
    };
  }
  if (resolved.signedAuthEntry) return { status: 'signed', signedAuthEntry: resolved.signedAuthEntry };
  return { status: 'error', code: 'SDK_COSIGN_NO_SIGNATURE', details: 'the approved request carries no signed entry' };
}

/** An address as base58, from a string or anything with `toBase58()` (web3.js `PublicKey`). */
function base58Of(key: string | { toBase58(): string }): string {
  return typeof key === 'string' ? key : key.toBase58();
}

/** Standard base64 with padding, the encoding the server reads instruction data in. */
function base64Of(bytes: Uint8Array): string {
  const url = base64urlEncode(bytes).replace(/-/g, '+').replace(/_/g, '/');
  return url + '='.repeat((4 - (url.length % 4)) % 4);
}

/** An instruction as POST /solana/program-calls takes it. */
function wireInstruction(ix: SolanaProgramInstruction): {
  programId: string;
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string;
} {
  const accounts = ix.accounts ?? ix.keys;
  if (!accounts) throw new Error('An instruction has no accounts');
  return {
    programId: base58Of(ix.programId),
    accounts: accounts.map((a) => ({ pubkey: base58Of(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: typeof ix.data === 'string' ? ix.data : base64Of(ix.data),
  };
}

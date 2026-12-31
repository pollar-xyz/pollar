'use client';

import {
  isPollarClient,
  isTransientFailure,
  BuildOutcome,
  CosignCustody,
  EnabledAssetsState,
  isInteractiveAuthAdapter,
  NetworkState,
  OnStorageDegrade,
  PollarAdapters,
  PollarClient,
  PollarClientConfig,
  PollarLoginOptions,
  PollarPersistedSession,
  SendPaymentParams,
  SessionsState,
  SignOutcome,
  StellarNetwork,
  SubmitOutcome,
  SolanaSwapQuote,
  SolanaSwapQuoteParams,
  SolanaSwapVenue,
  SolanaSwapOptions,
  SolanaEarnOpportunity,
  SolanaEarnPosition,
  SolanaEarnProviderId,
  SolanaEarnTxParams,
  SwapStatus,
  SwapQuote,
  SwapQuoteParams,
  SwapToken,
  SwapVenue,
  EarnProviderId,
  EarnOpportunity,
  EarnPosition,
  EarnPositionParams,
  EarnTxParams,
  TrustlineOutcome,
  TransactionState,
  TxBuildBody,
  TxHistoryState,
  WalletBalanceState,
  WalletInfo,
} from '@pollar/core';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ModalErrorBoundary, setModalErrorLogger } from './components/commons';
import { DistributionRulesModal } from './components/distribution-rules-modal/DistributionRulesModal';
import { EnabledAssetsModal } from './components/enabled-assets-modal/EnabledAssetsModal';
import { KycModal } from './components/kyc-modal/KycModal';
import { AppKycFlow } from './components/kyc-modal/AppKycFlow';
import { LoginModal } from './components/login-modal/LoginModal';
import { RampWidget, type RampModalOptions } from './components/ramp-widget/RampWidget';
import { ReceiveModal, type ReceiveModalOptions } from './components/receive-modal/ReceiveModal';
import { SendModal, type SendModalOptions } from './components/send-modal/SendModal';
import { SwapModal, type SwapModalOptions } from './components/swap-modal/SwapModal';
import { BridgeModal, type BridgeModalOptions } from './components/bridge-modal/BridgeModal';
import { EarnModal, type EarnModalOptions } from './components/earn-modal/EarnModal';
import { CardModal, type CardModalOptions } from './components/card-modal/CardModal';
import { SessionsModal } from './components/sessions-modal/SessionsModal';
import { SignInMethodsModal } from './components/sign-in-methods-modal/SignInMethodsModal';
import { CosignModal } from './components/cosign-modal/CosignModal';
import { CustodyMigrationModal } from './components/custody-migration-modal/CustodyMigrationModal';
import { RecoveryModal } from './components/recovery-modal/RecoveryModal';
import { ConfirmModal } from './components/confirm-modal/ConfirmModal';
import type {
  CosignState,
  CustodyMigrationState,
  PasskeySigningState,
  SignInMethodsState,
  PendingConfirmation,
  RecoveryState,
} from '@pollar/core';
import { TransactionModal } from './components/transaction-modal/TransactionModal';
import { TxHistoryModal, type TxHistoryModalOptions } from './components/tx-history-modal/TxHistoryModal';
import { useModalOptions } from './modal-options';
import { WalletBalanceModal } from './components/wallet-balance-modal/WalletBalanceModal';
import { browserPasskeyCeremony, browserPasskeySigner, browserRecoveryPasskey } from './lib/passkey-ceremony';
import type { PollarConfig, PollarStyles } from './types';
import { ModalLanguageContext, useProviderLanguage } from './language-context';
import { rememberEarnOpportunities } from './components/tx-review/tx-review-model';

/** The opportunities as read, after the approvals learned their names. */
function remembered<T extends Parameters<typeof rememberEarnOpportunities>[0]>(list: T): T {
  rememberEarnOpportunities(list);
  return list;
}

const DEFAULT_APP_CONFIG: PollarConfig = {
  application: { name: '', network: 'testnet', chains: [] },
  styles: {},
};

/** The session's wallets as one comparable string: a wallet derived after the login changes nothing else. */
function walletsSignature(session: PollarPersistedSession | null): string {
  return (session?.wallets ?? [])
    .map((w) => `${w.chain ?? ''}:${w.address ?? ''}:${w.type}:${w.provisioning ?? ''}:${w.unfunded ? 'unfunded' : ''}`)
    .join('|');
}

/**
 * Compares the fields of a persisted session that drive UI re-renders, so a
 * listener that gets the same session again does not re-render the tree.
 *
 * If a field is added to `PollarPersistedSession` that consumers read through
 * context, list it here too.
 */
function sessionsEqual(a: PollarPersistedSession | null, b: PollarPersistedSession | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.clientSessionId === b.clientSessionId &&
    a.userId === b.userId &&
    a.status === b.status &&
    a.token?.accessToken === b.token?.accessToken &&
    a.token?.refreshToken === b.token?.refreshToken &&
    a.token?.expiresAt === b.token?.expiresAt &&
    a.wallet?.address === b.wallet?.address &&
    // The wallet's on-chain account can move from CREATING to READY without any
    // other field changing. Leaving it out of the comparison is what would make
    // the whole provisioning UI dead: the short-circuit below would swallow the
    // one emission that says the wait is over.
    a.wallet?.provisioning === b.wallet?.provisioning &&
    !!a.wallet?.unfunded === !!b.wallet?.unfunded &&
    walletsSignature(a) === walletsSignature(b)
  );
}

interface PollarContextValue {
  /**
   * The authenticated user's wallet as a discriminated union over `custody`
   * (`internal` | `smart` | `external`), or `null` when unauthenticated. Every
   * field is meaningful for any login method - `custody` is always present and
   * strictly determines the shape of `provider`. Use `wallet.address` for the
   * on-chain address and `wallet.provider` for the wallet/login provider.
   */
  wallet: WalletInfo | null;
  /**
   * Every wallet the user holds, one per chain - a superset of {@link wallet},
   * with `chain` populated. `[]` when unauthenticated. Rail wallets
   * (`rail: true` in `getClient().getWallets()`) are left out. The modals'
   * network picker offers these chains in the order of the app's own chain
   * list (see `useChains`), not in the order of this array.
   */
  wallets: WalletInfo[];
  getClient: () => PollarClient;
  openLoginModal: () => void;

  isAuthenticated: boolean;
  /**
   * Whether the signed-in user has a wallet. False for an app that creates
   * wallets on demand until {@link createWallet} runs, and always for one that
   * creates none.
   */
  hasWallet: boolean;
  /**
   * Create the signed-in user's wallet; see `PollarClient.createWallet`. An app
   * whose custody mode is USER_CHOICE needs `custody`: the user's pick.
   */
  createWallet: (options?: { custody?: CosignCustody }) => Promise<WalletInfo>;
  /**
   * `true` once the server has confirmed the session (login / refresh /
   * `/auth/session/resume`). `false` while a cold-start session is still
   * optimistic - gate sensitive actions (e.g. signing) on this.
   */
  verified: boolean;
  login: (options: PollarLoginOptions) => void;
  logout: () => void;
  // sessions
  sessions: SessionsState;
  /** Open the active-sessions modal. */
  openSessionsModal: () => void;
  /** Open the ways the user signs in: add a passkey or an email to the account, or remove one. */
  openSignInMethodsModal: () => void;
  // cosign (co-signed wallets)
  /** Requests waiting for this device's vote. */
  cosign: CosignState;
  /** Open the approval prompt of a co-signed wallet. Opens by itself when a request arrives. */
  openCosignModal: () => void;
  /**
   * The approval a flow will ask for next (a ramp's swap after its approve),
   * or null. While one is coming, the approval prompt stays open after a sent
   * transaction and shows the next request when it arrives, instead of closing.
   */
  setCosignNextStep: (next: string | null) => void;
  /**
   * The recovery state of the user's co-signed or self-custody wallet: null until read, or for a
   * session without one. `recoveryLocked` is true while the wallet has no way
   * to be recovered without this device: it signs nothing but its own setup.
   */
  recovery: RecoveryState | null;
  recoveryLocked: boolean;
  /** Whether the user signs with a passkey instead of a click: null until read, or with nobody signed in. */
  passkeySigning: PasskeySigningState | null;
  /**
   * On mainnet, the user signs in with one passkey and nothing else. The receive
   * modal asks them to add another way in before it shows an address.
   */
  passkeyOnlySignIn: boolean;
  /** Read the recovery state again (after a method changed elsewhere). */
  refreshRecovery: () => void;
  /** Open the recovery methods modal: passkeys, email, devices, export. */
  openRecoveryModal: () => void;
  /**
   * Whether the user's wallet, one Pollar custodies, has to move to this
   * device because the app keeps its wallets co-signed or self-custody. While `required`, the
   * provider shows the move and nothing else; null until read.
   */
  custodyMigration: CustodyMigrationState | null;
  refreshCustodyMigration: () => void;
  /** Signing calls waiting for the user under `confirmation: 'prompt'`; the provider shows the first one. */
  confirmations: PendingConfirmation[];
  /**
   * A modal that shows the transaction it signs answers the confirmation itself:
   * while one is registered the provider does not open its own prompt over it.
   * Returns the unregister.
   */
  registerConfirmationHost: () => () => void;
  /**
   * A flow that shows its co-sign approvals inside its own modal (the ramp's running
   * order): while one is registered the provider does not open `CosignModal` over it.
   * Returns the unregister.
   */
  registerCosignHost: () => () => void;
  appConfig: PollarConfig;
  styles: PollarStyles;
  /** Remote app-config load state. 'loading' while the initial fetch is in
   *  flight, 'error' if it failed (styles fall back to empty defaults), 'ready'
   *  once resolved - or immediately 'ready' when `appConfig` is passed as a prop.
   *  The login modal shows a spinner/retry instead of an empty shell until this
   *  is 'ready'. */
  configStatus: 'loading' | 'ready' | 'error';
  /** Re-run the remote app-config fetch after an error. No-op when `appConfig`
   *  was supplied as a prop. */
  retryConfig: () => void;
  // transactions
  openTxModal: () => void;
  tx: TransactionState;
  buildTx: (
    operation: TxBuildBody['operation'],
    params: TxBuildBody['params'],
    options?: TxBuildBody['options'],
  ) => Promise<BuildOutcome>;
  signAndSubmitTx: (unsignedXdr?: string) => Promise<SubmitOutcome>;
  /** Sign only. Embedded sessions sign server-side, external sessions through their adapter. Smart wallets use `signAndSubmitTx`. */
  signTx: (unsignedXdr: string, options?: { skipSponsorship?: boolean }) => Promise<SignOutcome>;
  submitTx: (signedXdr: string) => Promise<SubmitOutcome>;
  /** One-shot: build -> sign -> submit. Drives the same TransactionState flow as the split calls. */
  buildAndSignAndSubmitTx: (
    operation: TxBuildBody['operation'],
    params: TxBuildBody['params'],
    options?: TxBuildBody['options'],
    submit?: { idempotencyKey?: string },
  ) => Promise<SubmitOutcome>;
  /** Alias of `buildAndSignAndSubmitTx`. */
  runTx: (
    operation: TxBuildBody['operation'],
    params: TxBuildBody['params'],
    options?: TxBuildBody['options'],
    submit?: { idempotencyKey?: string },
  ) => Promise<SubmitOutcome>;
  /**
   * Send a payment on any chain the user holds a wallet on. Stellar keeps the
   * split flow (so external adapters and passkeys still work); any other
   * chain goes through one server-side call, except a Solana wallet the user
   * brings, which signs what the server built. An external Polygon wallet is
   * refused.
   */
  sendPayment: (params: SendPaymentParams) => Promise<SubmitOutcome>;
  // network
  network: StellarNetwork;
  setNetwork: (network: StellarNetwork) => void;
  // wallet balance
  walletBalance: WalletBalanceState;
  refreshWalletBalance: () => Promise<void>;
  // enabled assets
  /**
   * The application's dashboard-enabled assets paired with the authenticated
   * wallet's on-chain trustline state (`trustlineEstablished` per asset). Driven
   * by {@link refreshAssets}; mirrors {@link walletBalance}.
   */
  enabledAssets: EnabledAssetsState;
  refreshAssets: () => Promise<void>;
  /**
   * Establishes (omit `limit`) or removes (`limit: '0'`) a trustline for an
   * asset. Sponsorship is derived automatically from the app's dashboard config
   * (the app covers the reserve + fee when eligible); pass `skipSponsorship` to
   * force the user's own wallet to pay. Mirrors {@link PollarClient.setTrustline}.
   */
  setTrustline: (
    asset: { code: string; issuer: string },
    opts?: {
      limit?: string;
      /** Force self-pay even when the app would sponsor the trustline. */
      skipSponsorship?: boolean;
    },
  ) => Promise<TrustlineOutcome>;
  /** Open the enabled-assets / trustline-state modal. */
  openEnabledAssetsModal: () => void;
  // kyc
  openKycModal: (options?: {
    corridorId?: string;
    providerId?: string;
    country?: string;
    level?: 'basic' | 'intermediate' | 'enhanced';
    onApproved?: () => void;
  }) => void;
  // ramps
  /** Opens the ramp widget, on the direction, country, fiat, asset and amount given; without options, on its defaults. `onSuccess` hears the order complete. */
  openRampModal: (options?: RampModalOptions) => void;
  // tx history
  txHistory: TxHistoryState;
  /** Opens the history, on the network given; without options, on the app's first network. */
  openTxHistoryModal: (options?: TxHistoryModalOptions) => void;
  // wallet balance modal
  openWalletBalanceModal: () => void;
  // send / receive
  /** Opens the send modal, prefilled with the options given; `onSuccess` hears the payment land. */
  openSendModal: (options?: SendModalOptions) => void;
  /** Opens the receive modal, on the network given. */
  openReceiveModal: (options?: ReceiveModalOptions) => void;
  // swap (DEX/AMM)
  /**
   * The swap venues this app exposes to end-users (empty = swap disabled, hide
   * swap UI). Mirrors {@link PollarClient.getSwapConfig}.
   */
  getSwapConfig: () => Promise<SwapVenue[]>;
  /**
   * The curated "buy" tokens this app opted into (admin catalog). Mirrors
   * {@link PollarClient.getSwapTokens}.
   */
  getSwapTokens: () => Promise<SwapToken[]>;
  /**
   * Quote an asset-to-asset swap across the requested venue(s). Read-only;
   * returns quotes ranked best-first. Mirrors {@link PollarClient.getSwapQuote}.
   */
  getSwapQuote: (params: SwapQuoteParams) => Promise<SwapQuote[]>;
  /**
   * Execute a swap from a quote (establishes the buy-asset trustline first when
   * needed). Drives the transaction state machine. Mirrors {@link PollarClient.swap}.
   */
  swap: (quote: SwapQuote, opts?: { autoTrustline?: boolean }) => Promise<SubmitOutcome>;
  /** The Solana venues this app exposes (`jupiter`, `titan`). Mirrors {@link PollarClient.getSolanaSwapConfig}. */
  getSolanaSwapConfig: () => Promise<SolanaSwapVenue[]>;
  /** Quote a swap from the user's Solana wallet, in base units. Mirrors {@link PollarClient.getSolanaSwapQuote}. */
  getSolanaSwapQuote: (params: SolanaSwapQuoteParams) => Promise<SolanaSwapQuote[]>;
  /** Run a Solana swap from a quote. Drives the transaction state machine. Mirrors {@link PollarClient.swapSolana}. */
  swapSolana: (quote: SolanaSwapQuote, opts?: { slippageBps?: number; idempotencyKey?: string }) => Promise<SubmitOutcome>;
  /** The Solana venues and the chains a Solana swap delivers to. Mirrors {@link PollarClient.getSolanaSwapOptions}. */
  getSolanaSwapOptions: () => Promise<SolanaSwapOptions>;
  /** Where a swap built under a key stands, its settlement included. Mirrors {@link PollarClient.getSwapStatus}. */
  getSwapStatus: (idempotencyKey: string) => Promise<SwapStatus>;
  /** Open the swap modal. */
  /** Opens the swap modal, on the network, assets and amount given; `onSuccess` hears the swap land. */
  openSwapModal: (options?: SwapModalOptions) => void;
  /** Opens the modal that moves USDC between the user's wallets on different networks (mainnet), on the direction and amount given; `onSuccess` hears the USDC arrive. */
  openBridgeModal: (options?: BridgeModalOptions) => void;
  // earn (yield vaults / lending)
  /**
   * The yield providers this app exposes to end-users (empty = Earn disabled,
   * hide Earn UI). Mirrors {@link PollarClient.getEarnProviders}.
   */
  getEarnProviders: () => Promise<EarnProviderId[]>;
  /**
   * The vaults (DeFindex) or pools (Blend) a provider exposes, with live APY.
   * Mirrors {@link PollarClient.getEarnOpportunities}.
   */
  getEarnOpportunities: (provider: EarnProviderId) => Promise<EarnOpportunity[]>;
  /**
   * The connected wallet's position (balance + APY) in a vault/pool. Read-only.
   * Mirrors {@link PollarClient.getEarnPosition}.
   */
  getEarnPosition: (params: EarnPositionParams) => Promise<EarnPosition>;
  /**
   * Deposit into a vault/pool (asset amount). Drives the transaction state
   * machine. Mirrors {@link PollarClient.earnDeposit}.
   */
  earnDeposit: (params: EarnTxParams) => Promise<SubmitOutcome>;
  /**
   * Withdraw from a vault/pool (amount in the position `withdrawUnit`). Mirrors
   * {@link PollarClient.earnWithdraw}.
   */
  earnWithdraw: (params: EarnTxParams) => Promise<SubmitOutcome>;
  /** The Earn providers on Solana (empty = no Earn there). Mirrors {@link PollarClient.getSolanaEarnProviders}. */
  getSolanaEarnProviders: () => Promise<SolanaEarnProviderId[]>;
  /** The Solana opportunities, APY after fees. Mirrors {@link PollarClient.getSolanaEarnOpportunities}. */
  getSolanaEarnOpportunities: () => Promise<SolanaEarnOpportunity[]>;
  /** The user's position in a Solana opportunity. Mirrors {@link PollarClient.getSolanaEarnPosition}. */
  getSolanaEarnPosition: (opportunity: string) => Promise<SolanaEarnPosition>;
  /** Deposit into a Solana opportunity. Mirrors {@link PollarClient.earnSolanaDeposit}. */
  earnSolanaDeposit: (params: SolanaEarnTxParams) => Promise<SubmitOutcome>;
  /** Withdraw from a Solana opportunity. Mirrors {@link PollarClient.earnSolanaWithdraw}. */
  earnSolanaWithdraw: (params: SolanaEarnTxParams) => Promise<SubmitOutcome>;
  /** Open the Earn modal. */
  /** Opens the earn modal, on the provider, opportunity, tab and amount given; `onSuccess` hears the transaction land. */
  openEarnModal: (options?: EarnModalOptions) => void;
  // cards
  /**
   * Open the Cards modal: sign-up, identity verification, issuing, the card
   * itself and its activity. The card calls live on {@link PollarClient}
   * (`getCardProviders`, `issueCard`, `revealCardSecrets`, ...).
   */
  /** Opens the card modal, on its funding panel when asked; `onFunded` hears each funding sent. */
  openCardModal: (options?: CardModalOptions) => void;
  // distribution
  openDistributionRulesModal: () => void;
  // adapters
  adapters?: PollarAdapters;
}

const PollarContext = createContext<PollarContextValue | null>(null);

interface PollarProviderProps {
  /**
   * Either a pre-built `PollarClient` instance (useful for testing or for
   * reusing the same client outside React) or a `PollarClientConfig` that the
   * provider will use to construct one on mount.
   *
   * The client is locked at first render: changing this prop afterwards is
   * ignored. To swap clients, unmount and remount the provider.
   *
   * Either form gets the web passkey ceremony installed (a pre-built instance
   * is filled in via `setPasskeyDefaults`), so the passkey sign-in works
   * without the consumer wiring WebAuthn. A ceremony you configured yourself is
   * always kept.
   */
  client: PollarClient | PollarClientConfig;
  /**
   * Language of the modals, a BCP 47 tag such as `'es'` or `'pt-BR'`: typically
   * the app's current language. Unlike `client`, it is followed on every render,
   * so open modals switch when it changes. It wins over the client's `locale`; a
   * language pinned in the dashboard wins over it, and a tag the modals have no
   * translation for is skipped.
   */
  language?: string | undefined;
  /**
   * Local REPLACEMENT for the `/applications/config` response, not a patch over
   * it. Passing anything at all skips the remote fetch entirely; what you pass
   * is used verbatim and is never merged with the server's answer, so there is
   * no "fill in the fields I left out".
   *
   * `styles` may be partial (every field in it is optional), but `application`
   * may not: `name`, `network` and `chains` are all required by the type. If you
   * bypass the type anyway (plain JS, or a cast), each missing field lands on a
   * default scattered across the components rather than on anything central:
   *
   *   chains       absent -> the chain order/filter falls back to the order the
   *                         session listed the user's wallets in (see useChains)
   *   name         absent -> 'Pollar'
   *   theme        absent -> 'light'
   *   accentColor  absent -> '#005DB4'
   *   emailEnabled, providers, embeddedWallets, passkeyLogin
   *                absent -> false. NOTE: that means EVERY login method is off
   *                         and the login modal renders with no way in.
   *
   * Leave this `undefined` to have the SDK fetch `/applications/config` on
   * mount, which is also what keeps branding, login methods and chains current:
   * that fetch re-runs on every mount, so dashboard changes land on the next
   * page load. Supplying this prop opts out of that too.
   */
  appConfig?: PollarConfig;
  adapters?: PollarAdapters;
  /**
   * Notified when persistent storage silently degrades to in-memory mode
   * (Safari private browsing quota errors, sandboxed iframes, etc.). Use this
   * to surface a UI hint that the session won't survive a reload, log to
   * telemetry, or fall back to a different storage strategy.
   *
   * Fires at most once per client; a late subscriber gets the latched state
   * replayed on subscribe.
   */
  onStorageDegrade?: OnStorageDegrade;
  children: ReactNode;
}

/**
 * Clients built in a render that has not committed yet.
 *
 * The provider builds its client in a `useState` initializer, and React can run
 * that initializer and throw the result away: StrictMode double-invokes it in
 * development, and a child that suspends under a Suspense boundary above the
 * provider's parent discards the whole first render, then renders again from
 * scratch with a new props object. A client is live from its constructor (a
 * cross-tab `storage` listener, a refresh loop, a session resume), and only the
 * client React keeps is ever torn down by the provider, so every discarded
 * render used to leave a second live client on the same API key: two clients
 * share a session row and a DPoP keypair, which is the configuration
 * `@pollar/core`'s session teardown has to defend against.
 *
 * So a client waits here until a mount effect claims it, and a later
 * initializer whose config is the same takes the waiting one. "The same" is by
 * content, not identity: `client={{ apiKey }}` is a new object on every render.
 * One never claimed (the user left while the tree was suspended) is destroyed
 * after {@link UNCLAIMED_CLIENT_TTL_MS}.
 */
const pendingClients: Array<{ client: PollarClient; config: PollarClientConfig; expire: ReturnType<typeof setTimeout> }> = [];
/** Destroyed unclaimed: a render that commits later than that builds another. */
const expiredClients = new WeakSet<PollarClient>();
/** How many mounted providers hold each client they built, so two that share one do not destroy it under each other. */
const clientHolders = new WeakMap<PollarClient, number>();
const UNCLAIMED_CLIENT_TTL_MS = 5_000;

function isPlainData(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return typeof value !== 'function';
  if (Array.isArray(value)) return value.every(isPlainData);
  const proto: unknown = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && Object.values(value).every(isPlainData);
}

/**
 * Whether two configs describe the same client: the same fields, each either
 * the same reference or equal plain data. A storage, a key manager, a logger, a
 * `fetch` or a wallet adapter of its own makes a different client, so those
 * compare by reference.
 */
function sameClientConfig(a: PollarClientConfig, b: PollarClientConfig): boolean {
  if (a === b) return true;
  const left = a as unknown as Record<string, unknown>;
  const right = b as unknown as Record<string, unknown>;
  const keys = Object.keys(left).filter((key) => left[key] !== undefined);
  if (keys.length !== Object.keys(right).filter((key) => right[key] !== undefined).length) return false;
  return keys.every((key) => {
    const x = left[key];
    const y = right[key];
    return Object.is(x, y) || (isPlainData(x) && isPlainData(y) && JSON.stringify(x) === JSON.stringify(y));
  });
}

function buildClient(config: PollarClientConfig): PollarClient {
  const waiting = pendingClients.find((entry) => sameClientConfig(entry.config, config));
  if (waiting) return waiting.client;
  // The browser passkey ceremonies are the default; a ceremony the consumer passes wins.
  const client = new PollarClient({
    ...config,
    passkey: config.passkey ?? browserPasskeyCeremony,
    passkeySign: config.passkeySign ?? browserPasskeySigner,
    recoveryPasskey: config.recoveryPasskey ?? browserRecoveryPasskey,
  });
  // A server render never mounts: nothing would claim the client, and the client holds nothing there.
  if (typeof window === 'undefined') return client;
  const expire = setTimeout(() => {
    const at = pendingClients.findIndex((entry) => entry.client === client);
    if (at >= 0) pendingClients.splice(at, 1);
    expiredClients.add(client);
    client.destroy();
  }, UNCLAIMED_CLIENT_TTL_MS);
  pendingClients.push({ client, config, expire });
  return client;
}

/** Takes the client out of the waiting list for a mounted provider. False when it was destroyed unclaimed. */
function claimClient(client: PollarClient): boolean {
  if (expiredClients.has(client)) return false;
  const at = pendingClients.findIndex((entry) => entry.client === client);
  if (at >= 0) {
    clearTimeout(pendingClients[at]!.expire);
    pendingClients.splice(at, 1);
  }
  clientHolders.set(client, (clientHolders.get(client) ?? 0) + 1);
  return true;
}

function releaseClient(client: PollarClient): void {
  const holders = (clientHolders.get(client) ?? 1) - 1;
  if (holders > 0) {
    clientHolders.set(client, holders);
    return;
  }
  clientHolders.delete(client);
  client.destroy();
}

export function PollarProvider({
  client,
  language,
  appConfig: appConfigProp,
  adapters,
  onStorageDegrade,
  children,
}: PollarProviderProps) {
  // Inject the browser passkey ceremony so `loginWithPasskey()` /
  // `signUpWithPasskey()` work out of the box on web, whichever way the client
  // arrives: built here from a config, or handed over ready-made (a consumer
  // singleton shared with non-React code). The consumer can override it (e.g. a
  // React Native native provider) via `client.passkey`; `??` keeps an explicit
  // ceremony winning while an absent/undefined one still gets the default.
  const [pollarClient, setPollarClient] = useState<PollarClient>(() => {
    if (isPollarClient(client)) {
      client.setPasskeyDefaults({
        passkey: browserPasskeyCeremony,
        passkeySign: browserPasskeySigner,
        recoveryPasskey: browserRecoveryPasskey,
      });
      return client;
    }
    return buildClient(client);
  });
  // Only a client WE constructed is ours to tear down on unmount; a client the
  // consumer passed in is theirs to manage. Captured once (the useState
  // initializer above made the same decision).
  const ownsClientRef = useRef(!isPollarClient(client));
  const destroyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The config this provider built from: `client` is locked at the first render. */
  const builtFromConfigRef = useRef<PollarClientConfig | null>(isPollarClient(client) ? null : client);

  // Tear down the client on a real unmount so its cross-tab storage listener,
  // refresh timer, and live-client registry entry don't leak - matters when the
  // provider is keyed (e.g. `key={apiKey}`) and remounts on network change.
  useEffect(() => {
    if (!ownsClientRef.current) return;
    if (destroyTimerRef.current) {
      // This mount is live again - cancel the teardown scheduled by a prior
      // (StrictMode dev) unmount before it can destroy the client we still use.
      clearTimeout(destroyTimerRef.current);
      destroyTimerRef.current = null;
    } else if (!claimClient(pollarClient)) {
      // The render that built this client committed after the client was given
      // up as unclaimed and destroyed (a tree kept hidden, a commit held back).
      if (builtFromConfigRef.current) setPollarClient(buildClient(builtFromConfigRef.current));
      return;
    }
    return () => {
      // Defer to a macrotask: React StrictMode unmounts then synchronously
      // remounts in dev, and the remount's effect (above) cancels this before it
      // runs. On a real unmount nothing re-mounts to cancel it, so it fires.
      destroyTimerRef.current = setTimeout(() => {
        destroyTimerRef.current = null;
        releaseClient(pollarClient);
      }, 0);
    };
  }, [pollarClient]);
  const [networkState, setNetworkState] = useState<NetworkState>(() => pollarClient.getNetworkState());
  const [sessionState, setSessionState] = useState<PollarPersistedSession | null>(null);
  // `true` once the server has confirmed the restored session (via login,
  // refresh, or `/auth/session/resume`). Use it to gate sensitive actions
  // while a cold-start session is still optimistic.
  const [verified, setVerified] = useState(false);
  const [transaction, setTransaction] = useState<TransactionState>({ step: 'idle' });
  const [txHistory, setTxHistory] = useState<TxHistoryState>({ step: 'idle' });
  const [sessions, setSessions] = useState<SessionsState>({ step: 'idle' });
  const [cosign, setCosign] = useState<CosignState>({ pending: [] });
  const [confirmations, setConfirmations] = useState<PendingConfirmation[]>([]);
  const firstConfirmation = confirmations[0] ?? null;
  const [confirmationHosts, setConfirmationHosts] = useState(0);
  const registerConfirmationHost = useCallback(() => {
    setConfirmationHosts((n) => n + 1);
    return () => setConfirmationHosts((n) => n - 1);
  }, []);
  const [walletBalance, setWalletBalance] = useState<WalletBalanceState>({ step: 'idle' });
  const [enabledAssets, setEnabledAssets] = useState<EnabledAssetsState>({ step: 'idle' });
  const [resolvedConfig, setResolvedConfig] = useState<PollarConfig>(() => appConfigProp ?? DEFAULT_APP_CONFIG);
  const [configStatus, setConfigStatus] = useState<'loading' | 'ready' | 'error'>(
    appConfigProp !== undefined ? 'ready' : 'loading',
  );
  const [configRetry, setConfigRetry] = useState(0);
  const retryConfig = useCallback(() => setConfigRetry((n) => n + 1), []);

  // A locally-passed `appConfig` is tracked by CONTENT, not by identity. A
  // consumer writing `appConfig={{ ... }}` inline hands us a new object on every
  // render, so keying the config effect on the object itself would re-run it,
  // set state with a fresh reference, re-render, and never settle. The
  // serialized form only changes when the config really changes, and
  // `PollarConfig` is a plain JSON response shape, so it serializes losslessly.
  const appConfigKey = appConfigProp === undefined ? '' : JSON.stringify(appConfigProp);
  // The effect reads the prop through this ref so it does not have to key on it.
  const appConfigPropRef = useRef(appConfigProp);
  appConfigPropRef.current = appConfigProp;

  useEffect(() => {
    return pollarClient.onTransactionStateChange(setTransaction);
  }, [pollarClient]);

  useEffect(() => {
    return pollarClient.onTxHistoryStateChange(setTxHistory);
  }, [pollarClient]);

  useEffect(() => {
    return pollarClient.onCosignStateChange(setCosign);
  }, [pollarClient]);

  useEffect(() => {
    return pollarClient.onConfirmationRequest(setConfirmations);
  }, [pollarClient]);

  useEffect(() => {
    return pollarClient.onSessionsStateChange(setSessions);
  }, [pollarClient]);

  useEffect(() => {
    return pollarClient.onWalletBalanceStateChange(setWalletBalance);
  }, [pollarClient]);

  useEffect(() => {
    return pollarClient.onEnabledAssetsStateChange(setEnabledAssets);
  }, [pollarClient]);

  useEffect(() => {
    return pollarClient.onNetworkStateChange((state) => {
      setNetworkState(state);
    });
  }, [pollarClient]);

  useEffect(() => {
    if (!onStorageDegrade) return;
    return pollarClient.onStorageDegrade(onStorageDegrade);
  }, [pollarClient, onStorageDegrade]);

  useEffect(() => {
    return pollarClient.onAuthStateChange((authState) => {
      if (authState.step === 'authenticated') {
        setSessionState((prev) => (sessionsEqual(prev, authState.session) ? prev : authState.session));
        // The session object is identical between the optimistic restore and
        // the post-resume confirmation, so `verified` is tracked separately -
        // otherwise the sessionsEqual short-circuit would swallow the flip.
        setVerified(authState.verified);
      } else if (authState.step === 'idle') {
        setSessionState(null);
        setVerified(false);
      }
    });
  }, [pollarClient]);

  // Auto-login for interactive adapters (e.g. Privy). When the adapter's
  // provider authenticates *outside* the sub-modal flow - after an OAuth redirect
  // (the page reloaded, so the sub-modal promise is gone) or a persisted provider
  // session on load - and Pollar has no session yet, trigger `login({ provider })`
  // so `connect()` + SEP-10 run. Read the session through a ref so the
  // subscription is set up once and never re-subscribes on session changes.
  const sessionRef = useRef(sessionState);
  sessionRef.current = sessionState;
  useEffect(() => {
    const unsubscribes: Array<() => void> = [];
    for (const { id } of pollarClient.listWalletAdapters()) {
      const adapter = pollarClient.getWalletAdapter(id);
      if (!isInteractiveAuthAdapter(adapter) || !adapter.onProviderAuthChange) continue;
      let triggered = false;
      unsubscribes.push(
        adapter.onProviderAuthChange((state) => {
          // Reset on sign-out so a later re-auth can trigger again (rising edge).
          if (!state.authenticated || !state.address) {
            triggered = false;
            return;
          }
          if (triggered || sessionRef.current) return;
          triggered = true;
          pollarClient.login({ provider: id } as PollarLoginOptions);
        }),
      );
    }
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, [pollarClient]);

  // Route the modal error boundary's logs through the client's level-gated
  // logger (it's a class component that can't read context directly).
  useEffect(() => {
    setModalErrorLogger(pollarClient.getLogger());
  }, [pollarClient]);

  useEffect(() => {
    // PRESENCE of `appConfig` is the opt-out, not its contents: any value at all
    // means the consumer owns the config, so the remote fetch never runs and
    // what they passed is used as-is. It is 'ready' immediately because there is
    // nothing to wait for. It is also re-applied here, not only seeded in the
    // initial state, so a consumer that swaps the config after mount is not left
    // with the value from the first render.
    //
    // Otherwise this runs on every mount, which is what keeps branding, login
    // methods and chains current: a change in the dashboard lands on the next
    // page load with no re-login.
    const localConfig = appConfigPropRef.current;
    if (localConfig !== undefined) {
      // Same fallback as the initial state above, so a JS consumer passing an
      // explicit null still lands on the default config instead of a null one.
      setResolvedConfig(localConfig ?? DEFAULT_APP_CONFIG);
      setConfigStatus('ready');
      return;
    }
    let cancelled = false;
    setConfigStatus('loading');
    pollarClient
      .getAppConfig()
      .then((fetched) => {
        if (cancelled) return;
        if (!fetched) {
          setConfigStatus('error');
          return;
        }
        setResolvedConfig(fetched as PollarConfig);
        setConfigStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        pollarClient.getLogger().error('[PollarProvider] getAppConfig failed', err);
        setConfigStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [pollarClient, appConfigKey, configRetry]);

  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [transactionModalOpen, setTransactionModalOpen] = useState(false);
  const [kycModalOpen, setKycModalOpen] = useState(false);
  const [kycModalOptions, setKycModalOptions] = useState<{
    corridorId?: string;
    providerId?: string;
    country?: string;
    level?: 'basic' | 'intermediate' | 'enhanced';
    onApproved?: () => void;
  }>({});
  const [rampModalOpen, setRampModalOpen] = useState(false);
  const [rampSeed, seedRamp] = useModalOptions<RampModalOptions>();
  const [receiveSeed, seedReceive] = useModalOptions<ReceiveModalOptions>();
  const [txHistorySeed, seedTxHistory] = useModalOptions<TxHistoryModalOptions>();
  // The transaction modals remount on every opening already; these carry what each opened on.
  const [sendModalOptions, setSendModalOptions] = useState<SendModalOptions | undefined>(undefined);
  const [swapModalOptions, setSwapModalOptions] = useState<SwapModalOptions | undefined>(undefined);
  const [earnModalOptions, setEarnModalOptions] = useState<EarnModalOptions | undefined>(undefined);
  const [cardModalOptions, setCardModalOptions] = useState<CardModalOptions | undefined>(undefined);
  const [txHistoryModalOpen, setTxHistoryModalOpen] = useState(false);
  const [walletBalanceModalOpen, setWalletBalanceModalOpen] = useState(false);
  const [enabledAssetsModalOpen, setEnabledAssetsModalOpen] = useState(false);
  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [earnModalOpen, setEarnModalOpen] = useState(false);
  // Bumped every time a tx-driving modal opens, used as its `key` so a re-open
  // remounts it (local `step` back to the form) even when it was already open on
  // a terminal "Done!"/error screen. Paired with `resetTransactionState()`.
  const [sendModalKey, setSendModalKey] = useState(0);
  const [swapModalKey, setSwapModalKey] = useState(0);
  const [bridgeModalOpen, setBridgeModalOpen] = useState(false);
  const [bridgeModalKey, setBridgeModalKey] = useState(0);
  const [bridgeModalOptions, setBridgeModalOptions] = useState<BridgeModalOptions | undefined>(undefined);
  const [earnModalKey, setEarnModalKey] = useState(0);
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardModalKey, setCardModalKey] = useState(0);
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [sessionsModalOpen, setSessionsModalOpen] = useState(false);
  const [signInMethodsModalOpen, setSignInMethodsModalOpen] = useState(false);
  const [cosignModalOpen, setCosignModalOpen] = useState(false);
  const [cosignNextStep, setCosignNextStep] = useState<string | null>(null);
  const [cosignHosts, setCosignHosts] = useState(0);
  const registerCosignHost = useCallback(() => {
    setCosignHosts((n) => n + 1);
    return () => setCosignHosts((n) => n - 1);
  }, []);
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false);
  // A signing call that came back pending needs the user's vote now; open the
  // prompt the moment a new request appears, never when one merely resolves.
  const cosignPendingCount = useRef(0);
  useEffect(() => {
    if (cosign.pending.length > cosignPendingCount.current && cosignHosts === 0) setCosignModalOpen(true);
    cosignPendingCount.current = cosign.pending.length;
  }, [cosign.pending.length, cosignHosts]);
  // A co-signed signature this device cannot vote on: the recovery modal is
  // where it gets added (another device, a passkey or the email).
  useEffect(() => pollarClient.onCosignDeviceNotEnrolled(() => setRecoveryModalOpen(true)), [pollarClient]);
  useEffect(() => pollarClient.onWalletRecoveryRequired(() => setRecoveryModalOpen(true)), [pollarClient]);
  useEffect(() => pollarClient.onPasskeySetupRequired(() => setSignInMethodsModalOpen(true)), [pollarClient]);
  const [distributionRulesModalOpen, setDistributionRulesModalOpen] = useState(false);

  // When the session ends (logout, revoked, ended in another tab) every modal that
  // acts on it closes, so none keeps the previous user's data on screen; reopening
  // loads from scratch. Losing the network does not end the session (core keeps it
  // and retries), so this never fires offline. The login modal stays.
  useEffect(
    () =>
      pollarClient.onAuthStateChange((authState) => {
        if (authState.step !== 'idle') return;
        setTransactionModalOpen(false);
        setKycModalOpen(false);
        setRampModalOpen(false);
        setTxHistoryModalOpen(false);
        setWalletBalanceModalOpen(false);
        setEnabledAssetsModalOpen(false);
        setSendModalOpen(false);
        setSwapModalOpen(false);
        setBridgeModalOpen(false);
        setEarnModalOpen(false);
        setCardModalOpen(false);
        setReceiveModalOpen(false);
        setSessionsModalOpen(false);
        setSignInMethodsModalOpen(false);
        setCosignModalOpen(false);
        setRecoveryModalOpen(false);
        setDistributionRulesModalOpen(false);
      }),
    [pollarClient],
  );

  // PII (incl. providers.wallet.address) lives on `client.getUserProfile()`, not on the
  // persisted session. For every wallet type, `wallet.address` holds the on-chain
  // address we care about.
  const walletAddress = sessionState?.wallet?.address || '';
  // A scalar dependency for the context memo below, for the same reason
  // `walletAddress` is one: the memo reads the wallet through
  // `pollarClient.getWallet()`, so it only recomputes when something in its
  // dependency list moves. Without this, a wallet going from CREATING to READY
  // updates the session and re-renders nothing.
  const walletProvisioning = `${sessionState?.wallet?.provisioning ?? ''}:${sessionState?.wallet?.unfunded ? 'unfunded' : ''}`;
  const walletsKey = walletsSignature(sessionState);
  // Signed in is having a session: a user of an app that creates wallets on
  // demand is authenticated before they have an address.
  const hasSession = sessionState !== null;
  const getClient = useCallback(() => pollarClient, [pollarClient]);

  // The recovery state of a co-signed or self-custody wallet, read once a session exists and
  // again when the wallet changes, so a locked wallet says so before the user
  // tries to send. A user without a co-signed or self-custody wallet reads `required: false`.
  const [recovery, setRecovery] = useState<RecoveryState | null>(null);
  const [recoveryTick, setRecoveryTick] = useState(0);
  const refreshRecovery = useCallback(() => setRecoveryTick((t) => t + 1), []);
  useEffect(() => {
    if (!hasSession) {
      setRecovery(null);
      return;
    }
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    pollarClient.cosign.recovery
      .status()
      .then((next) => {
        if (!cancelled) setRecovery(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // A rate limit or a lost answer says nothing about the wallet: keep what
        // was read before and read again shortly.
        if (isTransientFailure(err)) retry = setTimeout(() => setRecoveryTick((t) => t + 1), 5_000 + Math.random() * 5_000);
        else setRecovery(null);
      });
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
  }, [pollarClient, hasSession, walletAddress, recoveryTick]);
  const recoveryLocked = !!recovery && recovery.required && !recovery.configured;

  const [signIn, setSignIn] = useState<SignInMethodsState | null>(null);
  useEffect(() => pollarClient.onSignInMethodsChange(setSignIn), [pollarClient]);
  const passkeySigning = signIn?.passkeySigning ?? null;
  // On mainnet: losing that one passkey would leave no way to sign in, whatever recovers the wallet.
  const passkeyOnlySignIn =
    signIn?.methods.length === 1 &&
    signIn.methods[0]?.provider === 'passkey' &&
    networkState.step === 'connected' &&
    networkState.network === 'mainnet';
  useEffect(() => {
    if (hasSession) void pollarClient.getSignInMethods().then(setSignIn);
  }, [pollarClient, hasSession]);

  // A wallet without a way back in is opened its recovery methods once per
  // session, at sign-in, before it is asked to hold funds: the user adds one
  // in the same step instead of finding out when a send is refused.
  // Kept by session: a sign-in from another tab replaces the session with no sign-out in between.
  const recoveryPrompted = useRef<string | null>(null);
  const promptSession = sessionState?.clientSessionId ?? null;
  useEffect(() => {
    if (!promptSession) {
      recoveryPrompted.current = null;
      return;
    }
    if (recoveryLocked && recoveryPrompted.current !== promptSession) {
      recoveryPrompted.current = promptSession;
      setRecoveryModalOpen(true);
    }
  }, [promptSession, recoveryLocked]);

  const [custodyMigration, setCustodyMigration] = useState<CustodyMigrationState | null>(null);
  const [custodyMigrationTick, setCustodyMigrationTick] = useState(0);
  const refreshCustodyMigration = useCallback(() => setCustodyMigrationTick((t) => t + 1), []);
  // A wallet blocked by something pending lets the user carry on; the move is asked again next session.
  const [custodyMigrationLater, setCustodyMigrationLater] = useState(false);
  useEffect(() => {
    if (!hasSession) {
      setCustodyMigration(null);
      setCustodyMigrationLater(false);
      return;
    }
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    pollarClient.cosign
      .custodyMigration()
      .then((next) => {
        if (!cancelled) setCustodyMigration(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // A rate limit or a lost answer says nothing about the wallet: keep what
        // was read before and read again shortly.
        if (isTransientFailure(err))
          retry = setTimeout(() => setCustodyMigrationTick((t) => t + 1), 5_000 + Math.random() * 5_000);
        else setCustodyMigration(null);
      });
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
  }, [pollarClient, hasSession, walletAddress, custodyMigrationTick]);
  // refreshBalance resolves the own wallet server-side from the session;
  // walletAddress stays in deps so the callback re-binds when the wallet changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- walletAddress is an intentional re-bind trigger, not read in the body
  const refreshWalletBalance = useCallback(() => pollarClient.refreshBalance(), [pollarClient, walletAddress]);
  // refreshAssets resolves the own wallet server-side from the session;
  // walletAddress stays in deps so the callback re-binds when the wallet changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- walletAddress is an intentional re-bind trigger, not read in the body
  const refreshAssets = useCallback(() => pollarClient.refreshAssets(), [pollarClient, walletAddress]);

  // Bound once per client: a modal that loads on one of these must not reload whenever the session refreshes.
  const clientMethods = useMemo<
    Pick<
      PollarContextValue,
      | 'createWallet'
      | 'login'
      | 'logout'
      | 'buildTx'
      | 'signAndSubmitTx'
      | 'signTx'
      | 'submitTx'
      | 'buildAndSignAndSubmitTx'
      | 'runTx'
      | 'sendPayment'
      | 'setTrustline'
      | 'getSwapConfig'
      | 'getSwapTokens'
      | 'getSwapQuote'
      | 'swap'
      | 'getSolanaSwapConfig'
      | 'getSolanaSwapQuote'
      | 'swapSolana'
      | 'getSolanaSwapOptions'
      | 'getSwapStatus'
      | 'getEarnProviders'
      | 'getEarnOpportunities'
      | 'getEarnPosition'
      | 'earnDeposit'
      | 'earnWithdraw'
      | 'getSolanaEarnProviders'
      | 'getSolanaEarnOpportunities'
      | 'getSolanaEarnPosition'
      | 'earnSolanaDeposit'
      | 'earnSolanaWithdraw'
      | 'setNetwork'
    >
  >(
    () => ({
      createWallet: (options?: { custody?: CosignCustody }) => pollarClient.createWallet(options),
      login: (options: PollarLoginOptions) => pollarClient.login(options),
      logout: () => pollarClient.logout(),
      buildTx: (operation, params, options) => pollarClient.buildTx(operation, params, options),
      signAndSubmitTx: (unsignedXdr?: string) => pollarClient.signAndSubmitTx(unsignedXdr),
      signTx: (unsignedXdr: string, options?: { skipSponsorship?: boolean }) => pollarClient.signTx(unsignedXdr, options),
      submitTx: (signedXdr: string) => pollarClient.submitTx(signedXdr),
      buildAndSignAndSubmitTx: (operation, params, options, submit) =>
        pollarClient.buildAndSignAndSubmitTx(operation, params, options, submit),
      runTx: (operation, params, options, submit) => pollarClient.runTx(operation, params, options, submit),
      sendPayment: (params) => pollarClient.sendPayment(params),
      setTrustline: (asset, opts) => pollarClient.setTrustline(asset, opts),
      getSwapConfig: () => pollarClient.getSwapConfig(),
      getSwapTokens: () => pollarClient.getSwapTokens(),
      getSwapQuote: (params) => pollarClient.getSwapQuote(params),
      swap: (quote, opts) => pollarClient.swap(quote, opts),
      getSolanaSwapConfig: () => pollarClient.getSolanaSwapConfig(),
      getSolanaSwapQuote: (params) => pollarClient.getSolanaSwapQuote(params),
      swapSolana: (quote, opts) => pollarClient.swapSolana(quote, opts),
      getSolanaSwapOptions: () => pollarClient.getSolanaSwapOptions(),
      getSwapStatus: (idempotencyKey) => pollarClient.getSwapStatus(idempotencyKey),
      getEarnProviders: () => pollarClient.getEarnProviders(),
      getEarnOpportunities: (provider) => pollarClient.getEarnOpportunities(provider).then(remembered),
      getEarnPosition: (params) => pollarClient.getEarnPosition(params),
      earnDeposit: (params) => pollarClient.earnDeposit(params),
      earnWithdraw: (params) => pollarClient.earnWithdraw(params),
      getSolanaEarnProviders: () => pollarClient.getSolanaEarnProviders(),
      getSolanaEarnOpportunities: () => pollarClient.getSolanaEarnOpportunities().then(remembered),
      getSolanaEarnPosition: (opportunity) => pollarClient.getSolanaEarnPosition(opportunity),
      earnSolanaDeposit: (params) => pollarClient.earnSolanaDeposit(params),
      earnSolanaWithdraw: (params) => pollarClient.earnSolanaWithdraw(params),
      setNetwork: (network: StellarNetwork) => pollarClient.setNetwork(network),
    }),
    [pollarClient],
  );

  const contextValue: PollarContextValue = useMemo(() => {
    const styles: PollarStyles = resolvedConfig.styles ?? {};
    return {
      ...clientMethods,
      // session
      wallet: pollarClient.getWallet(),
      // The app's own chains: a rail wallet is a ramp's, not a chain to offer.
      wallets: pollarClient.getWallets().filter((w) => !w.rail),
      isAuthenticated: hasSession,
      hasWallet: pollarClient.hasWallet(),
      verified,
      // client
      getClient,
      // auth
      openLoginModal: () => setLoginModalOpen(true),
      // transactions
      tx: transaction,
      openTxModal: () => setTransactionModalOpen(true),
      // tx history
      txHistory,
      openTxHistoryModal: (options?: TxHistoryModalOptions) => {
        seedTxHistory(options);
        setTxHistoryModalOpen(true);
      },
      // wallet balance
      walletBalance,
      refreshWalletBalance,
      openWalletBalanceModal: () => setWalletBalanceModalOpen(true),
      // enabled assets
      enabledAssets,
      refreshAssets,
      openEnabledAssetsModal: () => setEnabledAssetsModalOpen(true),
      // send / receive
      openSendModal: (options?: SendModalOptions) => {
        setSendModalOptions(options);
        pollarClient.resetTransactionState();
        setSendModalKey((k) => k + 1);
        setSendModalOpen(true);
      },
      openReceiveModal: (options?: ReceiveModalOptions) => {
        seedReceive(options);
        setReceiveModalOpen(true);
      },
      // swap
      openSwapModal: (options?: SwapModalOptions) => {
        setSwapModalOptions(options);
        pollarClient.resetTransactionState();
        setSwapModalKey((k) => k + 1);
        setSwapModalOpen(true);
      },
      openBridgeModal: (options?: BridgeModalOptions) => {
        setBridgeModalOptions(options);
        setBridgeModalKey((k) => k + 1);
        setBridgeModalOpen(true);
      },
      // earn
      openEarnModal: (options?: EarnModalOptions) => {
        setEarnModalOptions(options);
        pollarClient.resetTransactionState();
        setEarnModalKey((k) => k + 1);
        setEarnModalOpen(true);
      },
      // cards
      openCardModal: (options?: CardModalOptions) => {
        setCardModalOptions(options);
        setCardModalKey((k) => k + 1);
        setCardModalOpen(true);
      },
      // sessions
      sessions,
      openSessionsModal: () => setSessionsModalOpen(true),
      openSignInMethodsModal: () => setSignInMethodsModalOpen(true),
      // cosign
      cosign,
      openCosignModal: () => setCosignModalOpen(true),
      setCosignNextStep,
      recovery,
      recoveryLocked,
      passkeySigning,
      passkeyOnlySignIn,
      refreshRecovery,
      openRecoveryModal: () => setRecoveryModalOpen(true),
      custodyMigration,
      refreshCustodyMigration,
      confirmations,
      registerConfirmationHost,
      registerCosignHost,
      // distribution
      openDistributionRulesModal: () => setDistributionRulesModalOpen(true),
      // network
      network: networkState.step === 'connected' ? networkState.network : 'testnet',
      // kyc
      openKycModal: (options = {}) => {
        setKycModalOptions(options);
        setKycModalOpen(true);
      },
      // ramp
      openRampModal: (options?: RampModalOptions) => {
        seedRamp(options);
        setRampModalOpen(true);
      },
      // config
      appConfig: resolvedConfig,
      styles,
      configStatus,
      retryConfig,
      adapters,
    } as PollarContextValue;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- walletProvisioning and walletsKey are intentional recompute triggers, not read in the body
  }, [
    clientMethods,
    walletAddress,
    walletProvisioning,
    walletsKey,
    recovery,
    recoveryLocked,
    passkeySigning,
    passkeyOnlySignIn,
    refreshRecovery,
    custodyMigration,
    refreshCustodyMigration,
    hasSession,
    verified,
    pollarClient,
    getClient,
    transaction,
    txHistory,
    sessions,
    cosign,
    confirmations,
    registerConfirmationHost,
    registerCosignHost,
    walletBalance,
    refreshWalletBalance,
    enabledAssets,
    refreshAssets,
    networkState,
    resolvedConfig,
    configStatus,
    retryConfig,
    adapters,
  ]);

  const modalLanguage = useProviderLanguage(pollarClient, contextValue.styles?.language, language);

  return (
    <PollarContext.Provider value={contextValue}>
      <ModalLanguageContext.Provider value={modalLanguage}>
        {children}
        {loginModalOpen && (
          <ModalErrorBoundary onClose={() => setLoginModalOpen(false)}>
            <LoginModal onClose={() => setLoginModalOpen(false)} />
          </ModalErrorBoundary>
        )}
        {transactionModalOpen && (
          <ModalErrorBoundary onClose={() => setTransactionModalOpen(false)}>
            <TransactionModal onClose={() => setTransactionModalOpen(false)} />
          </ModalErrorBoundary>
        )}
        {kycModalOpen && (
          <ModalErrorBoundary onClose={() => setKycModalOpen(false)}>
            {kycModalOptions.corridorId === undefined && kycModalOptions.providerId === undefined ? (
              // The app's own KYC: its configured steps, in order.
              <AppKycFlow
                onClose={() => setKycModalOpen(false)}
                {...(kycModalOptions.country !== undefined && { country: kycModalOptions.country })}
                {...(kycModalOptions.level !== undefined && { level: kycModalOptions.level })}
                {...(kycModalOptions.onApproved !== undefined && { onApproved: kycModalOptions.onApproved })}
              />
            ) : (
              <KycModal
                onClose={() => setKycModalOpen(false)}
                {...(kycModalOptions.country !== undefined && { country: kycModalOptions.country })}
                {...(kycModalOptions.corridorId !== undefined && { corridorId: kycModalOptions.corridorId })}
                {...(kycModalOptions.providerId !== undefined && { providerId: kycModalOptions.providerId })}
                {...(kycModalOptions.level !== undefined && { level: kycModalOptions.level })}
                {...(kycModalOptions.onApproved !== undefined && { onApproved: kycModalOptions.onApproved })}
              />
            )}
          </ModalErrorBoundary>
        )}
        {rampModalOpen && (
          <ModalErrorBoundary key={`ramp:${rampSeed.key}`} onClose={() => setRampModalOpen(false)}>
            <RampWidget onClose={() => setRampModalOpen(false)} initial={rampSeed.options} />
          </ModalErrorBoundary>
        )}
        {txHistoryModalOpen && (
          <ModalErrorBoundary key={`history:${txHistorySeed.key}`} onClose={() => setTxHistoryModalOpen(false)}>
            <TxHistoryModal onClose={() => setTxHistoryModalOpen(false)} initial={txHistorySeed.options} />
          </ModalErrorBoundary>
        )}
        {walletBalanceModalOpen && (
          <ModalErrorBoundary onClose={() => setWalletBalanceModalOpen(false)}>
            <WalletBalanceModal onClose={() => setWalletBalanceModalOpen(false)} />
          </ModalErrorBoundary>
        )}
        {enabledAssetsModalOpen && (
          <ModalErrorBoundary onClose={() => setEnabledAssetsModalOpen(false)}>
            <EnabledAssetsModal onClose={() => setEnabledAssetsModalOpen(false)} />
          </ModalErrorBoundary>
        )}
        {sendModalOpen && (
          <ModalErrorBoundary key={`send:${sendModalKey}`} onClose={() => setSendModalOpen(false)}>
            <SendModal onClose={() => setSendModalOpen(false)} initial={sendModalOptions} />
          </ModalErrorBoundary>
        )}
        {swapModalOpen && (
          <ModalErrorBoundary key={`swap:${swapModalKey}`} onClose={() => setSwapModalOpen(false)}>
            <SwapModal onClose={() => setSwapModalOpen(false)} initial={swapModalOptions} />
          </ModalErrorBoundary>
        )}
        {bridgeModalOpen && (
          <ModalErrorBoundary key={bridgeModalKey} onClose={() => setBridgeModalOpen(false)}>
            <BridgeModal onClose={() => setBridgeModalOpen(false)} initial={bridgeModalOptions} />
          </ModalErrorBoundary>
        )}
        {earnModalOpen && (
          <ModalErrorBoundary key={`earn:${earnModalKey}`} onClose={() => setEarnModalOpen(false)}>
            <EarnModal onClose={() => setEarnModalOpen(false)} initial={earnModalOptions} />
          </ModalErrorBoundary>
        )}
        {cardModalOpen && (
          // Keyed by the wallet too: a different user, or signing in with it open, starts it from scratch.
          <ModalErrorBoundary key={`${cardModalKey}:${walletAddress}`} onClose={() => setCardModalOpen(false)}>
            <CardModal onClose={() => setCardModalOpen(false)} initial={cardModalOptions} />
          </ModalErrorBoundary>
        )}
        {receiveModalOpen && (
          <ModalErrorBoundary key={`receive:${receiveSeed.key}`} onClose={() => setReceiveModalOpen(false)}>
            <ReceiveModal onClose={() => setReceiveModalOpen(false)} initial={receiveSeed.options} />
          </ModalErrorBoundary>
        )}
        {signInMethodsModalOpen && (
          <ModalErrorBoundary onClose={() => setSignInMethodsModalOpen(false)}>
            <SignInMethodsModal onClose={() => setSignInMethodsModalOpen(false)} />
          </ModalErrorBoundary>
        )}
        {sessionsModalOpen && (
          <ModalErrorBoundary onClose={() => setSessionsModalOpen(false)}>
            <SessionsModal onClose={() => setSessionsModalOpen(false)} />
          </ModalErrorBoundary>
        )}
        {cosignModalOpen && cosignHosts === 0 && (
          <ModalErrorBoundary onClose={() => setCosignModalOpen(false)}>
            <CosignModal nextStep={cosignNextStep} onClose={() => setCosignModalOpen(false)} />
          </ModalErrorBoundary>
        )}
        {custodyMigration?.required && !custodyMigrationLater && (
          // A gate that crashed is put aside like "later", so it comes back with the next session instead of never.
          <ModalErrorBoundary onClose={() => setCustodyMigrationLater(true)}>
            <CustodyMigrationModal
              state={custodyMigration}
              onMoved={() => {
                refreshCustodyMigration();
                refreshRecovery();
                setRecoveryModalOpen(true);
              }}
              onLater={() => {
                setCustodyMigrationLater(true);
                refreshCustodyMigration();
                refreshRecovery();
              }}
            />
          </ModalErrorBoundary>
        )}
        {recoveryModalOpen && (
          <ModalErrorBoundary onClose={() => setRecoveryModalOpen(false)}>
            <RecoveryModal
              onClose={() => {
                setRecoveryModalOpen(false);
                // A method added in the modal unlocks what waited on it (a held ramp order).
                refreshRecovery();
              }}
            />
          </ModalErrorBoundary>
        )}
        {firstConfirmation && confirmationHosts === 0 && (
          <ModalErrorBoundary key={firstConfirmation.id} onClose={firstConfirmation.reject}>
            <ConfirmModal confirmation={firstConfirmation} />
          </ModalErrorBoundary>
        )}
        {distributionRulesModalOpen && (
          <ModalErrorBoundary onClose={() => setDistributionRulesModalOpen(false)}>
            <DistributionRulesModal onClose={() => setDistributionRulesModalOpen(false)} />
          </ModalErrorBoundary>
        )}
      </ModalLanguageContext.Provider>
    </PollarContext.Provider>
  );
}

export function usePollar() {
  const ctx = useContext(PollarContext);
  if (!ctx) {
    throw new Error('usePollar must be used inside <PollarProvider>');
  }
  return ctx;
}

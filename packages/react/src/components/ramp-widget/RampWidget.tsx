'use client';

import type {
  PollarLanguage,
  CosignCustody,
  PollarClient,
  RampDirection,
  RampOrder,
  RampQuote,
  RampQuoteRejection,
  RampQuoteRequirement,
  RampRoute,
  RampSigningHandler,
  RampWalletStep,
} from '@pollar/core';
import {
  appUnavailableMessage,
  rampSupportContact,
  assertRampStellarSigner,
  isPollarApiError,
  isPollarNetworkError,
  rampCountries,
  rampNextApproval,
  rampQuoteFields,
  rampRequoteRequest,
  rampTrustlineErrorText,
  serverNow,
  startBackoffPoll,
} from '@pollar/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useWalletAvailable } from '../../useWalletAvailable';
import type { RampStep } from './RampWidgetTemplate';
import { assetKey, fiatKey, RampWidgetTemplate } from './RampWidgetTemplate';
import '../shared.css';
import './RampWidget.css';
import { modalChrome } from '../modal-theme';
import { KycModal } from '../kyc-modal/KycModal';
import { RequirementFormModal } from '../requirement-form-modal/RequirementFormModal';
import { RegistryCheckModal } from '../registry-check-modal/RegistryCheckModal';
import { ProviderRegistrationModal } from '../provider-registration-modal/ProviderRegistrationModal';
import { useModalLanguage } from '../../language';
import { RAMP_COPY, type RampCopy } from './ramp-copy';
import { ModalFrame } from '../ModalFrame';
import { useInlineConfirmation } from '../../useInlineConfirmation';
import { CosignPrompt } from '../cosign-modal/CosignModal';
import { BEST_ROUTE, heldRoutes, routeKey, type HeldRoute } from './ramp-route';

/** Where the ramp widget opens, a starting point the user can change and never a lock, and what it reports back. */
export interface RampModalOptions {
  direction?: 'buy' | 'sell';
  /** ISO 3166-1 alpha-2, e.g. 'BR'. */
  country?: string;
  /** e.g. 'BRL'; the country's first fiat when left out or not offered there. */
  fiat?: string;
  /** How the fiat is paid or received, e.g. 'PIX' or 'BANK_TRANSFER'; the fiat's first rail when left out or not offered there. */
  rail?: string;
  /** e.g. 'USDC'. */
  asset?: string;
  /** The network the asset is received or sold on, e.g. 'POLYGON'; the asset's first network when left out or not offered there. */
  chain?: string;
  amount?: string;
  /** Hears an order the widget followed complete, once per order: not one that was already complete when it opened. */
  onSuccess?: (order: RampOrder) => void;
}

interface RampWidgetProps {
  onClose: () => void;
  /** Initial direction, country, fiat, asset and amount. A country that does not route in that direction opens on the defaults. */
  initial?: RampModalOptions | undefined;
  /** Language of the widget and the steps it opens, as a BCP 47 tag. A language pinned in the dashboard wins over it. */
  language?: string | undefined;
  /** Render the card in the page instead of over a backdrop, without its close button. */
  inline?: boolean;
}

/** After "I've paid", the payment is checked this often for this long, then the order goes back to the server's pace. */
const PAYMENT_CHECK_EVERY_MS = 10_000;
const PAYMENT_CHECK_WINDOW_MS = 2 * 60_000;
/** The server answers a payment check at most once every 10 seconds per order. */
const RETURN_CHECK_MIN_GAP_MS = 10_000;

/** The text for a failed ramp call: an app that cannot serve it, a known code, the server's reason, or the fallback. */
function rampErrorMessage(error: unknown, fallback: string, copy: RampCopy, language: PollarLanguage): string {
  const unavailable = appUnavailableMessage(error, language);
  if (unavailable) return unavailable;
  if (isPollarApiError(error)) {
    const known = copy.errors[error.code];
    if (known) return known;
    const message = error.body.message;
    if (typeof message === 'string' && message && !/^[A-Z0-9_]+$/.test(message)) return message;
  }
  return fallback;
}

/** An exact decimal, as the API takes amounts: "10", "10.5", never "1e3" or "-2". */
const DECIMAL = /^\d+(\.\d+)?$/;
/** How long the amount screen waits after the last keystroke before it quotes. */
const QUOTE_DEBOUNCE_MS = 600;
/** How long the widget waits for the order's approval to reach the pending list before offering the modal. */
const APPROVAL_WAIT_MS = 8000;

/**
 * The choices a seed names among one direction's routes, as the widget's choice
 * keys ('' is the default), or null when its country does not route there.
 */
function seededSelection(
  routes: RampRoute[],
  seed: RampModalOptions,
): { country: string; fiatChoice: string; assetChoice: string; amount: string } | null {
  const countries = rampCountries(routes);
  const wanted = seed.country?.trim().toUpperCase();
  const country = wanted ? countries.find((c) => c.country === wanted) : countries[0];
  if (!country) return null;
  const wantedFiat = seed.fiat?.trim().toUpperCase();
  const wantedRail = seed.rail?.trim().toUpperCase();
  const fiat =
    (wantedFiat || wantedRail
      ? country.fiats.find((f) => (!wantedFiat || f.currency === wantedFiat) && (!wantedRail || f.rail === wantedRail))
      : undefined) ??
    country.fiats.find((f) => f.currency === wantedFiat) ??
    null;
  const resolvedFiat = fiat ?? country.fiats[0];
  const wantedAsset = seed.asset?.trim().toUpperCase();
  const wantedChain = seed.chain?.trim().toUpperCase();
  const onFiat = routes.filter(
    (r) => r.fiat.country === country.country && resolvedFiat !== undefined && fiatKey(r.fiat) === fiatKey(resolvedFiat),
  );
  const asset =
    wantedAsset || wantedChain
      ? (onFiat.find(
          (r) =>
            (!wantedAsset || r.asset.code.toUpperCase() === wantedAsset) && (!wantedChain || r.asset.chain === wantedChain),
        )?.asset ?? (wantedAsset ? onFiat.find((r) => r.asset.code.toUpperCase() === wantedAsset)?.asset : undefined))
      : undefined;
  const amount = seed.amount?.trim() ?? '';
  return {
    country: country.country,
    fiatChoice: fiat ? fiatKey(fiat) : '',
    assetChoice: asset ? assetKey(asset) : '',
    amount: DECIMAL.test(amount) ? amount : '',
  };
}

/**
 * Signs a leg, lending the user's own connected wallet as the ramp signer while
 * it does: the wallet (Freighter, Phantom...) shows the transaction and the
 * user approves it there. Core keeps no built-in ramp signer; an app that
 * registered its own signer for a chain keeps it, and the widget's are released
 * once the leg is signed.
 */
async function signLegWithWallet(client: PollarClient, orderId: string, actionId: string, copy: RampCopy): Promise<RampOrder> {
  const lent: Array<() => void> = [];
  const lend = (chain: 'STELLAR' | 'SOLANA', encoding: string, handler: RampSigningHandler) => {
    try {
      lent.push(client.registerRampSigningHandler(chain, encoding, handler));
    } catch {
      // The app registered its own signer for this chain: that one signs.
    }
  };
  lend('STELLAR', 'xdr', async (action) => {
    const wallet = client.getWallet();
    if (!wallet) throw new Error(copy.connectStellarWallet);
    assertRampStellarSigner(action, wallet.address);
    const outcome = await client.signTx(action.payload.value);
    if (client.getWallet()?.address !== wallet.address) throw new Error(copy.walletChanged);
    if (outcome.status === 'signed') return outcome.signedXdr;
    throw new Error(
      outcome.status === 'error' ? (outcome.message ?? outcome.details ?? copy.signingCancelled) : copy.signingCancelled,
    );
  });
  lend('SOLANA', 'solana-v0-json', async (action) => {
    // The server built the transfer from the user's wallet; sign only one from the wallet connected now.
    const payload = JSON.parse(action.payload.value) as { from?: string; unsignedTransaction?: string };
    const solanaWallet = () => client.getWallets().find((w) => w.chain === 'SOLANA' && w.custody === 'external');
    const wallet = solanaWallet();
    if (!wallet || payload.from !== wallet.address || !payload.unsignedTransaction) throw new Error(copy.solanaWalletMismatch);
    const signed = await client.signSolanaTransaction(payload.unsignedTransaction);
    if (solanaWallet()?.address !== wallet.address) throw new Error(copy.walletChanged);
    return signed;
  });
  try {
    return await client.signRampLeg(orderId, actionId);
  } finally {
    for (const release of lent) release();
  }
}

export function RampWidget({ onClose, language: languageProp, initial, inline = false }: RampWidgetProps) {
  const {
    getClient,
    styles,
    network,
    openCosignModal,
    setCosignNextStep,
    openRecoveryModal,
    recovery,
    recoveryLocked,
    appConfig,
    cosign,
    refreshWalletBalance,
    registerCosignHost,
  } = usePollar();
  const client = getClient();
  const language = useModalLanguage(languageProp);
  const copy = RAMP_COPY[language];
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);

  const [step, setStep] = useState<RampStep>('input');
  // A leg's signature is confirmed in the status view, not in a prompt over the widget.
  const confirmation = useInlineConfirmation(step === 'status');
  const [direction, setDirection] = useState<RampDirection>(initial?.direction === 'sell' ? 'OFFRAMP' : 'ONRAMP');
  // Applied to the first routes that load for the seeded direction, then dropped; the user moving first drops it too.
  const seedRef = useRef<{ direction: RampDirection; options: RampModalOptions } | null>(
    initial ? { direction: initial.direction === 'sell' ? 'OFFRAMP' : 'ONRAMP', options: initial } : null,
  );
  const [routes, setRoutes] = useState<RampRoute[]>([]);
  const [routesLoading, setRoutesLoading] = useState(true);
  const [country, setCountry] = useState('');
  const [fiatChoice, setFiatChoice] = useState('');
  const [assetChoice, setAssetChoice] = useState('');
  const [amount, setAmount] = useState('');
  const [quotes, setQuotes] = useState<RampQuote[]>([]);
  const [rejected, setRejected] = useState<RampQuoteRejection[]>([]);
  const [selected, setSelected] = useState<RampQuote | null>(null);
  const [startingQuoteId, setStartingQuoteId] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [order, setOrder] = useState<RampOrder | null>(null);
  const orderRef = useRef(order);
  orderRef.current = order;
  // A read, a check or a signature that answers after the user moved to another order never replaces it.
  const updateOrder = (next: RampOrder) => setOrder((current) => (current?.id === next.id ? next : current));
  const [pendingOrders, setPendingOrders] = useState<RampOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [signing, setSigning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<RampQuoteRequirement | null>(null);
  const [trustingAsset, setTrustingAsset] = useState<string | null>(null);
  // The dropped route (its index) whose wallet step is running.
  const [walletBusy, setWalletBusy] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [requoting, setRequoting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  // A route whose order waits on the new account the user approves on the device: once that
  // request is approved the route is resumed, since its quote may lapse meanwhile.
  const [awaitingAccount, setAwaitingAccount] = useState<{ routeKey: string; requestId: string } | null>(null);
  // A read of the order failed and polling keeps trying; cleared by the next good read.
  const [pollTrouble, setPollTrouble] = useState(false);
  // Bumped to start following the order again (after a retry or refresh of one that had stopped).
  const [pollKey, setPollKey] = useState(0);
  // Until when the payment the user says they made is checked at PAYMENT_CHECK_EVERY_MS.
  const [paymentCheckUntil, setPaymentCheckUntil] = useState<number | null>(null);
  // The error a failed check showed, cleared once the order is past the payment.
  const checkErrorRef = useRef<string | null>(null);
  // The check "I've paid" sent is still out: the timed checks wait for it instead of asking beside it.
  const checkInFlight = useRef(false);
  // The approval the user was last prompted for, so each new one prompts once.
  const promptedApproval = useRef<string | null>(null);
  // An app that leaves the custody to the user: the user picks it for each wallet step.
  const custodyChoice = appConfig.application?.walletCustodyMode === 'USER_CHOICE';
  const appChains = appConfig.application?.chains;
  // The step opened last: a modal that reports after it was closed or replaced is ignored.
  const verifyAttempt = useRef<RampQuoteRequirement | null>(null);
  const verifyFromContinue = useRef(false);
  // The step was opened from a failed order: done, the user starts again from the amount, now fixed.
  const verifyFromOrder = useRef(false);
  // Whether the route on the way to the order was picked on the routes screen rather than by Continue.
  const pickedFromList = useRef(false);

  const countries = useMemo(() => rampCountries(routes), [routes]);
  const fiats = countries.find((c) => c.country === country)?.fiats ?? [];
  const fiat = fiats.find((f) => fiatKey(f) === fiatChoice) ?? fiats[0] ?? null;
  const assets = useMemo(() => {
    const seen = new Map<string, RampRoute['asset']>();
    for (const route of routes)
      if (fiat && route.fiat.country === country && fiatKey(route.fiat) === fiatKey(fiat))
        seen.set(assetKey(route.asset), route.asset);
    return [...seen.values()];
  }, [routes, country, fiat]);
  const asset = assets.find((a) => assetKey(a) === assetChoice) ?? assets[0] ?? null;
  const fields = selected ? rampQuoteFields(selected, language) : [];
  const sellAvailable = useWalletAvailable(
    direction === 'OFFRAMP' && asset ? { chain: asset.chain, code: asset.code, issuer: asset.identifier } : null,
  );

  // The amount screen quotes as the user types: "You receive" shows the best route's amount, and
  // Continue takes that route unless the user picks another in the details.
  const [quoting, setQuoting] = useState(false);
  const [routeChoice, setRouteChoice] = useState<string>(BEST_ROUTE);
  const quoteRun = useRef(0);
  const quoteInput = step === 'input' && fiat && asset && DECIMAL.test(amount.trim()) && Number(amount) > 0;
  // The country is part of what is quoted: two countries can share a currency and a rail.
  const quoteKey = quoteInput ? `${direction}|${fiat.country}|${fiatKey(fiat)}|${assetKey(asset)}|${amount.trim()}` : null;
  useEffect(() => {
    const run = ++quoteRun.current;
    if (!quoteKey || !fiat || !asset) {
      setQuoting(false);
      if (step === 'input') {
        setQuotes([]);
        setRejected([]);
      }
      return;
    }
    setQuoting(true);
    const timer = setTimeout(() => {
      client
        .quoteRamp({
          direction,
          fiat: { currency: fiat.currency, rail: fiat.rail, country: fiat.country },
          asset: { code: asset.code, identifier: asset.identifier, chain: asset.chain },
          amount: { value: amount.trim(), denomination: 'in' },
        })
        .then((result) => {
          if (run !== quoteRun.current) return;
          setQuotes(result.quotes);
          setRejected(result.rejected);
          setErrorMsg(null);
        })
        .catch((error: unknown) => {
          if (run !== quoteRun.current) return;
          setQuotes([]);
          if (isPollarApiError(error) && error.code === 'SDK_RAMPS_NO_ROUTE') {
            setRejected(Array.isArray(error.body.rejected) ? (error.body.rejected as RampQuoteRejection[]) : []);
          } else {
            setRejected([]);
            setErrorMsg(rampErrorMessage(error, copy.findRouteFailed, copy, language));
          }
        })
        .finally(() => {
          if (run === quoteRun.current) setQuoting(false);
        });
    }, QUOTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey]);
  // A route picked from an earlier quote that the new one lacks falls back to the best.
  // One route, held back only by a step the user can take: that step opens, with no list of one route in between.
  const soleRequirement = quotes.length === 0 && rejected.length === 1 ? (rejected[0]!.requirement ?? null) : null;
  const pickQuote = (list: RampQuote[]) =>
    (routeChoice !== BEST_ROUTE ? list.find((q) => routeKey(q) === routeChoice) : undefined) ?? list[0] ?? null;
  // Routes waiting on a verification step, priced while they wait. One picked in the details, or the best of them
  // when nothing else quotes, is what Continue goes into: its step first, then the route quoted for real.
  const held = heldRoutes(rejected);
  const pickHeld = (list: HeldRoute[], anyQuote: boolean) =>
    routeChoice !== BEST_ROUTE
      ? (list.find((route) => routeKey(route) === routeChoice) ?? null)
      : anyQuote
        ? null
        : (list[0] ?? null);
  const chosenHeld = pickHeld(held, quotes.length > 0);
  const chosenQuote = chosenHeld ? null : pickQuote(quotes);

  useEffect(() => {
    // The balance the sell amount is checked against. A read already on its way (the one
    // `useWalletAvailable` starts on a wallet nothing has read yet) is that read.
    if (direction === 'OFFRAMP' && client.getWalletBalanceState().step !== 'loading') void refreshWalletBalance();
  }, [direction, refreshWalletBalance, client]);

  async function loadRoutes(next: RampDirection) {
    setRoutesLoading(true);
    try {
      const { routes: found } = await client.getRampRoutes(next);
      setRoutes(found);
      const seed = seedRef.current?.direction === next ? seedRef.current.options : null;
      if (seed) seedRef.current = null;
      const seeded = seed ? seededSelection(found, seed) : null;
      if (seeded) {
        setCountry(seeded.country);
        setFiatChoice(seeded.fiatChoice);
        setAssetChoice(seeded.assetChoice);
        setAmount(seeded.amount);
        return;
      }
      const first = rampCountries(found)[0]?.country ?? '';
      setCountry((current) => (found.some((r) => r.fiat.country === current) ? current : first));
    } catch (error) {
      setRoutes([]);
      setErrorMsg(rampErrorMessage(error, copy.loadRoutesFailed, copy, language));
    } finally {
      setRoutesLoading(false);
    }
  }

  async function loadPendingOrders() {
    try {
      // Every order not final yet: one already paid and moving on its own is still the user's to follow.
      const page = await client.listRampOrders({ open: 'true', limit: 5 });
      setPendingOrders(page.orders);
    } catch {
      setPendingOrders([]);
    }
  }

  useEffect(() => {
    void loadRoutes(direction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, direction]);

  useEffect(() => {
    void loadPendingOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  // Follow the order at the pace the server suggests until it settles. Reading never signs or approves.
  const orderId = order?.id ?? null;
  useEffect(() => {
    if (step !== 'status' || !orderId) return;
    const controller = new AbortController();
    client
      .pollRampOrder(orderId, {
        signal: controller.signal,
        onUpdate: (next) => {
          updateOrder(next);
          setPollTrouble(false);
        },
        onError: () => setPollTrouble(true),
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setErrorMsg(rampErrorMessage(error, copy.readOrderFailed, copy, language));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, step, orderId, pollKey, language]);

  // The polling sleeps through the fiat payment's long wait, so once a check sees
  // the order past it, the polling starts again at the pace of the next step.
  const awaitingPayment = step === 'status' && order?.pendingAction?.kind === 'FIAT_PAYMENT';
  useEffect(() => {
    if (paymentCheckUntil === null || !orderId) return;
    if (!awaitingPayment) {
      setPaymentCheckUntil(null);
      setPollKey((key) => key + 1);
      return;
    }
    // A check answered after the order was left or replaced is dropped.
    let live = true;
    const stop = startBackoffPoll(async () => {
      if (Date.now() >= paymentCheckUntil) {
        setPaymentCheckUntil(null);
        return;
      }
      if (checkInFlight.current) return;
      const checked = await client.checkRampOrder(orderId);
      if (live) updateOrder(checked);
    }, PAYMENT_CHECK_EVERY_MS);
    return () => {
      live = false;
      stop();
    };
  }, [client, orderId, awaitingPayment, paymentCheckUntil]);

  // Back from the provider's page (a popup or another tab) the user has most likely just paid, and the polling
  // may be asleep for a while yet: ask the provider once, now. A failed check changes nothing, the polling carries on.
  useEffect(() => {
    if (!awaitingPayment || !orderId || typeof window === 'undefined') return;
    let lastCheck = 0;
    // A check answered after the order was left or replaced is dropped.
    let live = true;
    const checkOnReturn = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < RETURN_CHECK_MIN_GAP_MS) return;
      lastCheck = Date.now();
      client.checkRampOrder(orderId).then(
        (checked) => {
          if (!live) return;
          updateOrder(checked);
          setPollTrouble(false);
          if (checked.pendingAction?.kind !== 'FIAT_PAYMENT') setPollKey((key) => key + 1);
        },
        () => {},
      );
    };
    window.addEventListener('focus', checkOnReturn);
    document.addEventListener('visibilitychange', checkOnReturn);
    return () => {
      live = false;
      window.removeEventListener('focus', checkOnReturn);
      document.removeEventListener('visibilitychange', checkOnReturn);
    };
  }, [client, orderId, awaitingPayment]);

  useEffect(() => {
    if (awaitingPayment || checkErrorRef.current === null) return;
    const shown = checkErrorRef.current;
    checkErrorRef.current = null;
    setErrorMsg((current) => (current === shown ? null : current));
  }, [awaitingPayment]);

  // A co-signed step of the order waits on the user's device: bring its request up the moment it appears.
  // A running order shows its co-sign approvals on its own step screen, not in a modal over it.
  const hostsCosign = step === 'status' && !!order && !['completed', 'failed', 'refunded'].includes(order.state);
  const hostsCosignRef = useRef(hostsCosign);
  hostsCosignRef.current = hostsCosign;
  useEffect(() => (hostsCosign ? registerCosignHost() : undefined), [hostsCosign, registerCosignHost]);
  const approval = order?.pendingAction?.kind === 'COSIGN_APPROVAL' ? order.pendingAction.actionId : null;
  const approvalRequest = order?.pendingAction?.kind === 'COSIGN_APPROVAL' ? order.pendingAction.cosignRequestId : null;
  useEffect(() => {
    if (!approval || promptedApproval.current === approval) return;
    promptedApproval.current = approval;
    void client.cosign
      .pending()
      .catch(() => [])
      .then(async (requests) => {
        // The provider's sign-in moves nothing: under the app's 'auto' confirmation it is approved without the prompt.
        const request = requests.find((r) => r.id === approvalRequest);
        if (request && (await client.autoApproveSignIn(request))) return;
        if (!hostsCosignRef.current) openCosignModal();
      });
  }, [approval, approvalRequest, client, openCosignModal]);

  // The order can name its approval before this device's pending list has it. Until it arrives the widget waits instead
  // of offering the modal; past APPROVAL_WAIT_MS the button comes back, since a request made from another device or
  // origin may never reach this list.
  const [approvalWaitOver, setApprovalWaitOver] = useState(false);
  useEffect(() => {
    setApprovalWaitOver(false);
    if (!approvalRequest) return;
    const timer = setTimeout(() => setApprovalWaitOver(true), APPROVAL_WAIT_MS);
    return () => clearTimeout(timer);
  }, [approvalRequest]);
  const approvalLoading =
    hostsCosign && !!approvalRequest && !approvalWaitOver && !cosign.pending.some((r) => r.id === approvalRequest);

  // The approval prompt stays up between two approvals of the order instead of closing and reopening.
  const nextApproval = step === 'status' && order ? rampNextApproval(order, language) : null;
  useEffect(() => {
    setCosignNextStep(nextApproval);
  }, [nextApproval, setCosignNextStep]);
  useEffect(() => () => setCosignNextStep(null), [setCosignNextStep]);

  const resolvedRequest = cosign.lastResolved;
  useEffect(() => {
    if (!awaitingAccount || resolvedRequest?.id !== awaitingAccount.requestId) return;
    setAwaitingAccount(null);
    if (resolvedRequest.status !== 'APPROVED') {
      setErrorMsg(copy.accountNotApproved);
      return;
    }
    void resumeRoute(awaitingAccount.routeKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingAccount, resolvedRequest]);

  // The user just answered the order's approval: read the order now, not at the pace of an order left waiting.
  useEffect(() => {
    if (approvalRequest && resolvedRequest?.id === approvalRequest) setPollKey((key) => key + 1);
  }, [approvalRequest, resolvedRequest]);

  const unfinishedOrders = useRef(new Set<string>());
  // An order is reported once, whatever copies of it arrive after.
  const reportedOrders = useRef(new Set<string>());
  const onSuccess = initial?.onSuccess;
  useEffect(() => {
    if (!order) return;
    if (order.state !== 'completed') unfinishedOrders.current.add(order.id);
    else if (unfinishedOrders.current.delete(order.id) && !reportedOrders.current.has(order.id)) {
      reportedOrders.current.add(order.id);
      onSuccess?.(order);
    }
  }, [order, onSuccess]);

  function handleDirectionChange(next: RampDirection) {
    seedRef.current = null;
    setDirection(next);
    setErrorMsg(null);
    setAwaitingAccount(null);
  }

  /**
   * Quotes the entered amount and shows the routes; the routes found and the ones held back, and `failed` when the
   * quote itself did not answer (its error is on screen).
   */
  async function handleFindRoute(): Promise<{ quotes: RampQuote[]; rejected: RampQuoteRejection[]; failed?: true }> {
    if (!fiat || !asset) return { quotes: [], rejected: [], failed: true };
    if (!DECIMAL.test(amount.trim()) || Number(amount) <= 0) {
      setErrorMsg(copy.amountInvalid);
      return { quotes: [], rejected: [], failed: true };
    }
    setStep('loading_quote');
    setErrorMsg(null);
    setSelected(null);
    try {
      const result = await client.quoteRamp({
        direction,
        fiat: { currency: fiat.currency, rail: fiat.rail, country: fiat.country },
        asset: { code: asset.code, identifier: asset.identifier, chain: asset.chain },
        amount: { value: amount.trim(), denomination: 'in' },
      });
      setQuotes(result.quotes);
      setRejected(result.rejected);
      setStep('select_route');
      return { quotes: result.quotes, rejected: result.rejected };
    } catch (error) {
      if (isPollarApiError(error) && error.code === 'SDK_RAMPS_NO_ROUTE') {
        const held = Array.isArray(error.body.rejected) ? (error.body.rejected as RampQuoteRejection[]) : [];
        setQuotes([]);
        setRejected(held);
        setStep('select_route');
        return { quotes: [], rejected: held };
      }
      setErrorMsg(rampErrorMessage(error, copy.findRouteFailed, copy, language));
      setStep('error');
      return { quotes: [], rejected: [], failed: true };
    }
  }

  /** `fromContinue`: the step was opened by Continue on the amount, not picked from the routes screen. */
  function handleVerifyRoute(requirement: RampQuoteRequirement, fromContinue = false, fromOrder = false) {
    setErrorMsg(null);
    verifyAttempt.current = requirement;
    verifyFromContinue.current = fromContinue;
    verifyFromOrder.current = fromOrder;
    setVerifying(requirement);
  }

  function closeVerification() {
    verifyAttempt.current = null;
    verifyFromOrder.current = false;
    setVerifying(null);
  }

  /**
   * A completed step can unlock its route: quote again with the same amount. A step Continue opened goes on the way
   * Continue would have: into the route the user had, or into the next step its only route waits on. One opened from
   * the routes screen, or a quote that finds nothing to go on with, lands on the routes screen.
   */
  function verificationDone(requirement: RampQuoteRequirement) {
    if (verifyAttempt.current !== requirement) return;
    const fromContinue = verifyFromContinue.current;
    const fromOrder = verifyFromOrder.current;
    closeVerification();
    if (fromOrder) {
      handleNewOrder();
      return;
    }
    void handleFindRoute().then(({ quotes: fresh, rejected: dropped }) => {
      if (fromContinue) goOnWithRoute(fresh, dropped);
    });
  }

  /**
   * After a step Continue led to, a fresh quote goes on the way Continue would have: into the route the user had,
   * or into the next step its only route waits on. With nothing to go on with it stays on the routes screen.
   */
  function goOnWithRoute(fresh: RampQuote[], dropped: RampQuoteRejection[]) {
    // The route the user went for, found again by its key: never another one that happens to quote now.
    const quote = routeChoice !== BEST_ROUTE ? (fresh.find((q) => routeKey(q) === routeChoice) ?? null) : pickQuote(fresh);
    if (quote) return handleSelectQuote(quote, true);
    const stillHeld = pickHeld(heldRoutes(dropped), fresh.length > 0);
    const next =
      stillHeld?.requirement ?? (fresh.length === 0 && dropped.length === 1 ? (dropped[0]!.requirement ?? null) : null);
    if (next) handleVerifyRoute(next, true);
  }

  /**
   * Adds the trustline a dropped route needs, sponsored when the app covers it, then quotes again. With a single
   * route there is nothing to choose, so it goes on into it as Continue would instead of showing a list of one.
   */
  async function handleTrustAsset(asset: { code: string; issuer: string }) {
    if (trustingAsset) return;
    setTrustingAsset(`${asset.code}:${asset.issuer}`);
    setErrorMsg(null);
    try {
      const outcome = await client.setTrustline(asset);
      if (outcome.status === 'error') {
        setErrorMsg(rampTrustlineErrorText(outcome, asset.code, language));
        return;
      }
      if (outcome.status === 'cosign_pending') {
        setErrorMsg(copy.approveTrustline(asset.code));
        openCosignModal();
        return;
      }
      await client.refreshAssets().catch(() => {});
      const { quotes: fresh, rejected: dropped } = await handleFindRoute();
      if (fresh.length + dropped.length === 1) goOnWithRoute(fresh, dropped);
    } catch (error) {
      setErrorMsg(rampErrorMessage(error, copy.addTrustlineFailed(asset.code), copy, language));
    } finally {
      setTrustingAsset(null);
    }
  }

  /**
   * Runs the wallet step a dropped route asks for (create, set up or move the wallet),
   * then quotes again and goes on like the trustline does. A new co-signed or self-custody wallet first
   * gets a recovery method: it signs nothing until it has one.
   */
  async function handleWalletStep(walletStep: RampWalletStep, index: number, custody?: CosignCustody) {
    if (walletBusy !== null) return;
    setWalletBusy(index);
    setErrorMsg(null);
    try {
      const { recoveryRequired } = await client.runRampWalletStep(walletStep, custody);
      if (recoveryRequired) {
        setErrorMsg(copy.addRecovery);
        openRecoveryModal();
        return;
      }
      const { quotes: fresh, rejected: dropped } = await handleFindRoute();
      if (fresh.length + dropped.length === 1) goOnWithRoute(fresh, dropped);
    } catch (error) {
      const code = isPollarApiError(error) ? error.code : null;
      if (code === 'SDK_RAMPS_WALLET_NOT_READY') {
        setErrorMsg(copy.approveAccount);
        openCosignModal();
        return;
      }
      setErrorMsg(
        code === 'SDK_WALLET_PROVISIONING_DISABLED'
          ? copy.noWalletCreation
          : rampErrorMessage(error, copy.prepareWalletFailed, copy, language),
      );
    } finally {
      setWalletBusy(null);
    }
  }

  /**
   * Quotes again and continues with the same route on its fresh quote, which is never resumed again. Two quotes
   * on that route leave the choice to the user, and a quote that failed keeps its own error on screen.
   */
  async function resumeRoute(key: string) {
    const found = await handleFindRoute();
    if (found.failed) return;
    const same = found.quotes.filter((q) => routeKey(q) === key);
    if (same.length === 1) handleSelectQuote(same[0]!, true);
    else if (same.length === 0) setErrorMsg(copy.routeGone);
  }

  /** `fresh`: the quote was just taken, so a lapse is reported instead of quoting again. */
  function handleSelectQuote(quote: RampQuote, fresh = false) {
    // The server refuses a lapsed quote: take the same route on a new one instead of sending it.
    if (!fresh && Date.parse(quote.expiresAt) <= serverNow()) {
      void resumeRoute(routeKey(quote));
      return;
    }
    setSelected(quote);
    setErrorMsg(null);
    const missing = rampQuoteFields(quote).some((f) => !f.optional && !(fieldValues[f.key] ?? '').trim());
    if (missing) setStep('contact');
    else void startOrder(quote, fresh);
  }

  /** The open order a quote already made, when exactly one runs the quote's route with its amount. */
  async function orderOfQuote(quote: RampQuote): Promise<RampOrder | null> {
    const open = await client.listRampOrders({ open: 'true', limit: 5 }).catch(() => null);
    const plain = (legs: RampOrder['legs'] | RampQuote['legs']) =>
      routeKey({ legs: legs.map(({ kind, from, to }) => ({ kind, from, to })) });
    const made = (open?.orders ?? []).filter(
      (candidate) =>
        candidate.direction === direction &&
        plain(candidate.legs) === plain(quote.legs) &&
        Number(candidate.legs[0]?.amountInPlanned) === Number(quote.amountIn),
    );
    return made.length === 1 ? made[0]! : null;
  }

  async function startOrder(quote: RampQuote, fresh = false) {
    setIsLoading(true);
    setStartingQuoteId(quote.quoteId);
    setErrorMsg(null);
    setAwaitingAccount(null);
    try {
      const payee = Object.fromEntries(
        rampQuoteFields(quote)
          .map((f) => [f.key, (fieldValues[f.key] ?? '').trim()])
          .filter(([, value]) => value),
      );
      const created = await client.createRampOrder({
        quoteId: quote.quoteId,
        ...(Object.keys(payee).length ? { payee } : {}),
      });
      setOrder(created);
      setStep('status');
    } catch (error) {
      // The route's wallet on another chain waits on the user's approval: bring that request up.
      // Not a failure while the request is there: the route starts again once it is approved.
      if (isPollarApiError(error) && error.code === 'SDK_RAMPS_WALLET_NOT_READY') {
        const pending = await client.cosign.pending().catch(() => []);
        const request = pending.find((r) => r.intent === 'add_accounts');
        if (request) setAwaitingAccount({ routeKey: routeKey(quote), requestId: request.id });
        else setErrorMsg(rampErrorMessage(error, copy.startOrderFailed, copy, language));
        openCosignModal();
        setStep('select_route');
        return;
      }
      // Lapsed between the list and the click (or by the server's clock): same route, new quote.
      if (isPollarApiError(error) && error.code === 'SDK_RAMPS_QUOTE_EXPIRED' && !fresh) {
        void resumeRoute(routeKey(quote));
        return;
      }
      // The quote already made an order with other details (a submit whose answer was lost, then an edit):
      // that order is the one to follow, and no detail on the form can change it.
      if (isPollarApiError(error) && error.code === 'SDK_RAMPS_ORDER_INPUT_MISMATCH') {
        const existing = await orderOfQuote(quote);
        if (existing) {
          setOrder(existing);
          setStep('status');
          return;
        }
        setErrorMsg(rampErrorMessage(error, copy.startOrderFailed, copy, language));
        setStep('input');
        void loadPendingOrders();
        return;
      }
      setErrorMsg(rampErrorMessage(error, copy.startOrderFailed, copy, language));
      // A refused detail is fixed on the form; an expired quote needs a new one.
      if (isPollarApiError(error) && error.code === 'VALIDATION_ERROR' && rampQuoteFields(quote).length) setStep('contact');
      else setStep('select_route');
    } finally {
      setIsLoading(false);
      setStartingQuoteId(null);
    }
  }

  async function handleSign() {
    const action = order?.pendingAction;
    if (!order || action?.kind !== 'SIGNATURE' || signing) return;
    setSigning(true);
    setErrorMsg(null);
    try {
      updateOrder(await signLegWithWallet(client, order.id, action.actionId, copy));
    } catch (error) {
      setErrorMsg(
        rampErrorMessage(
          error,
          error instanceof Error && error.message ? error.message : copy.signingCancelled,
          copy,
          language,
        ),
      );
      updateOrder(await client.getRampOrder(order.id).catch(() => order));
    } finally {
      setSigning(false);
    }
  }

  async function handleResumeOrder(id: string) {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const found = await client.getRampOrder(id);
      seedRef.current = null;
      setDirection(found.direction);
      setOrder(found);
      setStep('status');
    } catch (error) {
      setErrorMsg(rampErrorMessage(error, copy.resumeOrderFailed, copy, language));
    } finally {
      setIsLoading(false);
    }
  }

  function handleNewOrder() {
    setAwaitingAccount(null);
    setOrder(null);
    setSelected(null);
    setQuotes([]);
    setRejected([]);
    setErrorMsg(null);
    setStep('input');
    void loadPendingOrders();
  }

  function handleBack() {
    setErrorMsg(null);
    setAwaitingAccount(null);
    setStep(step === 'contact' && pickedFromList.current ? 'select_route' : 'input');
  }

  /** Only Amount and Route sit before a step the user can leave; Complete is never left this way. */
  function handleStepSelect(target: string) {
    setErrorMsg(null);
    setAwaitingAccount(null);
    // A route Continue went into was picked on the amount screen, so that is where its step goes back to.
    setStep(target === copy.steps.route && pickedFromList.current ? 'select_route' : 'input');
  }

  /** The user says they paid: the payment is checked now, then often for a while. */
  async function handleCheckPayment() {
    if (!order || paymentCheckUntil !== null) return;
    const id = order.id;
    setErrorMsg(null);
    setPaymentCheckUntil(Date.now() + PAYMENT_CHECK_WINDOW_MS);
    checkInFlight.current = true;
    try {
      updateOrder(await client.checkRampOrder(id));
    } catch (error) {
      // An answer that never arrived says nothing about the payment: the checks every PAYMENT_CHECK_EVERY_MS ask again.
      if (isPollarNetworkError(error)) return;
      setPaymentCheckUntil(null);
      // The order moved past the payment, or the user left it, while the check was out: its error is about nothing on screen.
      const current = orderRef.current;
      if (current?.id !== id || current.pendingAction?.kind !== 'FIAT_PAYMENT') return;
      const message = rampErrorMessage(error, copy.checkPaymentFailed, copy, language);
      checkErrorRef.current = message;
      setErrorMsg(message);
    } finally {
      checkInFlight.current = false;
    }
  }

  /** Runs the user's held order again, then follows it. */
  async function handleRetryOrder() {
    if (!order || retrying) return;
    setRetrying(true);
    setErrorMsg(null);
    try {
      updateOrder(await client.retryRampOrder(order.id));
      setPollKey((key) => key + 1);
    } catch (error) {
      setErrorMsg(rampErrorMessage(error, copy.retryOrderFailed, copy, language));
    } finally {
      setRetrying(false);
    }
  }

  /** Cancels the order the user is leaving; the cancelled order stays on screen, saying so. */
  async function handleCancelOrder() {
    if (!order || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      updateOrder(await client.cancelRampOrder(order.id));
      void loadPendingOrders();
    } catch (error) {
      setCancelError(rampErrorMessage(error, copy.cancelOrderFailed, copy, language));
    } finally {
      setCancelling(false);
    }
  }

  /**
   * The order failed on a changed price before anything moved: what it ramped is quoted again and the routes shown.
   * The form takes the order's pair and amount, so every later quote of this flow is for the same ramp. The order
   * stays on screen until the new quote answers.
   */
  async function handleRequote() {
    if (!order || requoting) return;
    const request = rampRequoteRequest(order);
    if (!request) {
      setErrorMsg(copy.findRouteFailed);
      return;
    }
    setRequoting(true);
    setErrorMsg(null);
    try {
      const result = await client.quoteRamp(request).catch((error: unknown) => {
        if (isPollarApiError(error) && error.code === 'SDK_RAMPS_NO_ROUTE')
          return {
            quotes: [],
            rejected: Array.isArray(error.body.rejected) ? (error.body.rejected as RampQuoteRejection[]) : [],
          };
        throw error;
      });
      if (orderRef.current?.id !== order.id) return;
      seedRef.current = null;
      setCountry(request.fiat.country);
      setFiatChoice(fiatKey(request.fiat));
      setAssetChoice(assetKey(request.asset));
      setAmount(request.amount.value);
      setRouteChoice(BEST_ROUTE);
      setQuotes(result.quotes);
      setRejected(result.rejected);
      setSelected(null);
      setOrder(null);
      setStep('select_route');
    } catch (error) {
      setErrorMsg(rampErrorMessage(error, copy.findRouteFailed, copy, language));
    } finally {
      setRequoting(false);
    }
  }

  // An order held until the wallet has a way to be recovered tries again once it has one.
  const heldForRecovery = step === 'status' && order?.failure?.resolutionAction === 'set_up_recovery';
  const wasRecoveryLocked = useRef(recoveryLocked);
  useEffect(() => {
    if (heldForRecovery && wasRecoveryLocked.current && !recoveryLocked && recovery) void handleRetryOrder();
    wasRecoveryLocked.current = recoveryLocked;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heldForRecovery, recoveryLocked, recovery]);

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      if (step === 'status' && order) {
        updateOrder(await client.getRampOrder(order.id));
        setPollKey((key) => key + 1);
      } else if (step === 'select_route') await handleFindRoute();
      else {
        setErrorMsg(null);
        await loadRoutes(direction);
        await loadPendingOrders();
        if (direction === 'OFFRAMP') await refreshWalletBalance();
      }
    } catch (error) {
      setErrorMsg(rampErrorMessage(error, copy.refreshFailed, copy, language));
    } finally {
      setRefreshing(false);
    }
  }

  // The steps start once there is a route to pick: the amount screen is where the flow begins, not a step of it.
  const flowSteps =
    fields.length || quotes.some((q) => rampQuoteFields(q).length)
      ? [copy.steps.route, copy.steps.details, copy.steps.complete]
      : [copy.steps.route, copy.steps.complete];
  const stepLabel: Partial<Record<RampStep, string>> = {
    select_route: copy.steps.route,
    contact: copy.steps.details,
  };
  const label = stepLabel[step];

  // The step replaces the widget while it is open; the widget keeps what was entered. Inline it takes the widget's
  // place in the page with a way back to it, since an inline card has nothing to close.
  if (verifying) {
    const progress = { progress: { position: verifying.completed + 1, total: verifying.total } };
    const done = () => verificationDone(verifying);
    const placement = inline ? { inline: true, onBack: closeVerification } : {};
    if (verifying.type === 'FORM')
      return (
        <RequirementFormModal
          formId={verifying.optionId}
          {...progress}
          language={languageProp}
          {...placement}
          onClose={closeVerification}
          onSubmitted={done}
        />
      );
    if (verifying.type === 'REGISTRY_CHECK')
      return (
        <RegistryCheckModal
          optionId={verifying.optionId}
          {...progress}
          language={languageProp}
          {...placement}
          onClose={closeVerification}
          onApproved={done}
          onVerifyAgain={(optionId) =>
            handleVerifyRoute({ ...verifying, type: 'KYC', optionId }, verifyFromContinue.current, verifyFromOrder.current)
          }
        />
      );
    if (verifying.type === 'PROVIDER_REGISTRATION')
      return (
        <ProviderRegistrationModal
          corridorId={verifying.corridorId}
          {...progress}
          language={languageProp}
          {...placement}
          onClose={closeVerification}
          onRegistered={done}
        />
      );
    return (
      <KycModal
        country={country}
        corridorId={verifying.corridorId}
        providerId={verifying.optionId}
        language={languageProp}
        {...placement}
        onClose={closeVerification}
        onApproved={done}
      />
    );
  }

  return (
    <ModalFrame inline={inline} overlayStyle={overlayStyle} {...(step !== 'status' && { onClose })}>
      <RampWidgetTemplate
        language={language}
        theme={theme}
        accentColor={accentColor}
        {...(styleOverrides ? { styleOverrides } : {})}
        network={network}
        step={step}
        flowSteps={flowSteps}
        flowStepIndex={label ? flowSteps.indexOf(label) : -1}
        direction={direction}
        routesLoading={routesLoading}
        countries={countries}
        country={country}
        fiats={fiats}
        fiat={fiat}
        assets={assets}
        asset={asset}
        amount={amount}
        sellAvailable={sellAvailable}
        quotes={quotes}
        rejected={rejected}
        startingQuoteId={startingQuoteId}
        fields={fields}
        fieldValues={fieldValues}
        order={order}
        pendingOrders={pendingOrders}
        isLoading={isLoading}
        refreshing={refreshing}
        signing={signing}
        errorMsg={errorMsg}
        notice={awaitingAccount ? copy.awaitingAccount : null}
        onDirectionChange={handleDirectionChange}
        onCountryChange={(next) => {
          setCountry(next);
          setFiatChoice('');
          setAssetChoice('');
        }}
        onFiatChange={(key) => {
          setFiatChoice(key);
          setAssetChoice('');
        }}
        onAssetChange={setAssetChoice}
        onAmountChange={(value) => {
          setAmount(value);
          setErrorMsg(null);
        }}
        onFindRoute={() => void handleFindRoute()}
        quoting={quoting}
        routeChoice={routeChoice}
        chosenQuote={chosenQuote}
        held={held}
        chosenHeld={chosenHeld}
        onRouteChoice={setRouteChoice}
        onContinue={() => {
          pickedFromList.current = false;
          if (chosenQuote) handleSelectQuote(chosenQuote);
          else if (chosenHeld) handleVerifyRoute(chosenHeld.requirement, true);
          else if (soleRequirement) handleVerifyRoute(soleRequirement, true);
          else setStep('select_route');
        }}
        onSelectQuote={(quote) => {
          pickedFromList.current = true;
          handleSelectQuote(quote);
        }}
        onVerifyRoute={handleVerifyRoute}
        onOrderRequirement={(requirement) => handleVerifyRoute(requirement, false, true)}
        trustingAsset={trustingAsset}
        onTrustAsset={(asset) => void handleTrustAsset(asset)}
        walletBusy={walletBusy}
        custodyChoice={custodyChoice}
        onWalletStep={(walletStep, index, custody) => void handleWalletStep(walletStep, index, custody)}
        noChains={Array.isArray(appChains) && appChains.length === 0}
        onFieldChange={(key, value) => setFieldValues((current) => ({ ...current, [key]: value }))}
        onContactContinue={() => {
          if (selected) void startOrder(selected);
        }}
        onSign={() => void handleSign()}
        onApprove={openCosignModal}
        cosignPrompt={hostsCosign && cosign.pending.length > 0 ? <CosignPrompt inline onClose={() => undefined} /> : null}
        approvalLoading={approvalLoading}
        retrying={retrying}
        onRetryOrder={() => void handleRetryOrder()}
        onRequote={() => void handleRequote()}
        requoting={requoting}
        onSetUpRecovery={openRecoveryModal}
        recoveryMissing={recovery === null ? null : recoveryLocked}
        support={rampSupportContact(client.getSupportContact(), appConfig.application?.support)}
        pollTrouble={pollTrouble}
        checkingPayment={paymentCheckUntil !== null}
        onCheckPayment={() => void handleCheckPayment()}
        onResumeOrder={(id) => void handleResumeOrder(id)}
        onNewOrder={handleNewOrder}
        onBack={handleBack}
        onStepSelect={handleStepSelect}
        onRetry={() => {
          setErrorMsg(null);
          setStep('input');
        }}
        onRefresh={() => void handleRefresh()}
        inline={inline}
        onClose={onClose}
        confirmation={confirmation}
        onCancelOrder={() => void handleCancelOrder()}
        cancelling={cancelling}
        cancelError={cancelError}
      />
    </ModalFrame>
  );
}

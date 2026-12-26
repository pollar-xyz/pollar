'use client';

import { useInheritedLanguage } from '../../language-context';
import { useEffect, useState, type ReactNode } from 'react';
import type {
  CosignCustody,
  PendingConfirmation,
  PollarLanguage,
  PollarSupportContact,
  RampAsset,
  RampChain,
  RampDirection,
  RampField,
  RampFiat,
  RampOrder,
  RampQuote,
  RampQuoteRejection,
  RampQuoteRequirement,
  RampScannable,
  RampWalletStep,
  StellarNetwork,
} from '@pollar/core';
import {
  countryName,
  describeRampAction,
  rampLegStatus,
  rampLegNote,
  rampLegTimeLeft,
  rampPaymentTimeLeft,
  rampCountdown,
  rampLegTitle,
  rampStepStatusText,
  rampStepTitle,
  rampFieldError,
  rampFieldValid,
  rampNoRouteText,
  rampOrderReceive,
  rampCanRequote,
  rampOrderStopped,
  rampRailLabel,
  rampOrderRequirement,
  rampOrderResolutionText,
  rampQuoteRate,
  rampFailureReason,
  rampFailureNeedsSupport,
  rampSupportCopy,
  rampTrustlineAsset,
  serverNow,
} from '@pollar/core';
import { RAMP_COPY, type RampCopy } from './ramp-copy';
import { RejectedRouteDisplay, RouteDisplay } from './RouteDisplay';
import { CopyButton, explorerTxUrl, PollarModalFooter } from '../commons';
import { PollarSelect } from '../PollarSelect';
import { TitleMark } from '../signing-marks';
import '../swap-modal/SwapModal.css';
import { TX_REVIEW_COPY } from '../tx-review/tx-review-copy';
import { BEST_ROUTE, routeKey, type HeldRoute } from './ramp-route';
import { TxReview } from '../tx-review/TxReview';
import type { TxDetailRow } from '../tx-review/tx-review-model';
import { InlineConfirm } from '../confirm-modal/InlineConfirm';
import { amountText, rampOrderScreens, type RampScreen } from './ramp-screens';
import { SaveQrButton } from './SaveQrButton';
import { buildModalCssVars, type ModalStyleOverrides } from '../modal-theme';
import { dialogProps } from '../dialog-props';

export type RampStep = 'input' | 'loading_quote' | 'select_route' | 'contact' | 'status' | 'error';

/**
 * The `src` for a scannable that is not inline-safe. `encoding` and `inlineSafe`
 * are independent: an SVG a provider sent (so not inline-safe) still arrives as
 * `utf8`, and base64-wrapping that text yields a data URL the browser cannot
 * decode - a blank QR on the payment screen.
 */
function scannableImageSrc(image: RampScannable['image']): string {
  return image.encoding === 'base64'
    ? `data:${image.mediaType};base64,${image.data}`
    : `data:${image.mediaType};charset=utf-8,${encodeURIComponent(image.data)}`;
}

/** "a", "a and b", "a, b and c" - for naming what a step is asking for. */
function listOf(items: string[], copy: RampCopy): string {
  const last = items[items.length - 1];
  if (last === undefined) return copy.fewDetails;
  if (items.length === 1) return last;
  return `${items.slice(0, -1).join(', ')} ${copy.and} ${last}`;
}

/** The placeholder to show: the one a sibling select dictates, else the static one. */
function placeholderFor(field: RampField, fields: RampField[], values: Record<string, string>): string | undefined {
  if (field.placeholderFrom) {
    const source = fields.find((f) => f.key === field.placeholderFrom);
    const chosen = source?.options?.find((o) => o.value === values[field.placeholderFrom as string]);
    if (chosen?.placeholder) return chosen.placeholder;
  }
  return field.placeholder;
}

/**
 * Flag emoji from a 2-letter ISO 3166-1 alpha-2 country code by mapping each
 * letter to its Regional Indicator Symbol code point (U+1F1E6 = 'A'). Returns an
 * empty string for anything that isn't a pair of ASCII letters.
 */
function flagEmoji(code: string): string {
  const cc = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return '';
  const base = 0x1f1e6;
  return String.fromCodePoint(base + (cc.charCodeAt(0) - 65), base + (cc.charCodeAt(1) - 65));
}

const CHAIN_NAME: Record<string, string> = {
  STELLAR: 'Stellar',
  POLYGON: 'Polygon',
  SOLANA: 'Solana',
  HEDERA: 'Hedera',
};

/** The chain a leg's on-chain transaction ran on: where its funds left from, else where they arrived. */
function legChain(leg: RampOrder['legs'][number]): RampChain {
  if (leg.from.kind === 'asset') return leg.from.chain;
  return leg.to.kind === 'asset' ? leg.to.chain : 'STELLAR';
}

/** The chain a step's transaction is on: a mint lands on the destination, the rest leave from the source. */
function stepChain(kind: string, leg: RampOrder['legs'][number]): RampChain {
  if (kind === 'mint' && leg.to.kind === 'asset') return leg.to.chain;
  return legChain(leg);
}

/** The current time, every second while `running`: what a countdown reads. */
function useNowEverySecond(running: boolean): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

export const fiatKey = (fiat: Pick<RampFiat, 'currency' | 'rail'>) => `${fiat.currency}:${fiat.rail}`;
export const assetKey = (asset: Pick<RampAsset, 'code' | 'chain' | 'identifier'>) =>
  `${asset.code}:${asset.chain}:${asset.identifier ?? ''}`;

export interface RampWidgetTemplateProps {
  /** Language of the widget's text and rail labels. Defaults to the user's device; the widget passes the resolved one. */
  language?: PollarLanguage;
  /** Render the card in the page instead of over a backdrop, without its close button. */
  inline?: boolean;
  theme: string;
  accentColor: string;
  /** Per-app modal chrome overrides (colors, card and button radius). */
  styleOverrides?: ModalStyleOverrides;
  network: StellarNetwork;
  step: RampStep;
  /** Labels of the steps this run goes through: 'Details' only when the route asks for fields. */
  flowSteps: string[];
  /** Index into `flowSteps`, or -1 outside the flow (the error step). */
  flowStepIndex: number;
  direction: RampDirection;
  routesLoading: boolean;
  countries: Array<{ country: string; fiats: RampFiat[] }>;
  country: string;
  fiats: RampFiat[];
  fiat: RampFiat | null;
  assets: RampAsset[];
  asset: RampAsset | null;
  amount: string;
  /** What the wallet can spend of the asset being sold, as `useWalletAvailable` reads it; undefined hides it. */
  sellAvailable?: string | null | undefined;
  quotes: RampQuote[];
  rejected: RampQuoteRejection[];
  /** Quote whose order request is in flight, so its row can show it. */
  startingQuoteId: string | null;
  fields: RampField[];
  fieldValues: Record<string, string>;
  order: RampOrder | null;
  /** Orders waiting on the user, to resume. */
  pendingOrders: RampOrder[];
  isLoading: boolean;
  refreshing: boolean;
  signing: boolean;
  errorMsg: string | null;
  /** Progress the route waits on that is not a failure, shown with a spinner (an account the user approves on the device). */
  notice?: string | null;
  onDirectionChange: (direction: RampDirection) => void;
  onCountryChange: (country: string) => void;
  onFiatChange: (key: string) => void;
  onAssetChange: (key: string) => void;
  onAmountChange: (value: string) => void;
  onFindRoute: () => void;
  /** The amount screen is quoting what was typed. */
  quoting?: boolean;
  /** `BEST_ROUTE`, or the key of the route the user picked in the details. */
  routeChoice?: string;
  /** Dropped routes that wait on a verification step and came with a price, best first. */
  held?: HeldRoute[];
  /** The held route Continue goes into (its step first), when the user picked one or nothing else quotes. */
  chosenHeld?: HeldRoute | null;
  /** The route Continue takes: the picked one, else the best. */
  chosenQuote?: RampQuote | null;
  onRouteChoice?: (choice: string) => void;
  /** Takes the chosen route, or opens every route when none could be quoted. */
  onContinue?: () => void;
  onSelectQuote: (quote: RampQuote) => void;
  /** Opens the verification step a dropped route waits on. */
  onVerifyRoute?: (requirement: RampQuoteRequirement) => void;
  /** Opens the step a failed order waits on (`failure.requirement`): a form answer to correct, a KYC. */
  onOrderRequirement?: (requirement: RampQuoteRequirement) => void;
  /** The Stellar asset whose trustline is being added, as `code:issuer`; null when none is. */
  trustingAsset?: string | null;
  /** Adds the trustline a dropped route needs, then quotes again. */
  onTrustAsset?: (asset: { code: string; issuer: string }) => void;
  /** The dropped route (its index in `rejected`) whose wallet step is running; null when none is. */
  walletBusy?: number | null;
  /** The app leaves the custody to the user: a wallet set up or moved from a row asks which. */
  custodyChoice?: boolean;
  /**
   * Runs the wallet step a dropped route asks for (create, set up or move the wallet),
   * then quotes again; absent, the row only says what the user needs.
   */
  onWalletStep?: ((step: RampWalletStep, index: number, custody?: CosignCustody) => void) | undefined;
  /** The app serves no chain, so it has nothing to buy or sell. */
  noChains?: boolean;
  /** A held order the user resolves is being run again. */
  retrying?: boolean;
  /** Runs the user's held order again; absent, a held order only says what happened. */
  onRetryOrder?: (() => void) | undefined;
  /** Quotes the same amount again when the price changed before anything moved; absent, only a new operation is offered. */
  onRequote?: (() => void) | undefined;
  /** The new quote is being fetched. */
  requoting?: boolean;
  /** Opens the wallet's recovery setup, for an order held until the wallet has a way to be recovered. */
  onSetUpRecovery?: (() => void) | undefined;
  /** Whether the wallet still has no way to be recovered; null while its state is unread. */
  recoveryMissing?: boolean | null;
  /** The app's support contact, linked when an order asks the user to contact support. */
  support?: PollarSupportContact | null;
  /** Reading the order keeps failing and polling is retrying. */
  pollTrouble?: boolean;
  /** The fiat payment the user says they made is being checked. */
  checkingPayment?: boolean;
  /** Checks the fiat payment now; absent, the order only updates at its usual pace. */
  onCheckPayment?: (() => void) | undefined;
  onFieldChange: (key: string, value: string) => void;
  onContactContinue: () => void;
  onSign: () => void;
  onApprove: () => void;
  onResumeOrder: (id: string) => void;
  onNewOrder: () => void;
  /** Step back, keeping what was entered. */
  onBack: () => void;
  /** Returns to an earlier step of `flowSteps`, keeping what was entered; absent, the step bar only shows progress. */
  onStepSelect?: ((label: string) => void) | undefined;
  onRetry: () => void;
  onRefresh: () => void;
  onClose: () => void;
  /** A leg's signature waiting for the user's yes, answered in the status view. */
  confirmation?: PendingConfirmation | null | undefined;
  /** The co-sign approval the running order waits on, drawn on the current step's screen. */
  cosignPrompt?: ReactNode;
  /** The approval the order waits on has not reached this device's list yet: a wait is shown instead of a button. */
  approvalLoading?: boolean;
  /** Cancels the running order; absent, leaving only closes or starts another. */
  onCancelOrder?: (() => void) | undefined;
  cancelling?: boolean;
  /** Why the order could not be cancelled. */
  cancelError?: string | null;
}

/** The trustline a dropped route asks for, as the widget tracks it while it is added. */
function trustKey(rejection: RampQuoteRejection): string | null {
  const asset = rampTrustlineAsset(rejection);
  return asset ? `${asset.code}:${asset.issuer}` : null;
}

const MAX_TIMER_MS = 2 ** 31 - 1;

/** Renders again at `at` (ms since epoch), so what lapses then (a signature's button, a payment's code) goes then, not at the next read. */
function useRenderAt(at: number | null) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (at === null) return;
    // A delay over 2^31 - 1 ms fires at once: a far expiry waits the longest a timer can.
    const timer = setTimeout(() => setTick((n) => n + 1), Math.min(MAX_TIMER_MS, Math.max(0, at - serverNow()) + 50));
    return () => clearTimeout(timer);
  }, [at]);
}

export function RampWidgetTemplate({
  theme,
  accentColor,
  styleOverrides,
  network,
  step,
  flowSteps,
  flowStepIndex,
  direction,
  routesLoading,
  countries,
  country,
  fiats,
  fiat,
  assets,
  asset,
  amount,
  sellAvailable,
  quotes,
  rejected,
  startingQuoteId,
  fields,
  fieldValues,
  order,
  pendingOrders,
  isLoading,
  refreshing,
  signing,
  errorMsg,
  notice = null,
  onDirectionChange,
  onCountryChange,
  onFiatChange,
  onAssetChange,
  onAmountChange,
  onFindRoute,
  quoting = false,
  routeChoice = BEST_ROUTE,
  held = [],
  chosenHeld = null,
  chosenQuote = null,
  onRouteChoice,
  onContinue,
  onSelectQuote,
  onVerifyRoute,
  onOrderRequirement,
  trustingAsset = null,
  onTrustAsset,
  walletBusy = null,
  custodyChoice = false,
  onWalletStep,
  noChains = false,
  retrying = false,
  onRetryOrder,
  onRequote,
  requoting = false,
  onSetUpRecovery,
  recoveryMissing = null,
  support = null,
  checkingPayment = false,
  onCheckPayment,
  pollTrouble = false,
  onFieldChange,
  onContactContinue,
  onSign,
  onApprove,
  onResumeOrder,
  onNewOrder,
  onBack,
  onStepSelect,
  onRetry,
  onRefresh,
  onClose,
  language: languageProp,
  inline = false,
  confirmation = null,
  onCancelOrder,
  cosignPrompt = null,
  approvalLoading = false,
  cancelling = false,
  cancelError = null,
}: RampWidgetTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides, 'hero');
  const copy = RAMP_COPY[language];
  const onramp = direction === 'ONRAMP';
  const sendUnit = onramp ? fiat?.currency : asset?.code;
  const [detailsOpen, setDetailsOpen] = useState(false);
  // A done screen the user stepped back to; null follows the order's current one.
  const [viewing, setViewing] = useState<number | null>(null);
  // The X asked whether to leave an order that is still running.
  const [leaving, setLeaving] = useState(false);
  // The details of a done step, kept open while the user moves between done steps.
  const [doneDetailsOpen, setDoneDetailsOpen] = useState(false);
  useEffect(() => {
    setViewing(null);
    setLeaving(false);
  }, [order?.id]);
  const routeName = (route: { legs: Array<Pick<RampQuote['legs'][number], 'kind' | 'from' | 'to'>> }) =>
    route.legs.map((leg) => rampLegTitle(leg, language)).join(' · ');
  // What a unit of the asset costs in the fiat, from the route Continue takes, with the fees the user pays apart.
  const priced =
    chosenQuote && asset && fiat
      ? rampQuoteRate(chosenQuote, {
          direction: onramp ? 'ONRAMP' : 'OFFRAMP',
          assetCode: asset.code,
          fiatCurrency: fiat.currency,
          language,
        })
      : null;
  const rate = priced?.rate ? (priced.fees ? `${priced.rate} · ${priced.feeLabel} ${priced.fees}` : priced.rate) : null;
  const fiatPill = fiat && (
    <label className="pollar-swap-asset-pill-wrap pollar-ramp-pill">
      <span className="sr-only">{onramp ? copy.payWith : copy.receiveIn}</span>
      <PollarSelect
        id="pollar-ramp-fiat"
        className="pollar-swap-asset-pill"
        aria-label={onramp ? copy.payWith : copy.receiveIn}
        value={fiatKey(fiat)}
        disabled={fiats.length < 2}
        onChange={onFiatChange}
        options={fiats.map((f) => ({ value: fiatKey(f), label: `${f.currency} · ${rampRailLabel(f.rail, { language })}` }))}
      />
    </label>
  );
  const assetPill = asset && (
    <label className="pollar-swap-asset-pill-wrap pollar-ramp-pill">
      <span className="sr-only">{onramp ? copy.receive : copy.sell}</span>
      <PollarSelect
        id="pollar-ramp-asset"
        className="pollar-swap-asset-pill"
        aria-label={onramp ? copy.receive : copy.sell}
        value={assetKey(asset)}
        onChange={onAssetChange}
        options={assets.map((a) => ({
          value: assetKey(a),
          label: a.code,
          text: copy.assetOn(a.code, CHAIN_NAME[a.chain] ?? a.chain),
          icon: <TitleMark chain={a.chain} asset={a.code} />,
        }))}
      />
    </label>
  );
  const view = order ? describeRampAction(order, language) : null;
  const settled = order ? ['completed', 'failed', 'refunded'].includes(order.state) : false;
  const shortHash = (hash: string) => `${hash.slice(0, 8)}…${hash.slice(-6)}`;
  const orderRows: TxDetailRow[] = order
    ? [
        ...order.legs.flatMap((leg): TxDetailRow[] => [
          ...(leg.onchainTxHash
            ? [
                {
                  label: rampLegTitle(leg, language),
                  value: shortHash(leg.onchainTxHash),
                  href: explorerTxUrl(legChain(leg), leg.onchainTxHash, network),
                  copyValue: leg.onchainTxHash,
                },
              ]
            : []),
          ...(leg.steps ?? []).flatMap((st): TxDetailRow[] =>
            st.hash
              ? [
                  {
                    label: rampStepTitle(st, leg, language),
                    value: shortHash(st.hash),
                    href: explorerTxUrl(stepChain(st.kind, leg), st.hash, network),
                    copyValue: st.hash,
                  },
                ]
              : [],
          ),
        ]),
        { label: copy.order, value: order.id, copyValue: order.id, mono: true },
      ]
    : [];
  // A leg running on its own (not waiting on the user) counts down its quoted time.
  const running = order?.legs.find((leg) => rampLegStatus(leg) === 'active' && order.pendingAction?.legIndex !== leg.index);
  const payBy = view?.action?.kind === 'FIAT_PAYMENT' ? (view.expiresAt ?? null) : null;
  const now = useNowEverySecond(
    step === 'status' && !settled && ((!!running && running.etaSeconds !== null) || (rampPaymentTimeLeft(payBy) ?? 0) > 0),
  );
  const payLeft = rampPaymentTimeLeft(payBy, now);
  // Held (no next read) or final: the order no longer moves on its own.
  const stopped = order ? rampOrderStopped(order) : false;
  const receive = order ? rampOrderReceive(order) : null;
  // A held order that waits on the wallet's recovery: retrying before it exists fails the same way.
  const waitsOnRecovery = order?.failure?.resolutionAction === 'set_up_recovery';
  // New terms cannot be retried into: a failed order is quoted anew, a held one waits on support.
  const asksNewQuote = order?.failure?.resolutionAction === 'accept_new_quote';
  const canRequote = order ? rampCanRequote(order) : false;
  // In the sandbox the primary action is simulating the transfer; "I've paid" only speeds up the check after it.
  const paidButton = view?.action?.kind === 'FIAT_PAYMENT' && onCheckPayment && (
    <button
      type="button"
      className={view.simulated ? 'pollar-btn-secondary' : 'pollar-btn-primary'}
      disabled={checkingPayment}
      onClick={onCheckPayment}
    >
      {checkingPayment ? (
        <>
          <span className="pollar-spinner pollar-spinner-sm" /> {copy.checkingPayment}
        </>
      ) : (
        copy.paid
      )}
    </button>
  );
  useRenderAt(view?.expiresAt && !view.paymentClosed ? Date.parse(view.expiresAt) : null);
  // Once the order exists, going back means a new order, which "New order" already starts.
  const stepsOpen =
    !!onStepSelect &&
    step !== 'status' &&
    !isLoading &&
    startingQuoteId === null &&
    trustingAsset === null &&
    walletBusy === null;

  const screens = order ? rampOrderScreens(order, language) : [];
  const completed = order?.state === 'completed';
  const firstOpen = screens.findIndex((s) => s.status !== 'done');
  // A completed order has one screen more, after its own: what arrived.
  const currentScreen = completed ? screens.length : firstOpen === -1 ? Math.max(0, screens.length - 1) : firstOpen;
  // Only done screens are looked back at; the order moving past one keeps it in view.
  const shownScreen = viewing !== null && viewing < currentScreen ? viewing : currentScreen;
  const shown: RampScreen | undefined = screens[shownScreen];
  // A payment screen whose provider first asks for something else (a sign-in, a verification) is titled by that.
  const askedInstead =
    order?.pendingAction?.kind === 'KYC' ||
    (!!shown?.key.endsWith(':pay') &&
      order?.pendingAction?.legIndex === shown.leg.index &&
      !['FIAT_PAYMENT', 'NONE'].includes(order.pendingAction.kind));
  // A cancelled order stops on a step that never started: its title says the order was cancelled, not that step.
  const cancelledText = shown?.leg.failure?.code === 'ORDER_CANCELLED' ? rampFailureReason(shown.leg.failure, language) : null;
  const firstLeg = order?.legs[0];
  const payment = order?.pendingAction?.kind === 'FIAT_PAYMENT' ? order.pendingAction.instructions : null;
  // A failed order that waits on a step of the user's opens it: never only "start another operation".
  const orderStep = order ? rampOrderRequirement(order, language) : null;
  // What the user finds it by in their gallery: what to pay, and the order's tail.
  const qrFileName = [copy.screens.qrFile, payment?.amount, payment?.currency, order?.id.slice(-8)].filter(Boolean).join('-');
  const orderSummary =
    firstLeg && receive
      ? `${amountText(firstLeg.amountInPlanned, language)} ${
          firstLeg.from.kind === 'fiat' ? firstLeg.from.currency : firstLeg.from.code
        } → ${receive.estimated ? '~' : ''}${amountText(receive.amount, language)} ${receive.unit}`
      : null;
  const lastLeg = order?.legs[order.legs.length - 1];
  const arrivedText =
    lastLeg?.to.kind === 'asset'
      ? copy.screens.arrived(CHAIN_NAME[lastLeg.to.chain] ?? lastLeg.to.chain)
      : copy.screens.paidOut;
  const requestClose = () => (step === 'status' && order && !settled ? setLeaving(true) : onClose());
  // What the server accepts too: nothing moved yet and no device approval open.
  const cancellable =
    !!order &&
    !settled &&
    order.pendingAction?.kind !== 'COSIGN_APPROVAL' &&
    order.legs.every((leg) => leg.status !== 'COMPLETED' && leg.status !== 'HELD' && leg.paymentStatus !== 'received');
  /** What a done screen did, in the past tense. */
  const doneText = (screen: RampScreen): string => {
    const leg = screen.leg;
    const unit = (node: typeof leg.from) => (node.kind === 'fiat' ? node.currency : node.code);
    const inAmount = amountText(leg.amountInActual ?? leg.amountInPlanned, language);
    const outAmount = amountText(leg.amountOutActual ?? leg.amountOutPlanned, language);
    if (screen.key.endsWith(':pay'))
      return leg.kind === 'PROVIDER_ONRAMP'
        ? copy.screens.paidDone(inAmount, unit(leg.from))
        : copy.screens.sentDone(inAmount, unit(leg.from));
    if (screen.key.endsWith(':deliver'))
      return leg.to.kind === 'asset'
        ? copy.screens.receivedDone(outAmount, leg.to.code, CHAIN_NAME[leg.to.chain] ?? leg.to.chain)
        : copy.screens.payoutDone(outAmount, leg.to.currency);
    return screen.kind === 'action' ? copy.screens.signedDone : copy.screens.ranDone;
  };
  // A substitute the provider paid out, said once the order is done.
  const finalNote = order?.legs.map((leg) => rampLegNote(leg, language)).find((note) => note !== null) ?? null;
  /** The QR a done payment step paid, kept on the order after the payment. */
  const paidQr = (screen: RampScreen) => {
    if (!screen.key.endsWith(':pay')) return null;
    const instructions = screen.leg.paymentRequest?.instructions;
    return instructions?.kind === 'qr' ? (instructions.scannable?.image ?? null) : null;
  };
  const paidRows = (screen: RampScreen): TxDetailRow[] => {
    if (!screen.key.endsWith(':pay') || !order) return [];
    const at = screen.leg.paymentReceivedAt;
    return [
      ...(at
        ? [
            {
              label: copy.screens.paidAt,
              value: new Date(at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }),
            },
          ]
        : []),
      { label: copy.order, value: `…${order.id.slice(-8)}`, copyValue: order.id, mono: true },
    ];
  };
  // The transactions one screen ran; a provider payment runs none of the user's.
  const screenRowsOf = (screen: RampScreen): TxDetailRow[] =>
    screen.steps.length
      ? screen.steps.flatMap((st): TxDetailRow[] =>
          st.hash
            ? [
                {
                  label: rampStepTitle(st, screen.leg, language),
                  value: shortHash(st.hash),
                  href: explorerTxUrl(stepChain(st.kind, screen.leg), st.hash, network),
                  copyValue: st.hash,
                },
              ]
            : [],
        )
      : screen.leg.onchainTxHash && !screen.key.endsWith(':pay')
        ? [
            {
              label: rampLegTitle(screen.leg, language),
              value: shortHash(screen.leg.onchainTxHash),
              href: explorerTxUrl(legChain(screen.leg), screen.leg.onchainTxHash, network),
              copyValue: screen.leg.onchainTxHash,
            },
          ]
        : [];
  const screenRows = (screen: RampScreen): TxDetailRow[] => [...paidRows(screen), ...screenRowsOf(screen)];

  const stepTitle: Record<RampStep, string> = {
    input: onramp ? copy.title.buy : copy.title.sell,
    loading_quote: copy.title.finding,
    select_route: copy.title.chooseRoute,
    contact: copy.title.details,
    status: onramp ? copy.title.purchase : copy.title.sale,
    error: copy.title.error,
  };
  const stepSubtitle: Record<RampStep, string> = {
    input: onramp ? copy.subtitle.buy : copy.subtitle.sell,
    loading_quote: copy.subtitle.comparing,
    select_route: copy.subtitle.feesIncluded,
    contact: copy.subtitle.needs(
      listOf(
        fields.filter((f) => !f.optional).map((f) => f.label.toLowerCase()),
        copy,
      ),
    ),
    status: orderSummary ?? copy.subtitle.processing,
    error: copy.subtitle.error,
  };

  return (
    <div
      className={`pollar-modal-card pollar-ramp-modal ${inline ? 'pollar-modal-card--inline' : ''}`}
      {...dialogProps(stepTitle[step], inline)}
      style={cssVars}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="pollar-modal-header">
        {/* The amount is not one of the numbered steps, so the step bar has no way back to it. */}
        {stepsOpen && (step === 'select_route' || step === 'contact') && (
          <button
            type="button"
            className="pollar-back-btn pollar-ramp-back"
            onClick={() => onStepSelect?.(step === 'contact' ? copy.steps.route : copy.steps.amount)}
            aria-label={copy.back}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M10 3 5 8l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <div className="pollar-ramp-header-text">
          <h2 className="pollar-modal-title">{stepTitle[step]}</h2>
          <p className="pollar-ramp-subtitle">{stepSubtitle[step]}</p>
        </div>
        <div className="pollar-modal-header-actions">
          <button
            type="button"
            className="pollar-modal-close"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label={copy.refresh}
          >
            <svg
              className={refreshing ? 'pollar-modal-refresh-icon pollar-spinning' : 'pollar-modal-refresh-icon'}
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden
            >
              <path
                d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3h-3"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          {!inline && (
            <button type="button" className="pollar-modal-close" onClick={requestClose} aria-label={copy.close}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {flowStepIndex >= 0 && flowSteps.length > 0 && (
        <div className="pollar-ramp-steps">
          <span className="pollar-ramp-steps-label">{copy.stepOf(flowStepIndex + 1, flowSteps.length)}</span>
          <ol className="pollar-ramp-steps-track">
            {flowSteps.map((label, i) => (
              <li key={label} className="pollar-ramp-steps-item" aria-current={i === flowStepIndex ? 'step' : undefined}>
                <button
                  type="button"
                  className="pollar-ramp-steps-step"
                  data-done={i <= flowStepIndex || undefined}
                  disabled={!stepsOpen || i >= flowStepIndex}
                  onClick={() => onStepSelect?.(label)}
                >
                  <span className="pollar-ramp-steps-segment" />
                  <span className="pollar-ramp-steps-name">{label}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {step === 'status' && screens.length > 0 && !(leaving && !settled) && (
        <ol className="pollar-ramp-stepper" aria-label={copy.progress}>
          {[...screens, null].map((screen, i) => {
            const state =
              i < currentScreen || (completed && i === screens.length)
                ? 'done'
                : screen?.status === 'failed'
                  ? 'failed'
                  : i === currentScreen
                    ? 'current'
                    : 'upcoming';
            // A step that waits on the user shows its number: a spinner would say the order is busy.
            const busy = state === 'current' && !settled && !(screen?.kind === 'action' && order?.pendingAction);
            return (
              <li key={screen?.key ?? 'final'}>
                <button
                  type="button"
                  className="pollar-ramp-stepper-step"
                  data-state={state}
                  data-shown={(i === shownScreen && shownScreen < currentScreen) || undefined}
                  aria-current={i === shownScreen ? 'step' : undefined}
                  aria-label={copy.screens.stepLabel(i + 1, screens.length + 1, screen?.title ?? copy.screens.finalStep)}
                  disabled={i > currentScreen}
                  onClick={() => setViewing(i >= currentScreen ? null : i)}
                >
                  {state === 'done' ? (
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                      <path
                        d="M3 8.5 6.5 12 13 4.5"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : state === 'failed' ? (
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden>
                      <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                    </svg>
                  ) : state === 'current' ? (
                    <span className="pollar-ramp-stepper-current">
                      {i + 1}
                      {busy ? (
                        <span className="pollar-spinner" aria-hidden />
                      ) : (
                        <span className="pollar-ramp-stepper-pulse" aria-hidden />
                      )}
                    </span>
                  ) : (
                    i + 1
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {step === 'input' && pendingOrders.length > 0 && (
        <section className="pollar-ramp-payment pollar-ramp-saved" aria-label={copy.pendingAria}>
          <p className="pollar-ramp-payment-note">{copy.pendingNote}</p>
          {pendingOrders.map((pending) => (
            <div className="pollar-ramp-saved-row" key={pending.id}>
              <button
                type="button"
                className="pollar-btn-secondary"
                disabled={isLoading}
                onClick={() => onResumeOrder(pending.id)}
              >
                {copy.resume(pending.direction === 'ONRAMP', pending.id.slice(-8))}
              </button>
            </div>
          ))}
        </section>
      )}

      {step === 'input' && (
        <>
          {routesLoading ? (
            <div className="pollar-ramp-input pollar-select-loading">
              <span className="pollar-spinner pollar-spinner-sm" />
              <span>{copy.loadingRoutes}</span>
            </div>
          ) : countries.length === 0 ? (
            <>
              <div className="pollar-modal-error">{errorMsg ?? (noChains ? copy.noChains : copy.noRoutes)}</div>
              {errorMsg && (
                <button type="button" className="pollar-btn-secondary" onClick={onRefresh}>
                  {copy.refresh}
                </button>
              )}
              {!errorMsg && !noChains && (
                <button
                  type="button"
                  className="pollar-btn-secondary"
                  onClick={() => onDirectionChange(onramp ? 'OFFRAMP' : 'ONRAMP')}
                >
                  {copy.quick.switchDirection}
                </button>
              )}
            </>
          ) : (
            <>
              <label className="pollar-swap-route-wrap pollar-swap-chain-wrap">
                <span className="sr-only">{copy.country}</span>
                <PollarSelect
                  id="pollar-ramp-country"
                  className="pollar-swap-route-pill"
                  aria-label={copy.country}
                  value={country}
                  onChange={onCountryChange}
                  options={countries
                    .map((c) => ({ code: c.country, name: countryName(c.country, language) }))
                    .sort((a, b) => a.name.localeCompare(b.name, language))
                    .map((c) => ({
                      value: c.code,
                      label: c.name,
                      text: c.name,
                      icon: <span aria-hidden>{flagEmoji(c.code)}</span>,
                    }))}
                />
              </label>

              <div className="pollar-swap-panels">
                <section className="pollar-swap-panel" aria-labelledby="pollar-ramp-pay-label">
                  <span id="pollar-ramp-pay-label" className="pollar-swap-panel-label">
                    {onramp ? copy.youPay : copy.youSell}
                  </span>
                  <div className="pollar-swap-panel-main">
                    <input
                      id="pollar-ramp-amount"
                      className="pollar-swap-amount"
                      type="text"
                      inputMode="decimal"
                      aria-label={onramp ? copy.youPay : copy.youSell}
                      placeholder="0.00"
                      value={amount}
                      onChange={(event) => onAmountChange(event.target.value.replace(',', '.'))}
                    />
                    {onramp ? fiatPill : assetPill}
                  </div>
                  <div className="pollar-swap-panel-foot">
                    {!onramp && sellAvailable != null ? (
                      <>
                        <span className="pollar-swap-balance">
                          {copy.quick.balance} {sellAvailable} {sendUnit}
                        </span>
                        <span aria-hidden>·</span>
                        <button type="button" className="pollar-swap-max" onClick={() => onAmountChange(sellAvailable)}>
                          {copy.quick.max}
                        </button>
                      </>
                    ) : null}
                  </div>
                </section>

                <button
                  type="button"
                  className="pollar-swap-reverse"
                  onClick={() => onDirectionChange(onramp ? 'OFFRAMP' : 'ONRAMP')}
                  aria-label={copy.quick.switchDirection}
                  title={copy.quick.switchDirection}
                >
                  <svg width="17" height="17" viewBox="0 0 17 17" fill="none" aria-hidden>
                    <path
                      d="M5 3v10M5 3 2.5 5.5M5 3l2.5 2.5M12 14V4M12 14l2.5-2.5M12 14 9.5 11.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <section className="pollar-swap-panel" aria-labelledby="pollar-ramp-receive-label">
                  <span id="pollar-ramp-receive-label" className="pollar-swap-panel-label">
                    {copy.youReceive}
                  </span>
                  <div className="pollar-swap-panel-main">
                    <div className={`pollar-swap-output${quoting ? ' is-loading' : ''}`} aria-live="polite">
                      {quoting ? (
                        <span className="pollar-spinner pollar-spinner-sm" />
                      ) : chosenQuote ? (
                        `~${chosenQuote.amountOut}`
                      ) : chosenHeld ? (
                        `~${chosenHeld.indicative.amountOut}`
                      ) : (
                        '—'
                      )}
                    </div>
                    {onramp ? assetPill : fiatPill}
                  </div>
                </section>
              </div>

              <div className="pollar-swap-rate-row">
                <div className="pollar-swap-rate" aria-live="polite">
                  {rate ?? (quoting ? copy.subtitle.comparing : '')}
                </div>
                {(chosenQuote || chosenHeld) && (
                  <button
                    type="button"
                    className="pollar-txr-toggle"
                    aria-expanded={detailsOpen}
                    onClick={() => setDetailsOpen((open) => !open)}
                  >
                    {detailsOpen ? TX_REVIEW_COPY[language].hideDetails : TX_REVIEW_COPY[language].showDetails}
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 12 12"
                      fill="none"
                      aria-hidden
                      style={{ transform: detailsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }}
                    >
                      <path
                        d="M2 4l4 4 4-4"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                )}
              </div>

              {detailsOpen && (chosenQuote || chosenHeld) && (
                <div className="pollar-swap-quote">
                  <div className="pollar-swap-quote-row">
                    <span>{copy.quick.route}</span>
                    <label className="pollar-swap-route-wrap">
                      <span className="sr-only">{copy.quick.route}</span>
                      <PollarSelect
                        className="pollar-swap-route-pill"
                        aria-label={copy.quick.route}
                        value={chosenHeld && routeChoice === BEST_ROUTE ? routeKey(chosenHeld) : routeChoice}
                        onChange={(choice) => onRouteChoice?.(choice)}
                        options={[
                          ...(quotes[0]
                            ? [{ value: BEST_ROUTE, label: `${copy.quick.bestPrice} · ${routeName(quotes[0])}` }]
                            : []),
                          ...quotes.map((q) => ({ value: routeKey(q), label: `${routeName(q)} · ~${q.amountOut}` })),
                          // Priced while a verification step is pending: picking one makes Continue open the step.
                          ...held.map((route) => ({
                            value: routeKey(route),
                            label: `${routeName(route)} · ~${route.indicative.amountOut} · ${copy.quick.needsVerification}`,
                          })),
                        ]}
                      />
                    </label>
                  </div>
                  <div className="pollar-swap-quote-row">
                    <span>{copy.youReceive}</span>
                    <strong>
                      ~{chosenQuote ? chosenQuote.amountOut : chosenHeld!.indicative.amountOut}{' '}
                      {onramp ? asset?.code : fiat?.currency}
                    </strong>
                  </div>
                  {priced?.fees && (
                    <div className="pollar-swap-quote-row">
                      <span>{priced.feeLabel}</span>
                      <strong>{priced.fees}</strong>
                    </div>
                  )}
                  <div className="pollar-swap-quote-row">
                    <span>{copy.routeSteps((chosenQuote ?? chosenHeld)!.legs.length)}</span>
                    <strong>{copy.feesIncluded}</strong>
                  </div>
                  {chosenHeld && <p className="pollar-ramp-payment-note">{copy.quick.verifyFirst}</p>}
                  {/* Every route, with the ones that ask for a verification first, on the routes screen. */}
                  <button type="button" className="pollar-swap-max pollar-ramp-all-routes" onClick={onFindRoute}>
                    {copy.quick.seeAllRoutes}
                  </button>
                </div>
              )}

              {errorMsg && <span className="pollar-ramp-field-error">{errorMsg}</span>}
              {!quoting && !chosenQuote && !chosenHeld && rejected.length > 0 && (
                <p className="pollar-ramp-payment-note">
                  {rampNoRouteText(rejected, language)}{' '}
                  <button type="button" className="pollar-swap-max" onClick={onFindRoute}>
                    {copy.quick.seeAllRoutes}
                  </button>
                </p>
              )}
            </>
          )}

          <div className="pollar-modal-actions">
            <button
              type="button"
              className="pollar-btn-primary"
              // A caller that quotes on Continue (no `onContinue`) has no quote yet: the amount is enough.
              disabled={
                quoting ||
                isLoading ||
                routesLoading ||
                (onContinue ? !chosenQuote && !chosenHeld && rejected.length === 0 : !amount || !fiat || !asset)
              }
              onClick={onContinue ?? onFindRoute}
            >
              {isLoading ? (
                <>
                  <span className="pollar-spinner pollar-spinner-sm" /> {copy.starting}
                </>
              ) : (
                copy.continue
              )}
            </button>
          </div>
        </>
      )}

      {step === 'loading_quote' && (
        <div className="pollar-ramp-loading">
          <div className="pollar-spinner pollar-ramp-loading-spinner" />
          {copy.loadingSteps.map((text, i) => (
            <div key={i} className="pollar-ramp-loading-row">
              <div className="pollar-ramp-loading-dot" />
              <span>{text}</span>
            </div>
          ))}
        </div>
      )}

      {step === 'select_route' && (
        <>
          <div className="pollar-ramp-route-list">
            {quotes.map((q, i) => (
              <RouteDisplay
                key={q.quoteId}
                quote={q}
                best={i === 0}
                busy={startingQuoteId === q.quoteId}
                disabled={startingQuoteId != null && q.quoteId !== startingQuoteId}
                onSelect={onSelectQuote}
                language={language}
              />
            ))}
            {rejected.map((r, i) => (
              <RejectedRouteDisplay
                key={i}
                rejection={r}
                disabled={startingQuoteId != null || trustingAsset !== null || walletBusy !== null}
                trusting={trustKey(r) === trustingAsset}
                walletBusy={walletBusy === i}
                custodyChoice={custodyChoice}
                onVerify={onVerifyRoute}
                onTrust={onTrustAsset}
                onWalletStep={onWalletStep && ((step, custody) => onWalletStep(step, i, custody))}
                language={language}
              />
            ))}
          </div>
          {quotes.length === 0 && <p className="pollar-ramp-payment-note">{rampNoRouteText(rejected, language)}</p>}
          {notice && (
            <p className="pollar-ramp-payment-note">
              <span className="pollar-spinner pollar-spinner-sm" aria-hidden /> {notice}
            </p>
          )}
          {errorMsg && (
            <p className="pollar-ramp-payment-note" style={{ color: 'var(--pollar-error-text)' }}>
              {errorMsg}
            </p>
          )}
          {/* A dead end keeps a button out: the step bar alone is too quiet as the only way forward. */}
          {(errorMsg || !quotes.length) && (
            <button type="button" className="pollar-btn-primary" onClick={onBack}>
              {!errorMsg && rejected.some((r) => r.failure.resolutionAction === 'change_amount')
                ? copy.changeAmount
                : copy.back}
            </button>
          )}
        </>
      )}

      {step === 'contact' && (
        <>
          {fields.map((f) => (
            <div key={f.key} className="pollar-ramp-field">
              <label className="pollar-ramp-label">
                {f.label}
                {f.optional && <span className="pollar-ramp-field-optional"> ({copy.optional})</span>}
              </label>
              {f.type === 'select' ? (
                <PollarSelect
                  className="pollar-ramp-input"
                  aria-label={f.label}
                  value={fieldValues[f.key] ?? ''}
                  placeholder={copy.select}
                  onChange={(value) => onFieldChange(f.key, value)}
                  options={(f.options ?? []).map((o) => ({ value: o.value, label: o.label }))}
                />
              ) : (
                <input
                  type={f.type}
                  className="pollar-ramp-input"
                  value={fieldValues[f.key] ?? ''}
                  placeholder={placeholderFor(f, fields, fieldValues)}
                  autoComplete={f.type === 'email' ? 'email' : 'off'}
                  onChange={(e) => onFieldChange(f.key, e.target.value)}
                />
              )}
              {f.hint && <span className="pollar-ramp-field-hint">{f.hint}</span>}
              {rampFieldError(f, fieldValues[f.key], language) && (
                <span className="pollar-ramp-field-error">{rampFieldError(f, fieldValues[f.key], language)}</span>
              )}
            </div>
          ))}
          {errorMsg && <p className="pollar-ramp-field-error">{errorMsg}</p>}

          <div className="pollar-modal-actions">
            <button
              type="button"
              className="pollar-btn-primary"
              disabled={fields.some((f) => !rampFieldValid(f, fieldValues[f.key])) || isLoading}
              onClick={onContactContinue}
            >
              {isLoading ? (
                <>
                  <span className="pollar-spinner pollar-spinner-sm" />
                  {copy.starting}
                </>
              ) : (
                copy.continue
              )}
            </button>
          </div>
        </>
      )}

      {step === 'status' && order && view && (
        <div className="pollar-ramp-payment">
          {leaving && !settled ? (
            <div className="pollar-ramp-leave">
              <h3 className="pollar-ramp-screen-title">{copy.leave.title}</h3>
              <p className="pollar-ramp-payment-note">{copy.leave.note}</p>
              {cancelError && <p className="pollar-ramp-field-error">{cancelError}</p>}
              <button type="button" className="pollar-btn-primary" onClick={() => setLeaving(false)}>
                {copy.leave.stay}
              </button>
              <button type="button" className="pollar-btn-secondary" onClick={onClose}>
                {copy.leave.exit}
              </button>
              <button
                type="button"
                className="pollar-ramp-leave-link"
                onClick={() => {
                  setLeaving(false);
                  onNewOrder();
                }}
              >
                {copy.startAnother}
              </button>
              {onCancelOrder && cancellable && (
                <button type="button" className="pollar-ramp-leave-cancel" disabled={cancelling} onClick={onCancelOrder}>
                  {cancelling ? (
                    <>
                      <span className="pollar-spinner pollar-spinner-sm" /> {copy.leave.cancelling}
                    </>
                  ) : (
                    copy.leave.cancel
                  )}
                </button>
              )}
            </div>
          ) : shownScreen === screens.length ? (
            <>
              <div className="pollar-ramp-final">
                <span className="pollar-ramp-final-mark" aria-hidden>
                  <svg width="28" height="28" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M3 8.5 6.5 12 13 4.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                {receive && (
                  <p className="pollar-ramp-final-amount">
                    {copy.screens.received(`${amountText(receive.amount, language)} ${receive.unit}`)}
                  </p>
                )}
                <p className="pollar-ramp-payment-note">{arrivedText}</p>
                {finalNote && <p className="pollar-ramp-payment-note">{finalNote}</p>}
              </div>
              <TxReview data={{ title: '', kind: 'other', rows: orderRows }} language={language} />
            </>
          ) : shownScreen < currentScreen ? (
            <>
              <div className="pollar-ramp-done">
                <span className="pollar-ramp-done-mark" aria-hidden>
                  <svg width="30" height="30" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M3 8.5 6.5 12 13 4.5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <h3 className="pollar-ramp-done-title">{screens[shownScreen]!.title}</h3>
                <p className="pollar-ramp-payment-note">{doneText(screens[shownScreen]!)}</p>
              </div>
              {screenRows(screens[shownScreen]!).length > 0 && (
                <TxReview
                  data={{ title: '', kind: 'other', rows: screenRows(screens[shownScreen]!) }}
                  open={doneDetailsOpen}
                  onToggle={() => setDoneDetailsOpen((open) => !open)}
                  language={language}
                />
              )}
              {doneDetailsOpen && paidQr(screens[shownScreen]!) && (
                <div className="pollar-ramp-paid-qr">
                  <span className="pollar-ramp-payment-label">{copy.paymentQr}</span>
                  {paidQr(screens[shownScreen]!)!.inlineSafe ? (
                    <div
                      className="pollar-ramp-qr"
                      aria-label={copy.paymentQr}
                      dangerouslySetInnerHTML={{ __html: paidQr(screens[shownScreen]!)!.data }}
                    />
                  ) : (
                    <img src={scannableImageSrc(paidQr(screens[shownScreen]!)!)} alt={copy.paymentQr} />
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              {shown && (
                <h3 className="pollar-ramp-screen-title" data-status={shown.status}>
                  {cancelledText ?? (askedInstead ? view.title : shown.title)}
                </h3>
              )}
              {shown?.status === 'failed' && shown.leg.failure && !cancelledText && (
                <p className="pollar-ramp-field-error">{rampFailureReason(shown.leg.failure, language)}</p>
              )}

              {shown?.preparing && !settled && !order.failure && (
                <div className="pollar-ramp-wait">
                  <span className="pollar-spinner" aria-label={copy.inProgress} />
                  <p className="pollar-ramp-payment-note">{copy.screens.preparing}</p>
                </div>
              )}
              {shown?.kind === 'wait' && !settled && !order.failure && (
                <div className="pollar-ramp-wait">
                  <span className="pollar-spinner" aria-label={copy.inProgress} />
                  {rampLegTimeLeft(shown.leg, now) !== null && (
                    <span className="pollar-ramp-leg-eta">{copy.timeLeft(rampLegTimeLeft(shown.leg, now)!)}</span>
                  )}
                  {rampLegNote(shown.leg, language) && (
                    <p className="pollar-ramp-payment-note">{rampLegNote(shown.leg, language)}</p>
                  )}
                  <p className="pollar-ramp-payment-note">{copy.screens.updatesItself}</p>
                </div>
              )}
              {shown && shown.steps.length > 1 && !settled && (
                <ol className="pollar-ramp-screen-steps">
                  {shown.steps.map((s) => (
                    <li key={s.kind} className="pollar-ramp-step" data-status={s.status}>
                      <span className="pollar-ramp-step-title">{rampStepTitle(s, shown.leg, language)}</span>
                      <span className="pollar-ramp-step-state">
                        {s.status === 'confirming' && <span className="pollar-spinner pollar-spinner-sm" aria-hidden />}
                        {rampStepStatusText(s, language)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {confirmation && <InlineConfirm confirmation={confirmation} language={language} network={network} />}
              {cosignPrompt}

              {order.failure && (
                <div className="pollar-ramp-payment-field">
                  <span className="pollar-ramp-payment-label">{copy.whatToDo}</span>
                  <p className="pollar-ramp-payment-note">{rampOrderResolutionText(order, language)}</p>
                  {orderStep?.action && onOrderRequirement && (
                    <button
                      type="button"
                      className="pollar-btn-primary"
                      onClick={() => onOrderRequirement(orderStep.requirement)}
                    >
                      {orderStep.action}
                    </button>
                  )}
                  {rampFailureNeedsSupport(order.failure) && (
                    <SupportContact support={support} orderId={order.id} language={language} />
                  )}
                  {stopped && !settled && waitsOnRecovery && recoveryMissing !== false && onSetUpRecovery && (
                    <button type="button" className="pollar-btn-secondary" onClick={onSetUpRecovery}>
                      {copy.setUpRecovery}
                    </button>
                  )}
                  {stopped && !settled && waitsOnRecovery && recoveryMissing === true && (
                    <p className="pollar-ramp-payment-note">{copy.recoveryNote}</p>
                  )}
                  {canRequote && onRequote && (
                    <button type="button" className="pollar-btn-primary" disabled={requoting} onClick={onRequote}>
                      {requoting && <span className="pollar-spinner pollar-spinner-sm" />} {copy.newQuote}
                    </button>
                  )}
                  {stopped && !settled && order.failure.resolutionOwner === 'END_USER' && !asksNewQuote && onRetryOrder && (
                    <button
                      type="button"
                      className="pollar-btn-primary"
                      disabled={retrying || (waitsOnRecovery && recoveryMissing === true)}
                      onClick={onRetryOrder}
                    >
                      {retrying ? (
                        <>
                          <span className="pollar-spinner pollar-spinner-sm" /> {copy.tryingAgain}
                        </>
                      ) : (
                        copy.tryAgain
                      )}
                    </button>
                  )}
                </div>
              )}
              {!settled && view.simulated && view.link && (
                <div className="pollar-ramp-sandbox">
                  <p className="pollar-ramp-sandbox-note">{copy.sandboxNotice}</p>
                  <a
                    className="pollar-btn-primary pollar-ramp-hosted-link"
                    href={view.link}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {view.linkLabel}
                  </a>
                  {paidButton}
                </div>
              )}
              {!settled && payLeft !== null && (
                <p className="pollar-ramp-payment-note" role="timer">
                  {payLeft > 0 ? copy.payWithin(rampCountdown(payLeft)) : copy.windowClosed}
                </p>
              )}
              {!settled && view.scannable && (
                <div className="pollar-ramp-payment-field">
                  <span className="pollar-ramp-payment-label">{copy.paymentQr}</span>
                  <div className="pollar-ramp-payment-value">
                    {view.scannable.image.inlineSafe ? (
                      <div
                        className="pollar-ramp-qr"
                        aria-label={copy.paymentQr}
                        dangerouslySetInnerHTML={{ __html: view.scannable.image.data }}
                      />
                    ) : (
                      <img
                        src={scannableImageSrc(view.scannable.image)}
                        alt={copy.paymentQr}
                        style={{ width: '100%', maxWidth: 220, height: 'auto', display: 'block', margin: '0 auto' }}
                      />
                    )}
                  </div>
                  <SaveQrButton
                    image={view.scannable.image}
                    fileName={qrFileName}
                    labels={{
                      save: copy.screens.saveQr,
                      saving: copy.screens.savingQr,
                      saved: copy.screens.savedQr,
                      failed: copy.screens.saveQrFailed,
                    }}
                  />
                </div>
              )}
              {!settled && view.codeMissing && (
                <p className="pollar-ramp-payment-note" style={{ color: 'var(--pollar-error-text)' }}>
                  {copy.codeMissing}
                </p>
              )}
              {!settled && view.scannable?.payload && view.scannable.payloadLabel && (
                <div className="pollar-ramp-payment-field">
                  <span className="pollar-ramp-payment-label">{view.scannable.payloadLabel}</span>
                  <div className="pollar-ramp-payment-value">
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <code style={{ flex: 1, wordBreak: 'break-all' }}>{view.scannable.payload}</code>
                      <CopyButton
                        value={view.scannable.payload}
                        label={copy.copyLabel(view.scannable.payloadLabel)}
                        language={language}
                      />
                    </span>
                  </div>
                </div>
              )}
              {!settled && view.pasteCode && (
                <div className="pollar-ramp-payment-field">
                  <span className="pollar-ramp-payment-label">{view.pasteCode.label}</span>
                  <div className="pollar-ramp-payment-value">
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <code style={{ flex: 1, wordBreak: 'break-all' }}>{view.pasteCode.value}</code>
                      <CopyButton
                        value={view.pasteCode.value}
                        label={copy.copyLabel(view.pasteCode.label)}
                        language={language}
                      />
                    </span>
                  </div>
                </div>
              )}
              {!settled &&
                view.details.map((d) => (
                  <div key={d.label} className="pollar-ramp-payment-field">
                    <span className="pollar-ramp-payment-label">{d.label}</span>
                    <div className="pollar-ramp-payment-value">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <code style={{ flex: 1, wordBreak: 'break-all' }}>{d.value}</code>
                        <CopyButton value={d.value} label={copy.copyLabel(d.label)} language={language} />
                      </span>
                    </div>
                  </div>
                ))}

              {!settled && view.action?.kind === 'FIAT_PAYMENT' && view.note && (
                <p className="pollar-ramp-payment-note">{view.note}</p>
              )}
              {!settled && !view.simulated && paidButton}

              {!settled && view.canSign && (
                <button type="button" className="pollar-btn-primary" disabled={signing} onClick={onSign}>
                  {signing ? copy.waitingWallet : copy.authorize}
                </button>
              )}
              {!settled && view.action?.kind === 'SIGNATURE' && !view.canSign && (
                <p className="pollar-ramp-payment-note">{copy.preparingSignature}</p>
              )}
              {!settled && view.canApprove && !cosignPrompt && approvalLoading && (
                <div className="pollar-ramp-wait">
                  <span className="pollar-spinner" aria-hidden />
                  <p className="pollar-ramp-payment-note">{copy.preparingApproval}</p>
                </div>
              )}
              {!settled && view.canApprove && !cosignPrompt && !approvalLoading && (
                <button type="button" className="pollar-btn-primary" onClick={onApprove}>
                  {copy.approveOnDevice}
                </button>
              )}
              {!settled && order.pendingAction?.kind === 'KYC' && view.link && view.note && (
                <p className="pollar-ramp-payment-note">{view.note}</p>
              )}
              {!settled && view.link && !view.simulated && (
                <a
                  className="pollar-btn-primary pollar-ramp-hosted-link"
                  href={view.link}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {view.linkLabel}
                </a>
              )}
              {!settled && order.pendingAction?.kind === 'KYC' && !view.link && (
                <p className="pollar-ramp-payment-note">{view.note ?? copy.providerReviewing}</p>
              )}
              {pollTrouble && !settled && <p className="pollar-ramp-payment-note">{copy.serverTrouble}</p>}
              {!settled && !order.pendingAction && (order.state === 'processing' || order.state === 'settling_onchain') && (
                <p className="pollar-ramp-payment-note">{copy.processingNote}</p>
              )}
              {!settled &&
                order.legs.some(
                  (leg) => leg.failure?.code === 'PROVIDER_UNAVAILABLE' && leg.failure.resolutionAction === 'automatic_retry',
                ) && <p className="pollar-ramp-payment-note">{copy.providerRetrying}</p>}
              {errorMsg && <p className="pollar-ramp-field-error">{errorMsg}</p>}
            </>
          )}
          {settled && (
            <button type="button" className="pollar-btn-secondary" onClick={onNewOrder}>
              {order.state !== 'completed' ? copy.startAnother : order.direction === 'ONRAMP' ? copy.buyAgain : copy.sellAgain}
            </button>
          )}
        </div>
      )}

      {step === 'error' && (
        <>
          <div className="pollar-modal-error">{errorMsg ?? copy.somethingWrong}</div>
          {/* The header's close button closes a modal; an inline widget has nothing to close. */}
          <div className="pollar-modal-actions">
            <button type="button" className="pollar-btn-primary" onClick={onRetry}>
              {copy.tryAgain}
            </button>
          </div>
        </>
      )}

      <PollarModalFooter />
    </div>
  );
}

/** Where the user reaches the app's support, and the order id to quote; only the id when the app set no contact. */
function SupportContact({
  support,
  orderId,
  language,
}: {
  support: PollarSupportContact | null;
  orderId: string;
  language: PollarLanguage;
}) {
  const copy = rampSupportCopy(language);
  // Only https: the contact comes from the app's config and lands in an href.
  const url = support?.url && /^https:\/\//i.test(support.url) ? support.url : null;
  const email = support?.email && /^[^\s@]+@[^\s@]+$/.test(support.email) ? support.email : null;
  return (
    <div className="pollar-ramp-support">
      {(url || email) && (
        <div className="pollar-ramp-support-links">
          {url && (
            <a className="pollar-btn-secondary" href={url} target="_blank" rel="noopener noreferrer">
              {copy.action}
            </a>
          )}
          {email && (
            <a className="pollar-ramp-support-email" href={`mailto:${email}?subject=${encodeURIComponent(orderId)}`}>
              {email}
            </a>
          )}
        </div>
      )}
      <div className="pollar-ramp-support-order">
        <span>{copy.orderId}</span>
        <code>{orderId}</code>
        <CopyButton value={orderId} language={language} />
      </div>
    </div>
  );
}

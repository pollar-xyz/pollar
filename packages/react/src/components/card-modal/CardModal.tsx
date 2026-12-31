'use client';

import {
  CARD_ISSUE_IN_PROGRESS_CODE,
  isPollarApiError,
  isPollarNetworkError,
  isTransientFailure,
  startBackoffPoll,
  type CardBalance,
  type CardDepositAddress,
  type CardFunding,
  type CardFundingChain,
  type CardFundingRoute,
  type CardHolder,
  type CardIncomeRange,
  type CardInfo,
  type CardKycInput,
  type CardOccupation,
  type CardProvider,
  type CardRequirements,
  type CardSecrets,
  type CardTransaction,
  type PollarLanguage,
} from '@pollar/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { failureText } from '../../lib/error-text';
import { useChains } from '../../useChains';
import { useWalletAvailable } from '../../useWalletAvailable';
import { seededAmount } from '../../modal-options';
import { AmountField } from '../AmountField';
import { ChainSelect } from '../ChainSelect';
import { SECRET_CLIPBOARD_MS } from '../../clipboard';
import { CopyButton, PollarModalFooter } from '../commons';
import { KycModal } from '../kyc-modal/KycModal';
import { buildModalCssVars, modalChrome } from '../modal-theme';
import { ProviderRegistrationModal } from '../provider-registration-modal/ProviderRegistrationModal';
import { RegistryCheckModal } from '../registry-check-modal/RegistryCheckModal';
import { RequirementFormModal } from '../requirement-form-modal/RequirementFormModal';
import { BRIDGE_COPY } from '../bridge-modal/bridge-copy';
import { signStepWithWallet } from '../bridge-modal/BridgeModal';
import { CARD_COPY, CREDIT_DELAYED, fundingProblemText, type CardCopy } from './card-copy';
import {
  blockedStepMessage,
  cardStage,
  noCardStepsRoute,
  pendingFromRequirement,
  requiredCardStep,
  type PendingCardStep,
} from './card-kyc';
import '../shared.css';
import '../send-modal/SendModal.css';
import './CardModal.css';
import { PollarOverlay } from '../PollarOverlay';
import { PollarSelect } from '../PollarSelect';
import { useInlineConfirmation } from '../../useInlineConfirmation';
import { InlineConfirm } from '../confirm-modal/InlineConfirm';
import { OutcomeIcon } from '../signing-marks';
import { dialogProps } from '../dialog-props';

/** Where the card modal opens: a starting point the user can change. An option the user cannot use is left out. */
export interface CardModalOptions {
  /** 'fund' opens the funding panel once the user's card has loaded; a user without a card stays on the card screen. */
  panel?: 'fund';
  amount?: string;
  /** Network to fund from, when it is one the user can fund from. */
  chain?: CardFundingChain;
  /** Called with each funding the user sends from the modal. */
  onFunded?: (funding: CardFunding) => void;
}

interface CardModalProps {
  onClose: () => void;
  initial?: CardModalOptions | undefined;
}

/** How often the holder is re-read while the provider's identity verification is pending. */
const KYC_POLL_MS = 5000;
/** How long the revealed number stays on screen. */
const REVEAL_MS = 30_000;
const TX_LIMIT = 10;
/** How often fundings in flight are re-read while the funding panel is open. */
const FUNDING_POLL_MS = 5_000;
const FUNDING_INFLIGHT = new Set(['CREATED', 'SENT', 'BURNED', 'ATTESTED', 'MINTED']);

/** Only unique among the user's fundings, which is all the server compares it against; not a secret. */
function newFundingKey(): string {
  return `fund-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Only unique among the user's card issues, which is all the server compares it against; not a secret. */
function newIssueKey(): string {
  return `issue-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * An issue the server says is still unanswered is sent again with its key this many times, this far apart:
 * together past the 20s the server gives the provider to answer.
 */
const ISSUE_REPEATS = 5;
const ISSUE_REPEAT_WAIT_MS = 4_000;

/** The states a funding in flight goes through, by its route: the step is the position. */
const FUNDING_STEPS: Record<CardFunding['route'], string[]> = {
  CCTP: ['CREATED', 'BURNED', 'ATTESTED', 'MINTED'],
  DIRECT: ['CREATED', 'SENT'],
};

const INCOME_RANGES: CardIncomeRange[] = ['0-1000', '1000-5000', '5000-10000', '10000+'];

const KYC_PENDING = new Set(['PENDING', 'NEEDS_ACTION', 'IN_REVIEW']);
const KYC_FINAL = new Set(['DENIED', 'LOCKED', 'CANCELED']);

const emptyKyc: CardKycInput = {
  firstName: '',
  lastName: '',
  birthDate: '',
  nationalId: '',
  countryOfIssue: '',
  phoneCountryCode: '',
  phoneNumber: '',
  occupation: '',
  annualSalary: '1000-5000',
  accountPurpose: 'Personal expenses',
  expectedMonthlyVolume: '1000-5000',
  address: { line1: '', line2: '', city: '', region: '', postalCode: '', countryCode: '' },
};

function usd(cents: number | null | undefined, language: PollarLanguage): string {
  if (cents === null || cents === undefined) return '-';
  return (cents / 100).toLocaleString(language, { style: 'currency', currency: 'USD' });
}

function money(amount: string, currency: string, language: PollarLanguage): string {
  const n = Number(amount);
  try {
    return n.toLocaleString(language, { style: 'currency', currency });
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}

/**
 * A typed amount as a plain decimal: digits and one separator. A comma is the decimal key of a Spanish or Portuguese
 * keypad, so it is read as the point; dropped, "10,50" would be sent as 1050.
 */
function decimalInput(value: string): string {
  const [whole = '', ...rest] = value
    .replace(/,/g, '.')
    .replace(/[^0-9.]/g, '')
    .split('.');
  return rest.length ? `${whole}.${rest.join('')}` : whole;
}

function groupPan(pan: string): string {
  return pan
    .replace(/\s+/g, '')
    .replace(/(.{4})/g, '$1 ')
    .trim();
}

/** The catalog's sentence for a code it knows, then the provider's own words, then `fallback`: never a bare code. */
function errorText(e: unknown, fallback: string, copy: CardCopy, language: PollarLanguage): string {
  if (isPollarApiError(e)) {
    const known = copy.errors[e.code];
    if (known) return known;
    // A funding custody refused or the wallet cannot pay: its reason, not custody's sentence.
    if (e.code === 'SDK_CARDS_FUNDING_WALLET_NOT_READY') {
      const { reason, code, message } = e.body;
      if (reason === 'insufficient_usdc') return copy.fundingProblem.noBalance;
      if (reason === 'build_failed' || reason === 'payment_rejected') {
        return fundingProblemText(
          `${typeof code === 'string' ? code : ''}: ${typeof message === 'string' ? message : ''}`,
          copy,
        );
      }
    }
    const providerMessage = e.body.providerMessage;
    if (typeof providerMessage === 'string' && providerMessage) return providerMessage;
    const message = e.body.message;
    if (typeof message === 'string' && message) return message;
    // A funding payment that could not be signed or sent fails with a transaction code: its sentence, when it has one.
    return failureText(e, language, fallback);
  }
  if (isPollarNetworkError(e)) return copy.networkError;
  return e instanceof Error && e.message ? e.message : fallback;
}

export function CardModal({ onClose, initial }: CardModalProps) {
  const { getClient, styles, wallet } = usePollar();
  const language = useModalLanguage();
  const copy = CARD_COPY[language];
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides);

  const [providers, setProviders] = useState<CardProvider[] | null>(null);
  const [holder, setHolder] = useState<CardHolder | null | undefined>(undefined);
  // undefined while loading and after a read that failed; null when the server has no steps route.
  const [requirements, setRequirements] = useState<CardRequirements | null | undefined>(undefined);
  const [pendingStep, setPendingStep] = useState<PendingCardStep | null>(null);
  const stepAttempt = useRef<PendingCardStep | null>(null);
  const [cards, setCards] = useState<CardInfo[] | null>(null);
  const [balance, setBalance] = useState<CardBalance | null>(null);
  const [transactions, setTransactions] = useState<CardTransaction[] | null>(null);
  const [deposit, setDeposit] = useState<CardDepositAddress[] | null>(null);
  const [fundings, setFundings] = useState<CardFunding[] | null>(null);
  const [fundAmount, setFundAmount] = useState(() => seededAmount(initial?.amount));
  // Bumped by "Try again" after the first load failed: runs that load once more.
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  // One key per funding the user means to make: a double click or a retry after
  // a lost response gets that funding back instead of paying twice.
  const fundKey = useRef<string | null>(null);
  // One key per card the user asks for, kept while that ask may still have issued it and dropped when the
  // nickname changes: a second tap after a lost response gets that card back instead of a second one.
  const issueIntent = useRef<{ key: string; nickname: string } | null>(null);
  const [fundChain, setFundChain] = useState<CardFundingChain | null>(initial?.chain ?? null);
  const [fundRoutes, setFundRoutes] = useState<CardFundingRoute[] | null>(null);
  // Until the card loads: whether to open its funding panel then.
  const fundPanelSeed = useRef(initial?.panel === 'fund');
  const [showManual, setShowManual] = useState(false);
  const [occupations, setOccupations] = useState<CardOccupation[]>([]);
  const [kyc, setKyc] = useState<CardKycInput>(emptyKyc);
  const [terms, setTerms] = useState(false);
  const [nickname, setNickname] = useState('');
  const [secrets, setSecrets] = useState<CardSecrets | null>(null);
  const [panel, setPanel] = useState<'card' | 'fund'>('card');
  const [busy, setBusy] = useState<string | null>(null);
  // An issue request ended with no answer and the cards were not read since: a card may exist.
  const [issueUnconfirmed, setIssueUnconfirmed] = useState(false);
  // The funding's signature is confirmed in the panel that sends it, not in a prompt over the modal.
  const confirmation = useInlineConfirmation(busy === 'fund-send');
  // The funding sent from this panel: its outcome strip sits under the button that sent it.
  const [sentFundingId, setSentFundingId] = useState<string | null>(null);
  // The funding whose payment the device has not approved yet: nothing moves until it does.
  const [unapprovedFundingId, setUnapprovedFundingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const provider = providers?.[0] ?? null;
  const fundingAsset = provider?.fundingAssets[0] ?? 'USDC';
  // The chains Pollar found a route from: a wallet of the user's, on a chain the app enabled.
  const appOrder = useChains().chains;
  const fundChains = (fundRoutes ?? []).map((route) => route.source).sort((a, b) => appOrder.indexOf(a) - appOrder.indexOf(b));
  const selectedFundChain = (fundChain && fundChains.includes(fundChain) ? fundChain : null) ?? fundChains[0] ?? 'STELLAR';
  const selectedRoute = fundRoutes?.find((route) => route.source === selectedFundChain);
  const fundAvailable = useWalletAvailable(panel === 'fund' ? { chain: selectedFundChain, code: fundingAsset } : null);
  const card = cards?.[0] ?? null;
  const expiry = card?.expMonth && card.expYear ? `${card.expMonth}/${card.expYear.slice(-2)}` : null;

  // Read by the first load's error: a language that settles later must not load the card again.
  const copyRef = useRef(copy);
  copyRef.current = copy;
  const languageRef = useRef(language);
  languageRef.current = language;

  // --- Loading ----------------------------------------------------------------
  const loadHolder = useCallback(async () => {
    const h = await getClient().getCardHolder();
    setHolder(h);
    return h;
  }, [getClient]);

  /**
   * The platform's steps for the provider. Null only when the server has no steps route; any other failed read
   * throws, so the modal never takes "could not read" for "no steps".
   */
  const loadRequirements = useCallback(
    async (cardProviderId: string) => {
      try {
        const r = await getClient().getCardRequirements({ cardProviderId });
        setRequirements(r);
        return r;
      } catch (e) {
        if (!noCardStepsRoute(e)) throw e;
        setRequirements(null);
        return null;
      }
    },
    [getClient],
  );

  const loadCardData = useCallback(async () => {
    const client = getClient();
    const list = await client.getCards();
    if (list.length === 0) {
      setCards(list);
      return list;
    }
    // The card, its balance and its movements land together: no card shown with an empty balance first.
    const [b, tx] = await Promise.all([client.getCardBalance(), client.getCardTransactions({ limit: TX_LIMIT })]);
    setBalance(b);
    setTransactions(tx.transactions);
    setCards(list);
    return list;
  }, [getClient]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ps = await getClient().getCardProviders();
        if (cancelled) return;
        setProviders(ps);
        if (ps.length === 0) return;
        const [h] = await Promise.all([loadHolder(), loadRequirements(ps[0]!.id)]);
        if (cancelled) return;
        if (h?.kycStatus === 'APPROVED') await loadCardData();
      } catch (e) {
        if (!cancelled) {
          setProviders((cur) => cur ?? []);
          setError(errorText(e, copyRef.current.failed.load, copyRef.current, languageRef.current));
          setLoadFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getClient, loadHolder, loadRequirements, loadCardData, loadAttempt]);

  const retryLoad = () => {
    setLoadFailed(false);
    setError('');
    setLoadAttempt((n) => n + 1);
  };

  const stage = cardStage(holder, requirements);

  // Prefill the provider's own KYC form from the session profile when it is the next step.
  useEffect(() => {
    if (stage !== 'provider-form') return;
    const profile = getClient().getUserProfile();
    setKyc((k) => ({
      ...k,
      firstName: k.firstName || profile?.first_name || '',
      lastName: k.lastName || profile?.last_name || '',
    }));
    getClient()
      .getCardOccupations()
      .then(setOccupations)
      .catch(() => setOccupations([]));
  }, [stage, getClient]);

  // The provider's verification in progress: re-read the holder until it settles.
  const kycPending = holder ? KYC_PENDING.has(holder.kycStatus) : false;
  useEffect(() => {
    if (!kycPending) return;
    return startBackoffPoll(async () => {
      const h = await loadHolder();
      if (h?.kycStatus === 'APPROVED') void loadCardData();
    }, KYC_POLL_MS);
  }, [kycPending, loadHolder, loadCardData]);

  useEffect(
    () => () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
    },
    [],
  );

  // --- Actions ------------------------------------------------------------------
  function openStep(step: PendingCardStep) {
    stepAttempt.current = step;
    setPendingStep(step);
  }

  async function run(key: string, work: () => Promise<void>, fallback: string) {
    if (busy) return;
    setBusy(key);
    setError('');
    try {
      await work();
    } catch (e) {
      // A step the platform asks for opens in place of the modal; anything else is shown.
      const step = requiredCardStep(e);
      if (step) openStep(step);
      else setError(errorText(e, fallback, copy, language));
    } finally {
      setBusy(null);
    }
  }

  /** After a step: re-read where the user stands and, when the provider registered them, their holder. */
  async function afterStep() {
    if (!provider) return;
    const [h, r] = await Promise.all([loadHolder(), loadRequirements(provider.id)]).catch((e) => {
      setLoadFailed(true);
      throw e;
    });
    if (h?.kycStatus === 'APPROVED') await loadCardData();
    if (r?.next && !blockedStepMessage(r.next, copy.blocked)) openStep(pendingFromRequirement(provider.id, r.next));
  }

  /** The user's first move: the next platform step when one is pending, else the provider sign-up. */
  const start = () =>
    run(
      'start',
      async () => {
        if (!provider) return;
        if (requirements?.next) {
          openStep(pendingFromRequirement(provider.id, requirements.next));
          return;
        }
        // Signed up but not past the steps: read where the user stands again and open what is pending.
        if (holder) return afterStep();
        setHolder(await getClient().createCardHolder());
      },
      copy.failed.start,
    );

  const sendKyc = () =>
    run(
      'kyc',
      async () => {
        const address = { ...kyc.address };
        if (!address.line2) delete address.line2;
        setHolder(await getClient().submitCardKyc({ termsAccepted: terms, kyc: { ...kyc, address } }));
      },
      copy.failed.submit,
    );

  const issue = () =>
    run(
      'issue',
      async () => {
        const name = nickname.trim();
        if (issueIntent.current?.nickname !== name) issueIntent.current = { key: newIssueKey(), nickname: name };
        const { key } = issueIntent.current;
        for (let repeats = 0; ; repeats++) {
          try {
            await getClient().issueCard({ ...(name ? { nickname: name } : {}), idempotencyKey: key });
            break;
          } catch (e) {
            const unanswered = isPollarApiError(e) && e.code === CARD_ISSUE_IN_PROGRESS_CODE;
            if (!unanswered && !isTransientFailure(e)) {
              // The server refused, so this key issued nothing: the next issue is a new one.
              issueIntent.current = null;
              throw e;
            }
            // A request that got no answer, or whose first send has none yet, may have issued the card:
            // issuing is offered again only after a read that shows no card.
            setIssueUnconfirmed(true);
            const list = await loadCardData();
            setIssueUnconfirmed(false);
            if (list.length > 0) {
              issueIntent.current = null;
              return;
            }
            // No answer: the button returns and its next tap sends this key again.
            if (!unanswered) throw e;
            // The server holds this key for good once its request ended unanswered, so the same key goes again
            // only this many times; then a tap is a new issue.
            if (repeats >= ISSUE_REPEATS) {
              issueIntent.current = null;
              if (mounted.current) setError(copy.issueNotConfirmed);
              return;
            }
            await new Promise((resolve) => setTimeout(resolve, ISSUE_REPEAT_WAIT_MS));
            if (!mounted.current) return;
          }
        }
        issueIntent.current = null;
        await loadCardData();
      },
      copy.failed.issue,
    );

  const confirmIssue = () =>
    run(
      'refresh',
      async () => {
        await loadCardData();
        setIssueUnconfirmed(false);
      },
      copy.failed.refresh,
    );

  /** "I am done": reads the holder now and, once approved, the card with it, so an approval never ends on a spinner. */
  const checkVerification = () =>
    run(
      'refresh',
      async () => {
        const h = await loadHolder();
        if (h?.kycStatus === 'APPROVED') await loadCardData();
      },
      copy.failed.refresh,
    );

  const refresh = () =>
    run(
      'refresh',
      async () => {
        await loadCardData();
      },
      copy.failed.refresh,
    );

  const reveal = () =>
    run(
      'reveal',
      async () => {
        if (!card) return;
        const s = await getClient().revealCardSecrets(card.id);
        setSecrets(s);
        if (revealTimer.current) clearTimeout(revealTimer.current);
        revealTimer.current = setTimeout(() => setSecrets(null), REVEAL_MS);
      },
      copy.failed.reveal,
    );

  const openFund = () =>
    run(
      'fund',
      async () => {
        const [list, routes] = await Promise.all([getClient().listCardFundings(), getClient().getCardFundingRoutes()]);
        setFundings(list);
        setFundRoutes(routes);
        setPanel('fund');
      },
      copy.failed.loadFundings,
    );

  useEffect(() => {
    if (!card || !fundPanelSeed.current) return;
    fundPanelSeed.current = false;
    void openFund();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the card arrives
  }, [card]);

  const fund = () =>
    run(
      'fund-send',
      async () => {
        setSentFundingId(null);
        fundKey.current ??= newFundingKey();
        let outcome;
        try {
          const client = getClient();
          outcome = await client.fundCard({
            amount: fundAmount.trim(),
            chain: selectedFundChain,
            idempotencyKey: fundKey.current,
            signBridgeStep: (transferId, actionId) => signStepWithWallet(client, transferId, actionId, BRIDGE_COPY[language]),
          });
        } catch (e) {
          // The server answered, so the next attempt is a new funding; without an answer it keeps the key.
          if (isPollarApiError(e)) fundKey.current = null;
          throw e;
        }
        fundKey.current = null;
        if (outcome.status === 'cancelled') {
          setError(copy.notSigned);
          return;
        }
        setFundings((cur) => [outcome.funding, ...(cur ?? []).filter((f) => f.id !== outcome.funding.id)]);
        setSentFundingId(outcome.funding.id);
        setUnapprovedFundingId(outcome.status === 'cosign_pending' ? outcome.funding.id : null);
        setFundAmount('');
        initial?.onFunded?.(outcome.funding);
      },
      copy.failed.fund,
    );

  const showManualAddress = () =>
    run(
      'fund-manual',
      async () => {
        if (!deposit) setDeposit(await getClient().getCardDepositAddresses());
        setShowManual(true);
      },
      copy.failed.loadDeposit,
    );

  // Fundings move on their own server-side; keep the panel honest while any is in flight.
  const fundingsRef = useRef(fundings);
  fundingsRef.current = fundings;
  const fundingsInflight = (fundings ?? []).some((f) => FUNDING_INFLIGHT.has(f.status));
  useEffect(() => {
    if (panel !== 'fund' || !fundingsInflight) return;
    return startBackoffPoll(async () => {
      const next = await getClient().listCardFundings();
      const previous = fundingsRef.current;
      setFundings(next);
      // A funding that just got credited moves the card's balance: re-read it.
      const credited = next.some((f) => f.status === 'CREDITED' && previous?.find((p) => p.id === f.id)?.status !== 'CREDITED');
      if (credited) void loadCardData().catch(() => {});
    }, FUNDING_POLL_MS);
  }, [panel, fundingsInflight, getClient, loadCardData]);

  const field = (
    key: keyof Omit<CardKycInput, 'address' | 'email'>,
    label: string,
    extra: Partial<JSX.IntrinsicElements['input']> = {},
  ) => (
    <label className="pollar-send-field">
      <span className="pollar-send-label">{label}</span>
      <input
        className="pollar-input"
        value={kyc[key] as string}
        onChange={(e) => setKyc((k) => ({ ...k, [key]: e.target.value }))}
        {...extra}
      />
    </label>
  );

  const addressField = (
    key: keyof CardKycInput['address'],
    label: string,
    extra: Partial<JSX.IntrinsicElements['input']> = {},
  ) => (
    <label className="pollar-send-field">
      <span className="pollar-send-label">{label}</span>
      <input
        className="pollar-input"
        value={kyc.address[key] ?? ''}
        onChange={(e) => setKyc((k) => ({ ...k, address: { ...k.address, [key]: e.target.value } }))}
        {...extra}
      />
    </label>
  );

  const rangeField = (key: 'annualSalary' | 'expectedMonthlyVolume', label: string) => (
    <label className="pollar-send-field">
      <span className="pollar-send-label">{label}</span>
      <PollarSelect
        aria-label={label}
        value={kyc[key]}
        onChange={(value) => setKyc((k) => ({ ...k, [key]: value as CardIncomeRange }))}
        options={INCOME_RANGES.map((range) => ({ value: range, label: copy.incomeRanges[range] }))}
      />
    </label>
  );

  const kycComplete =
    kyc.firstName &&
    kyc.lastName &&
    /^\d{4}-\d{2}-\d{2}$/.test(kyc.birthDate) &&
    kyc.nationalId &&
    kyc.countryOfIssue.length === 2 &&
    kyc.phoneCountryCode &&
    kyc.phoneNumber &&
    kyc.occupation &&
    kyc.accountPurpose &&
    kyc.address.line1 &&
    kyc.address.city &&
    kyc.address.region &&
    kyc.address.postalCode &&
    kyc.address.countryCode.length === 2;

  // --- Platform steps, in place of the modal -------------------------------------
  // The modal's state stays while a step is open, so cancelling returns to the same screen.
  if (pendingStep) {
    const close = () => {
      stepAttempt.current = null;
      setPendingStep(null);
    };
    const done = () => {
      // Ignore a step that finishes after it was cancelled or replaced.
      if (stepAttempt.current !== pendingStep) return;
      close();
      void run('after-step', afterStep, copy.failed.refresh);
    };
    const progress = pendingStep.progress ? { progress: pendingStep.progress } : {};
    if (pendingStep.type === 'FORM') {
      return <RequirementFormModal formId={pendingStep.optionId} {...progress} onClose={close} onSubmitted={done} />;
    }
    if (pendingStep.type === 'REGISTRY_CHECK') {
      return (
        <RegistryCheckModal
          optionId={pendingStep.optionId}
          {...progress}
          onClose={close}
          onApproved={done}
          onVerifyAgain={(optionId) => openStep({ ...pendingStep, type: 'KYC', optionId })}
        />
      );
    }
    if (pendingStep.type === 'PROVIDER_REGISTRATION') {
      return (
        <ProviderRegistrationModal
          cardProviderId={pendingStep.cardProviderId}
          {...progress}
          onClose={close}
          onRegistered={done}
        />
      );
    }
    return (
      <KycModal
        cardProviderId={pendingStep.cardProviderId}
        providerId={pendingStep.optionId}
        onClose={close}
        onApproved={done}
      />
    );
  }

  // --- Render -------------------------------------------------------------------
  // An approved holder also waits for its card data, so the modal never shows blank between the holder and the card.
  const loading =
    providers === null ||
    (providers.length > 0 && (holder === undefined || requirements === undefined)) ||
    (holder?.kycStatus === 'APPROVED' && cards === null && !error);
  const blocked = requirements?.next ? blockedStepMessage(requirements.next, copy.blocked) : null;
  const stepsPending = !!requirements?.next;
  const title = panel === 'fund' ? copy.title.addFunds : card ? (card.nickname ?? copy.title.yourCard) : copy.title.getCard;

  const sentFunding = fundings?.find((f) => f.id === sentFundingId) ?? null;
  const earlierFundings = (fundings ?? []).filter((f) => f.id !== sentFundingId);
  return (
    <PollarOverlay style={overlayStyle} onClick={busy === 'fund-send' ? undefined : onClose}>
      <div
        className="pollar-modal-card pollar-card-modal"
        {...dialogProps(title)}
        data-theme={theme}
        style={cssVars}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pollar-modal-header">
          <div className="pollar-send-header-left">
            {panel === 'fund' && (
              <button type="button" className="pollar-modal-close" onClick={() => setPanel('card')} aria-label={copy.back}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
            <h2 className="pollar-modal-title">{title}</h2>
          </div>
          <div className="pollar-modal-header-actions">
            {card && panel === 'card' && (
              <button
                type="button"
                className="pollar-modal-close"
                onClick={() => void refresh()}
                disabled={busy !== null}
                aria-label={copy.refresh}
              >
                <svg
                  className={busy === 'refresh' ? 'pollar-modal-refresh-icon pollar-spinning' : 'pollar-modal-refresh-icon'}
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
            )}
            <button type="button" className="pollar-modal-close" onClick={onClose} aria-label={copy.close}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        {loading && !loadFailed && (
          <div className="pollar-loading-block">
            <div className="pollar-spinner" />
          </div>
        )}

        {!loading && providers?.length === 0 && !loadFailed && (
          <div className="pollar-modal-error">{copy.unavailableForApp}</div>
        )}
        {!loading && provider && !provider.available && <div className="pollar-modal-error">{copy.unavailableNow}</div>}

        {/* Step 1: the platform's steps, then the provider sign-up */}
        {!loading && provider && provider.available && stage === 'steps' && (
          <>
            <p>{copy.intro(provider.cardLabel ?? copy.defaultCardName(provider.name), !!wallet)}</p>
            {requirements && requirements.total > 0 && (
              <p className="pollar-card-note">{copy.stepsDone(requirements.completed, requirements.total)}</p>
            )}
            {blocked && <div className="pollar-modal-error">{blocked}</div>}
            <div className="pollar-modal-actions">
              <button
                type="button"
                className="pollar-btn-primary"
                onClick={() => void start()}
                disabled={busy !== null || !wallet || !!blocked}
              >
                {busy === 'start' ? copy.starting : stepsPending ? copy.continue : copy.start}
              </button>
            </div>
          </>
        )}

        {/* Step 2: the provider's own KYC form, when no PROVIDER_REGISTRATION step sends it for the user */}
        {!loading && provider && stage === 'provider-form' && (
          <>
            <p className="pollar-card-section-title">{copy.aboutYou}</p>
            <div className="pollar-card-grid">
              {field('firstName', copy.firstName, { autoComplete: 'given-name' })}
              {field('lastName', copy.lastName, { autoComplete: 'family-name' })}
              {field('birthDate', copy.birthDate, { placeholder: copy.datePlaceholder, autoComplete: 'bday' })}
              {field('nationalId', copy.nationalId)}
              {field('countryOfIssue', copy.idCountry, { maxLength: 2, placeholder: 'AR' })}
              <label className="pollar-send-field">
                <span className="pollar-send-label">{copy.occupation}</span>
                <PollarSelect
                  aria-label={copy.occupation}
                  value={kyc.occupation}
                  placeholder={copy.selectOccupation}
                  onChange={(value) => setKyc((k) => ({ ...k, occupation: value }))}
                  options={occupations.map((o) => ({ value: o.code, label: o.label }))}
                />
              </label>
              {field('phoneCountryCode', copy.phoneCountryCode, { placeholder: '54', inputMode: 'numeric' })}
              {field('phoneNumber', copy.phoneNumber, { placeholder: '91155551234', inputMode: 'numeric' })}
              {rangeField('annualSalary', copy.annualIncome)}
              {rangeField('expectedMonthlyVolume', copy.monthlySpend)}
              <div className="pollar-card-grid-full">{field('accountPurpose', copy.accountPurpose)}</div>
            </div>

            <p className="pollar-card-section-title">{copy.address}</p>
            <div className="pollar-card-grid">
              <div className="pollar-card-grid-full">
                {addressField('line1', copy.line1, { autoComplete: 'address-line1' })}
              </div>
              <div className="pollar-card-grid-full">
                {addressField('line2', copy.line2, { autoComplete: 'address-line2' })}
              </div>
              {addressField('city', copy.city, { autoComplete: 'address-level2' })}
              {addressField('region', copy.region, { autoComplete: 'address-level1' })}
              {addressField('postalCode', copy.postalCode, { autoComplete: 'postal-code' })}
              {addressField('countryCode', copy.country, { maxLength: 2, placeholder: 'AR' })}
            </div>

            <label className="pollar-card-terms">
              <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
              <span>
                {copy.termsPrefix}
                {provider.termsUrl ? (
                  <a className="pollar-card-link" href={provider.termsUrl} target="_blank" rel="noreferrer">
                    {copy.termsLink(provider.name)}
                  </a>
                ) : (
                  copy.termsLink(provider.name)
                )}
                .
              </span>
            </label>

            <div className="pollar-modal-actions">
              <button
                type="button"
                className="pollar-btn-primary"
                onClick={() => void sendKyc()}
                disabled={busy !== null || !terms || !kycComplete}
              >
                {busy === 'kyc' ? copy.sending : copy.continue}
              </button>
            </div>
          </>
        )}

        {/* Step 3: the provider's verification pending */}
        {!loading && holder && KYC_PENDING.has(holder.kycStatus) && (
          <>
            <p>{copy.kycPending[holder.kycStatus]}</p>
            {holder.kycReason && <p className="pollar-card-note">{holder.kycReason}</p>}
            <div className="pollar-modal-actions">
              {holder.verificationLink && (
                <a className="pollar-btn-primary" href={holder.verificationLink} target="_blank" rel="noreferrer">
                  {copy.verifyIdentity}
                </a>
              )}
              <button type="button" className="pollar-btn-secondary" onClick={() => void checkVerification()}>
                {copy.done}
              </button>
            </div>
            <p className="pollar-card-note">{copy.autoUpdate}</p>
          </>
        )}

        {/* Terminal failures */}
        {!loading && holder && KYC_FINAL.has(holder.kycStatus) && (
          <div className="pollar-modal-error">
            {copy.kycFinal[holder.kycStatus]}
            {holder.kycReason ? ` ${holder.kycReason}` : ''}
          </div>
        )}

        {/* Step 4: approved, no card yet */}
        {!loading && provider && holder?.kycStatus === 'APPROVED' && cards !== null && !card && issueUnconfirmed && (
          <>
            <p>{copy.issueUnconfirmed}</p>
            <div className="pollar-modal-actions">
              <button type="button" className="pollar-btn-primary" onClick={() => void confirmIssue()} disabled={busy !== null}>
                {copy.checkCard}
              </button>
            </div>
          </>
        )}
        {!loading && provider && holder?.kycStatus === 'APPROVED' && cards !== null && !card && !issueUnconfirmed && (
          <>
            <p>{copy.verified}</p>
            <label className="pollar-send-field">
              <span className="pollar-send-label">{copy.cardName}</span>
              <input
                className="pollar-input"
                value={nickname}
                maxLength={40}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={copy.cardNamePlaceholder}
              />
            </label>
            <div className="pollar-modal-actions">
              <button type="button" className="pollar-btn-primary" onClick={() => void issue()} disabled={busy !== null}>
                {busy === 'issue' ? copy.issuing : copy.issueCard}
              </button>
            </div>
          </>
        )}

        {/* Step 5: the card */}
        {!loading && provider && card && panel === 'card' && (
          <>
            <div className="pollar-card-visual">
              <div className="pollar-card-visual-top">
                <span className="pollar-card-brand">
                  {styles.logoUrl && <img src={styles.logoUrl} alt="" className="pollar-card-brand-logo" />}
                  <span>{provider.cardLabel ?? provider.name}</span>
                </span>
                <span className="pollar-card-status">{card.status.toLowerCase()}</span>
              </div>
              <div className="pollar-card-visual-chip" />
              <div className="pollar-card-visual-number pollar-card-copy-row">
                {secrets ? groupPan(secrets.pan) : `•••• •••• •••• ${card.last4 ?? '••••'}`}
                {secrets && (
                  <CopyButton
                    value={secrets.pan}
                    label={copy.copyCardNumber}
                    className="pollar-copy-btn-sm pollar-card-copy"
                    language={language}
                    clearAfterMs={SECRET_CLIPBOARD_MS}
                  />
                )}
              </div>
              <div className="pollar-card-visual-bottom">
                <div>
                  <span>{copy.expires}</span>
                  <div className="pollar-card-copy-row">
                    <strong>{expiry ?? '--/--'}</strong>
                    {expiry && (
                      <CopyButton
                        value={expiry}
                        label={copy.copyExpiry}
                        className="pollar-copy-btn-sm pollar-card-copy"
                        language={language}
                      />
                    )}
                  </div>
                </div>
                <div>
                  <span>CVC</span>
                  <div className="pollar-card-copy-row">
                    <strong>{secrets ? secrets.cvc : '•••'}</strong>
                    {secrets && (
                      <CopyButton
                        value={secrets.cvc}
                        label={copy.copyCvc}
                        className="pollar-copy-btn-sm pollar-card-copy"
                        language={language}
                        clearAfterMs={SECRET_CLIPBOARD_MS}
                      />
                    )}
                  </div>
                </div>
                <div>
                  <span>{card.type.toLowerCase()}</span>
                  <strong>{card.currency}</strong>
                </div>
              </div>
            </div>

            <div className="pollar-card-balance">
              <div>
                <span>{copy.available}</span>
                <strong>{usd(balance?.spendingPowerCents, language)}</strong>
              </div>
              <div>
                <span>{copy.limit}</span>
                <strong>{usd(balance?.creditLimitCents, language)}</strong>
              </div>
              <div>
                <span>{copy.toPay}</span>
                <strong>{usd(balance?.balanceDueCents, language)}</strong>
              </div>
            </div>

            <div className="pollar-modal-actions">
              {provider.supports.revealSecrets &&
                (secrets ? (
                  <button type="button" className="pollar-btn-secondary" onClick={() => setSecrets(null)}>
                    {copy.hideDetails}
                  </button>
                ) : (
                  <button type="button" className="pollar-btn-secondary" onClick={() => void reveal()} disabled={busy !== null}>
                    {busy === 'reveal' ? copy.loading : copy.showDetails}
                  </button>
                ))}
              <button type="button" className="pollar-btn-primary" onClick={() => void openFund()} disabled={busy !== null}>
                {copy.addFunds}
              </button>
            </div>
            {secrets && <p className="pollar-card-note">{copy.detailsHide}</p>}

            <p className="pollar-card-section-title">{copy.recentActivity}</p>
            {transactions === null && <p className="pollar-card-note">{copy.loading}</p>}
            {transactions?.length === 0 && <p className="pollar-card-note">{copy.noMovements}</p>}
            {transactions?.map((tx) => {
              // `purchase` is the provider's own record, passed through as is.
              const localAmount = typeof tx.purchase?.localAmount === 'number' ? tx.purchase.localAmount : null;
              const localCurrency = typeof tx.purchase?.localCurrency === 'string' ? tx.purchase.localCurrency : null;
              const purchaseStatus = typeof tx.purchase?.status === 'string' ? tx.purchase.status : null;
              const local =
                localAmount && localCurrency && localCurrency !== 'USD'
                  ? money(String(localAmount), localCurrency, language)
                  : null;
              return (
                <div key={tx.id} className="pollar-card-tx">
                  <div>
                    {tx.merchantName ?? copy.txLabels[tx.type] ?? tx.type}
                    <span className="pollar-card-tx-meta">
                      {new Date(tx.occurredAt).toLocaleDateString(language)}
                      {tx.merchantName ? ` · ${copy.txLabels[tx.type] ?? tx.type}` : ''}
                      {purchaseStatus && purchaseStatus !== 'completed' ? ` · ${purchaseStatus}` : ''}
                    </span>
                  </div>
                  <div className="pollar-card-tx-amount" data-direction={tx.direction ?? undefined}>
                    {tx.direction === 'credit' ? '+' : tx.direction === 'debit' ? '-' : ''}
                    {money(tx.amount, tx.currency, language)}
                    {local && <span className="pollar-card-tx-meta">{local}</span>}
                  </div>
                </div>
              );
            })}
          </>
        )}

        {/* Funding */}
        {!loading && provider && card && panel === 'fund' && (
          <>
            <p>{copy.fundIntro(provider.fundingAssets.join(` ${copy.or} `) || 'USDC')}</p>
            <ChainSelect
              value={selectedFundChain}
              options={fundChains}
              onChange={(chain) => setFundChain(chain as CardFundingChain)}
              disabled={busy !== null}
              language={language}
            />
            {fundRoutes?.length === 0 && <p className="pollar-card-note">{copy.fundingProblem.noRoute}</p>}
            {selectedRoute?.route === 'CCTP' && <p className="pollar-card-note">{copy.fundingProblem.crossing}</p>}
            <AmountField
              id="pollar-card-fund-amount"
              label={copy.amount}
              value={fundAmount}
              onChange={(value) => setFundAmount(decimalInput(value))}
              unit={fundingAsset}
              available={fundAvailable}
              placeholder="10"
              language={language}
            />
            <div className="pollar-modal-actions">
              <button
                type="button"
                className="pollar-btn-primary"
                onClick={() => void fund()}
                disabled={
                  busy !== null ||
                  !selectedRoute ||
                  !(Number(fundAmount) >= 1) ||
                  (typeof fundAvailable === 'string' && Number(fundAmount) > Number(fundAvailable))
                }
              >
                {busy === 'fund-send' ? copy.sending : copy.fundFromWallet}
              </button>
            </div>

            {confirmation && <InlineConfirm confirmation={confirmation} language={language} />}
            {!confirmation &&
              sentFunding &&
              (() => {
                const f = sentFunding;
                const state = (f.route === 'DIRECT' ? copy.fundingSolana[f.status] : undefined) ?? copy.funding[f.status];
                const steps = FUNDING_STEPS[f.route];
                const step = steps.indexOf(f.status) + 1;
                const inflight = FUNDING_INFLIGHT.has(f.status);
                const failed = f.status === 'FAILED';
                return (
                  <div
                    className={`pollar-outcome${failed ? ' pollar-outcome-bad' : ''}${inflight ? ' pollar-outcome-busy' : ''}`}
                    role="status"
                  >
                    <p className="pollar-outcome-main">
                      {inflight ? (
                        <span className="pollar-spinner pollar-spinner-sm" aria-hidden />
                      ) : (
                        <OutcomeIcon ok={!failed} />
                      )}
                      {state?.title ?? f.status} · {money(f.amount, 'USD', language)}
                    </p>
                    {inflight && step > 0 && (
                      <p className="pollar-outcome-note">
                        {copy.stepOf(step, steps.length)} ·{' '}
                        {f.error === CREDIT_DELAYED ? copy.fundingProblem.delayed : state?.hint}
                      </p>
                    )}
                    {step === 1 && unapprovedFundingId === f.id && (
                      <p className="pollar-outcome-note">{copy.awaitingApproval}</p>
                    )}
                    {failed && <p className="pollar-outcome-note">{fundingProblemText(f.error, copy)}</p>}
                  </div>
                );
              })()}

            {earlierFundings.length > 0 && (
              <>
                <p className="pollar-card-section-title">{copy.yourFundings}</p>
                {earlierFundings.map((f) => {
                  const state = (f.route === 'DIRECT' ? copy.fundingSolana[f.status] : undefined) ?? copy.funding[f.status];
                  const steps = FUNDING_STEPS[f.route];
                  const step = steps.indexOf(f.status) + 1;
                  const inflight = FUNDING_INFLIGHT.has(f.status);
                  return (
                    <div key={f.id} className="pollar-card-tx" aria-busy={inflight}>
                      <div>
                        <span className="pollar-card-funding-title">
                          {inflight && <span className="pollar-spinner pollar-spinner-sm" aria-hidden />}
                          {state?.title ?? f.status}
                        </span>
                        {inflight && step > 0 && (
                          <span className="pollar-card-tx-meta" role="status">
                            {copy.stepOf(step, steps.length)} ·{' '}
                            {f.error === CREDIT_DELAYED ? copy.fundingProblem.delayed : state?.hint}
                          </span>
                        )}
                        <span className="pollar-card-tx-meta">
                          {new Date(f.createdAt).toLocaleString(language)}
                          {f.status === 'FAILED' ? ` · ${fundingProblemText(f.error, copy)}` : ''}
                        </span>
                      </div>
                      <div className="pollar-card-tx-amount" data-direction={f.status === 'CREDITED' ? 'credit' : undefined}>
                        {money(f.amount, 'USD', language)}
                      </div>
                    </div>
                  );
                })}
                {fundingsInflight && <p className="pollar-card-note">{copy.canClose}</p>}
              </>
            )}

            {!showManual && (
              <p className="pollar-card-note">
                {copy.preferOtherWallet}{' '}
                <button
                  type="button"
                  className="pollar-card-link"
                  onClick={() => void showManualAddress()}
                  disabled={busy !== null}
                >
                  {copy.showDeposit}
                </button>
              </p>
            )}
            {showManual &&
              deposit?.map((d) => (
                <div key={d.network} className="pollar-card-deposit">
                  <strong>{d.network}</strong> ({copy.chain(d.chainId)})<code>{d.address}</code>
                  <CopyButton value={d.address} label={copy.copyAddress} language={language} />
                  <p className="pollar-card-note">
                    {copy.sendOnly(d.tokens.map((t) => (t.currency ?? 'token').toUpperCase()).join(` ${copy.or} `), d.network)}
                  </p>
                </div>
              ))}
            {showManual && deposit?.length === 0 && <div className="pollar-modal-error">{copy.noDeposit}</div>}
            {showManual && (
              <p className="pollar-card-note">
                <button type="button" className="pollar-card-link" onClick={() => setShowManual(false)}>
                  {copy.hideDeposit}
                </button>
              </p>
            )}
          </>
        )}

        {error && <div className="pollar-modal-error">{error}</div>}
        {loadFailed && (
          <div className="pollar-modal-actions">
            <button type="button" className="pollar-btn-primary" onClick={retryLoad}>
              {copy.retry}
            </button>
          </div>
        )}

        <PollarModalFooter language={language} />
      </div>
    </PollarOverlay>
  );
}

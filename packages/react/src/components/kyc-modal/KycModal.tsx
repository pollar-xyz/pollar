'use client';

import {
  isKycSettled,
  isPollarApiError,
  type KycProvider,
  type KycStartResponse,
  type KycStatus as KycStatusValue,
  type KycStatusContent,
} from '@pollar/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { KYC_COPY } from './kyc-copy';
import type { KycStep } from './KycModalTemplate';
import { KycModalTemplate } from './KycModalTemplate';
import { kycErrorMessage } from './kyc-messages';
import '../shared.css';
import './KycModal.css';
import { modalChrome } from '../modal-theme';
import { ModalFrame } from '../ModalFrame';

interface KycModalProps {
  corridorId?: string;
  /** A card provider's steps, in place of a route's. */
  cardProviderId?: string;
  /** Open this option directly instead of listing the choices (the one a ramp's KYC gate names). */
  providerId?: string;
  onClose: () => void;
  /**
   * ISO 3166-1 alpha-2 country of the user. Without it the list is every option the app offers, an option
   * starts in its own country, and one that serves several countries asks the user for theirs.
   */
  country?: string;
  /** The level asked of an option that names none of its own. Named options select their own workflow. */
  level?: 'basic' | 'intermediate' | 'enhanced';
  /** Called when KYC is successfully approved. */
  onApproved?: () => void;
  /** Language of the modal, as a BCP 47 tag. A language pinned in the dashboard wins over it. */
  language?: string | undefined;
  /** Render the card in the page instead of over a backdrop, without its close buttons. */
  inline?: boolean;
  /** Inline, the way back to the flow that opened the step: its header arrow and secondary button. */
  onBack?: () => void;
}

/**
 * While the vendor's page is open the modal reads the status on its own, so a
 * user who finishes (here or on their phone) moves on without asking. Each read
 * is cheap once the option's webhook stores the decision; without one, sdk-api
 * asks the vendor. It stops when the modal closes, the decision arrives or the
 * window below runs out; "Check status" stays for a user who does not wait.
 */
const WATCH_INTERVAL_MS = 4000;
const WATCH_WINDOW_MS = 30 * 60_000;

function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `kyc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function KycModal({
  onClose,
  country,
  level = 'basic',
  onApproved,
  corridorId,
  cardProviderId,
  providerId,
  language: languageProp,
  inline = false,
  onBack,
}: KycModalProps) {
  const { getClient, styles } = usePollar();
  const language = useModalLanguage(languageProp);
  const copy = KYC_COPY[language];
  // Read by the provider list's error: a language that settles later must not reload the list.
  const languageRef = useRef(language);
  languageRef.current = language;

  const [step, setStep] = useState<KycStep>('select_provider');
  const [providers, setProviders] = useState<KycProvider[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<KycProvider | null>(null);
  const [session, setSession] = useState<KycStartResponse | null>(null);
  const [kycStatus, setKycStatus] = useState<KycStatusValue>('none');
  const [reviewReason, setReviewReason] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // Apart from `isLoading`: a list that reloads mid-open must not clear the open's spinner.
  const [startingProviderId, setStartingProviderId] = useState<string | null>(null);
  const [directOpen, setDirectOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per option for this modal: a retried start returns the vendor session
  // already opened instead of creating (and billing) another one.
  const idempotencyKeys = useRef<Record<string, string>>({});
  const autoOpened = useRef(false);
  // Whether the option on screen came from the list: "Start again" opens it the same way.
  const listedRef = useRef(true);
  const [pickedCountry, setPickedCountry] = useState('');
  // The country the user chose for an option that asked for one: every later start of it sends that one.
  const chosenCountries = useRef<Record<string, string>>({});
  // Ends the status reads of "I'm done" when the modal goes.
  const pollAbort = useRef<AbortController | null>(null);
  useEffect(() => () => pollAbort.current?.abort(), []);

  const client = getClient();
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);

  function finish(status: KycStatusValue, reason: string | null = null, isProcessing = false) {
    setKycStatus(status);
    setReviewReason(reason);
    setProcessing(isProcessing);
    setStep('done');
    if (status === 'approved') onApproved?.();
  }

  function finishWith(read: KycStatusContent) {
    if (read.status === 'pending' && read.decisionStatus === 'approved') finish('pending', null, true);
    else if (read.decisionStatus === 'manual_review') finish('pending', read.reviewReason ?? null);
    else finish(read.decisionStatus === 'expired' ? 'expired' : read.status);
  }

  function readStatus(providerId: string) {
    return corridorId || cardProviderId
      ? client.getKycStatus(undefined, corridorId, cardProviderId)
      : client.getKycStatus(providerId);
  }

  // One session request at a time: a second one for the same key would only wait on
  // the first, and the auto-open path can fire alongside a click.
  const starting = useRef(false);

  /**
   * `listed`: the option came from the list, so it starts in the app's `country` when there is one.
   * Off it, and without a country, the backend picks the option's own.
   */
  async function handleSelectProvider(provider: KycProvider, listed = true) {
    if (starting.current) return;
    starting.current = true;
    listedRef.current = listed;
    setSelectedProvider(provider);
    setError(null);
    setStartingProviderId(provider.id);
    const key = (idempotencyKeys.current[provider.id] ??= newIdempotencyKey());
    const chosen = chosenCountries.current[provider.id];
    try {
      const result = await client.resolveKyc(
        provider.id,
        provider.levels?.[0] ?? level,
        chosen ?? (listed ? country : undefined),
        corridorId,
        key,
        cardProviderId,
      );
      if (result.alreadyApproved) {
        finish('approved');
        return;
      }
      const { sessionId } = result;
      if (sessionId === undefined) throw new Error(copy.noSession);
      setSession({
        sessionId,
        ...(result.kycUrl !== undefined ? { kycUrl: result.kycUrl } : {}),
        ...(result.fields !== undefined ? { fields: result.fields } : {}),
      });
      setStep('verifying');
    } catch (e) {
      const code = isPollarApiError(e) ? e.code : undefined;
      if (code === 'SDK_KYC_ALREADY_APPROVED') {
        finish('approved');
        return;
      }
      // A session of this user is in the provider's review, or approved and still being
      // recorded: show which one instead of opening another session.
      if (code === 'SDK_KYC_UNDER_REVIEW') {
        await readStatus(provider.id).then(finishWith, () => finish('pending'));
        return;
      }
      // The option serves several countries and none was sent, or it is not offered in
      // the one the user chose: only the user can say which, so the modal asks.
      const reason = isPollarApiError(e) && typeof e.body.reason === 'string' ? e.body.reason : undefined;
      const refusedChoice = reason === 'country_not_supported' && chosen !== undefined;
      if (code === 'VALIDATION_ERROR' && (reason === 'country_required' || refusedChoice)) {
        delete chosenCountries.current[provider.id];
        setError(refusedChoice ? copy.countryNotOffered : null);
        setStep('country');
        return;
      }
      if (code === 'SDK_KYC_SESSION_EXPIRED') delete idempotencyKeys.current[provider.id];
      setError(kycErrorMessage(e, 'start', language));
      setStep('select_provider');
    } finally {
      starting.current = false;
      setStartingProviderId(null);
    }
  }

  const loadProviders = useCallback(() => {
    setIsLoading(true);
    setError(null);
    return getClient()
      .getKycProviders(country, corridorId, cardProviderId)
      .then((result) => {
        setProviders(result.providers);
        return result.providers;
      })
      .catch((e: unknown) => {
        setProviders([]);
        setError(kycErrorMessage(e, 'load', languageRef.current));
        return [] as KycProvider[];
      })
      .finally(() => setIsLoading(false));
  }, [getClient, country, corridorId, cardProviderId]);

  useEffect(() => {
    void loadProviders().then((list) => {
      if (!providerId || autoOpened.current) return;
      autoOpened.current = true;
      setDirectOpen(true);
      const target = list.find((p) => p.id === providerId);
      // The option a gate or a step names was chosen by the backend for this user: a
      // list filtered by the app's country must not hide it behind "no providers".
      if (target) void handleSelectProvider(target, !!country);
      else
        void handleSelectProvider({ id: providerId, name: copy.title, flow: 'iframe', levels: [level] } as KycProvider, false);
    });
    // handleSelectProvider reads the latest props on each call; listing it would reload providers every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadProviders, providerId]);

  // The latest finishWith, for the watch below: it must not restart on every render.
  const finishRef = useRef(finishWith);
  finishRef.current = finishWith;

  useEffect(() => {
    if (step !== 'verifying' || !selectedProvider) return;
    const optionId = selectedProvider.id;
    const until = Date.now() + WATCH_WINDOW_MS;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (stopped || Date.now() > until) return;
      const read = await readStatus(optionId).catch(() => null);
      if (stopped) return;
      if (read && isKycSettled(read)) {
        finishRef.current(read);
        return;
      }
      timer = setTimeout(() => void tick(), WATCH_INTERVAL_MS);
    };
    timer = setTimeout(() => void tick(), WATCH_INTERVAL_MS);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
    // readStatus reads the fixed client and route props of this modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, selectedProvider]);

  async function handleDoneVerifying() {
    if (!selectedProvider) return;
    setError(null);
    setStep('polling');
    pollAbort.current?.abort();
    const controller = new AbortController();
    pollAbort.current = controller;
    try {
      const read = await client.pollKycDecision(selectedProvider.id, {
        intervalMs: 3000,
        timeoutMs: 120_000,
        signal: controller.signal,
        ...(corridorId ? { corridorId } : {}),
        ...(cardProviderId ? { cardProviderId } : {}),
      });
      if (controller.signal.aborted) return;
      finishWith(read);
    } catch {
      if (controller.signal.aborted) return;
      setError(copy.notConfirmed);
      setStep('verifying');
    }
  }

  function handleConfirmCountry() {
    if (!selectedProvider || !pickedCountry) return;
    chosenCountries.current[selectedProvider.id] = pickedCountry;
    // A start in another country is another request, not a retry of the refused one.
    delete idempotencyKeys.current[selectedProvider.id];
    void handleSelectProvider(selectedProvider, listedRef.current);
  }

  function handleBackToProviders() {
    setError(null);
    setStep('select_provider');
  }

  function handleStartAgain() {
    if (selectedProvider) delete idempotencyKeys.current[selectedProvider.id];
    setSession(null);
    setKycStatus('none');
    setReviewReason(null);
    setProcessing(false);
    if (selectedProvider) void handleSelectProvider(selectedProvider, listedRef.current);
    else setStep('select_provider');
  }

  return (
    <ModalFrame inline={inline} overlayStyle={overlayStyle} onClose={onClose}>
      <KycModalTemplate
        theme={theme}
        accentColor={accentColor}
        styleOverrides={styleOverrides}
        step={step}
        providers={providers}
        selectedProvider={selectedProvider}
        session={session}
        kycStatus={kycStatus}
        reviewReason={reviewReason}
        processing={processing}
        isLoading={isLoading}
        startingProviderId={startingProviderId}
        directOpen={directOpen}
        error={error}
        forCountry={!!country}
        pickedCountry={pickedCountry}
        onPickCountry={setPickedCountry}
        onConfirmCountry={handleConfirmCountry}
        onBackToProviders={handleBackToProviders}
        onSelectProvider={handleSelectProvider}
        onDoneVerifying={handleDoneVerifying}
        onStartAgain={handleStartAgain}
        onRefresh={() => void loadProviders()}
        onClose={onClose}
        language={language}
        inline={inline}
        {...(onBack ? { onBack } : {})}
      />
    </ModalFrame>
  );
}

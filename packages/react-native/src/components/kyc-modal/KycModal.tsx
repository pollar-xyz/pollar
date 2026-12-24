import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, AppState } from 'react-native';
import {
  isPollarApiError,
  type KycProvider,
  type KycStartResponse,
  type KycStatus as KycStatusValue,
  type KycStatusContent,
  type PollarLanguage,
} from '@pollar/core';
import { usePollar } from '../../context';
import { openHttpsUrl } from '../../open-url';
import { useModalLanguage } from '../../language';
import { PollarModalFooter, PollarOverlay } from '../commons';
import { deviceLanguage } from '../commons-copy';
import { KYC_COPY } from './kyc-copy';
import { KycStatus as KycStatusBadge } from './KycStatus';
import { kycErrorMessage, kycProcessingMessage, kycReviewMessage } from './kyc-messages';

export type KycStep = 'select_provider' | 'verifying' | 'polling' | 'done';

export interface KycModalTemplateProps {
  theme?: string | undefined;
  accentColor?: string | undefined;
  step: KycStep;
  providers: KycProvider[];
  selectedProvider: KycProvider | null;
  session: KycStartResponse | null;
  kycStatus: KycStatusValue;
  /** Set when the decision is held for manual review (e.g. DUPLICATE_DOCUMENT). */
  reviewReason?: string | null | undefined;
  /** The vendor approved and Pollar is still recording it (`kycStatus` stays `pending`). */
  processing?: boolean | undefined;
  /** The provider list is loading. */
  isLoading: boolean;
  /** The option whose session is opening: it shows a spinner and every option waits on it. */
  startingProviderId?: string | null | undefined;
  /** The option was named for the user (a ramp's step), so it opens without showing the list. */
  directOpen?: boolean | undefined;
  error?: string | null | undefined;
  onSelectProvider: (provider: KycProvider) => void;
  onOpenVerification: () => void;
  onDoneVerifying: () => void;
  onStartAgain?: (() => void) | undefined;
  onRefresh: () => void;
  onClose: () => void;
  /** Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
}

export function KycModalTemplate({
  theme = 'light',
  accentColor = '#005DB4',
  step,
  providers,
  selectedProvider,
  session,
  kycStatus,
  reviewReason,
  processing = false,
  isLoading,
  startingProviderId = null,
  directOpen = false,
  error,
  onSelectProvider,
  onOpenVerification,
  onDoneVerifying,
  onStartAgain,
  onRefresh,
  onClose,
  language = deviceLanguage(),
}: KycModalTemplateProps) {
  const copy = KYC_COPY[language];
  const isDark = theme === 'dark';
  const busy = isLoading || startingProviderId !== null;
  const colors = {
    bg: isDark ? '#1a1a1a' : '#ffffff',
    border: isDark ? '#374151' : '#e5e7eb',
    text: isDark ? '#ffffff' : '#111827',
    muted: isDark ? '#9ca3af' : '#6b7280',
    itemBg: isDark ? '#262626' : '#f9fafb',
    successText: isDark ? '#4ade80' : '#16a34a',
  };

  const subtitle =
    step === 'select_provider'
      ? copy.subtitle.select
      : step === 'verifying'
        ? copy.subtitle.verifying(selectedProvider?.name ?? copy.theProvider)
        : step === 'polling'
          ? copy.subtitle.polling
          : kycStatus === 'approved'
            ? copy.subtitle.ready
            : copy.subtitle.status;

  const resultText =
    kycStatus === 'approved'
      ? copy.result.approved
      : kycStatus === 'rejected'
        ? copy.result.rejected
        : kycStatus === 'expired'
          ? copy.result.expired
          : processing
            ? kycProcessingMessage(language)
            : kycReviewMessage(reviewReason, language);

  return (
    <View style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>{copy.title}</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>{subtitle}</Text>
      </View>

      <TouchableOpacity
        style={[styles.iconButton, styles.closeBtn, { borderColor: colors.border }]}
        onPress={onClose}
        accessibilityLabel={copy.close}
      >
        <Text style={{ color: colors.muted, fontSize: 16 }}>✕</Text>
      </TouchableOpacity>

      {!!error && (
        <View style={[styles.errorBox, { borderColor: colors.border, borderLeftColor: accentColor }]}>
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }} accessibilityRole="alert">
            {error}
          </Text>
        </View>
      )}

      <View style={styles.body}>
        {step === 'select_provider' &&
          (startingProviderId !== null && directOpen ? (
            <View style={styles.loadingBox} accessibilityLiveRegion="polite">
              <ActivityIndicator size="large" color={accentColor} />
              <Text style={{ color: colors.muted, marginTop: 12 }}>
                {copy.opening(selectedProvider?.name ?? copy.verification)}
              </Text>
            </View>
          ) : isLoading && providers.length === 0 ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={accentColor} />
              <Text style={{ color: colors.muted, marginTop: 12 }}>{copy.loadingProviders}</Text>
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 320 }}>
              {providers.length === 0 && (
                <Text style={{ color: colors.muted, textAlign: 'center', marginBottom: 12 }}>{copy.noProviders}</Text>
              )}
              {providers.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.providerBtn, { backgroundColor: colors.itemBg, borderColor: colors.border }]}
                  disabled={busy}
                  accessibilityState={{ busy: startingProviderId === p.id, disabled: busy }}
                  onPress={() => onSelectProvider(p)}
                >
                  <Text style={[styles.providerName, { color: colors.text }]}>{p.name}</Text>
                  {startingProviderId === p.id ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <ActivityIndicator size="small" color={accentColor} />
                      <Text style={{ color: colors.muted, fontSize: 13 }}>{copy.openingShort}</Text>
                    </View>
                  ) : (
                    <Text style={{ color: colors.muted, fontSize: 13 }}>{copy.continueBrowser}</Text>
                  )}
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: colors.border }]}
                onPress={onRefresh}
                disabled={busy}
              >
                <Text style={{ color: colors.text, fontWeight: '600' }}>{copy.refresh}</Text>
              </TouchableOpacity>
            </ScrollView>
          ))}

        {step === 'verifying' && (
          <>
            <Text style={[styles.description, { color: colors.muted }]}>{copy.opensInBrowser}</Text>
            {session?.kycUrl ? (
              <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: accentColor }]} onPress={onOpenVerification}>
                <Text style={styles.primaryBtnText}>{copy.openVerification}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={{ color: colors.muted, marginBottom: 12 }}>{copy.opensHere}</Text>
            )}
            <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.border }]} onPress={onDoneVerifying}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{copy.checkStatus}</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'polling' && (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={accentColor} />
            <Text style={{ color: colors.text, marginTop: 12 }}>{copy.checking}</Text>
          </View>
        )}

        {step === 'done' && (
          <View style={styles.resultBox}>
            <KycStatusBadge status={kycStatus} language={language} {...(processing ? { label: copy.approved } : {})} />
            <Text style={[styles.resultText, { color: kycStatus === 'approved' ? colors.successText : colors.text }]}>
              {resultText}
            </Text>
            {kycStatus === 'expired' && onStartAgain && (
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: colors.border }]}
                onPress={onStartAgain}
                disabled={busy}
              >
                <Text style={{ color: colors.text, fontWeight: '600' }}>{copy.startAgain}</Text>
              </TouchableOpacity>
            )}
            {kycStatus !== 'approved' && kycStatus !== 'rejected' && kycStatus !== 'expired' && (
              <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.border }]} onPress={onDoneVerifying}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{copy.checkAgain}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: accentColor }]} onPress={onClose}>
              <Text style={styles.primaryBtnText}>{copy.close}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <PollarModalFooter language={language} />
    </View>
  );
}

/**
 * The country the list of options is asked for when the app names none: the list endpoint takes none without one.
 * An option opened by its id (a route's, a card's, an app step's) is never started with it.
 */
const LIST_COUNTRY = 'MX';

export interface KycModalProps {
  onClose: () => void;
  /**
   * ISO 3166-1 alpha-2 country of the user. Without it an option opened by `providerId` starts in the
   * option's own country, and the list of options is the one for 'MX'.
   */
  country?: string | undefined;
  /** Legacy fallback for older backends. Named options select their own workflow. */
  level?: 'basic' | 'intermediate' | 'enhanced' | undefined;
  corridorId?: string | undefined;
  /** A card provider's steps, in place of a route's. */
  cardProviderId?: string | undefined;
  /** Open this option directly instead of listing the choices (the one a ramp's KYC gate names). */
  providerId?: string | undefined;
  /** Called when KYC is successfully approved. */
  onApproved?: (() => void) | undefined;
  /** Language of the modal, as a BCP 47 tag. A language pinned in the dashboard wins over it. */
  language?: string | undefined;
}

function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `kyc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * The hosted KYC flow on React Native: the vendor page opens in the system
 * browser (no WebView dependency), and returning to the app checks the status.
 */
export function KycModal({
  onClose,
  country,
  level = 'basic',
  corridorId,
  cardProviderId,
  providerId,
  onApproved,
  language: languageProp,
}: KycModalProps) {
  const { getClient, styles: pollarStyles } = usePollar();
  const language = useModalLanguage(languageProp);
  const copy = KYC_COPY[language];
  // Read by the provider list's error: a language that settles later must not reload the list.
  const languageRef = useRef(language);
  languageRef.current = language;
  const { theme = 'light', accentColor = '#005DB4' } = pollarStyles;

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
  // Whether the option on screen came from the country-filtered list: "Start again" opens it the same way.
  const listedRef = useRef(true);
  // Ends the status reads of "I'm done" when the modal goes.
  const pollAbort = useRef<AbortController | null>(null);
  useEffect(() => () => pollAbort.current?.abort(), []);
  const listCountry = country ?? LIST_COUNTRY;
  const openedInBrowser = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    // Set on every mount: development mounts components twice, and the cleanup of the
    // first mount would otherwise leave this false and drop every response.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const client = getClient();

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
  // the first, and the auto-open path can fire alongside a tap.
  const starting = useRef(false);

  /** `listed`: the option came from the country-filtered list. Off it, the backend picks the option's own country. */
  async function handleSelectProvider(provider: KycProvider, listed = true) {
    if (starting.current) return;
    starting.current = true;
    listedRef.current = listed;
    setSelectedProvider(provider);
    setError(null);
    setStartingProviderId(provider.id);
    const key = (idempotencyKeys.current[provider.id] ??= newIdempotencyKey());
    try {
      const result = await client.resolveKyc(
        provider.id,
        provider.levels?.[0] ?? level,
        listed ? listCountry : undefined,
        corridorId,
        key,
        cardProviderId,
      );
      if (!mounted.current) return;
      if (result.alreadyApproved) {
        finish('approved');
        return;
      }
      openedInBrowser.current = false;
      const { sessionId } = result;
      if (sessionId === undefined) throw new Error(copy.noSession);
      setSession({
        sessionId,
        ...(result.kycUrl !== undefined ? { kycUrl: result.kycUrl } : {}),
        ...(result.fields !== undefined ? { fields: result.fields } : {}),
      });
      setStep('verifying');
    } catch (e) {
      if (!mounted.current) return;
      const code = isPollarApiError(e) ? e.code : undefined;
      if (code === 'SDK_KYC_ALREADY_APPROVED') {
        finish('approved');
        return;
      }
      // A session of this user is in the provider's review, or approved and still being
      // recorded: show which one instead of opening another session.
      if (code === 'SDK_KYC_UNDER_REVIEW') {
        await readStatus(provider.id).then(
          (read) => mounted.current && finishWith(read),
          () => mounted.current && finish('pending'),
        );
        return;
      }
      if (code === 'SDK_KYC_SESSION_EXPIRED') delete idempotencyKeys.current[provider.id];
      setError(kycErrorMessage(e, 'start', language));
      setStep('select_provider');
    } finally {
      starting.current = false;
      if (mounted.current) setStartingProviderId(null);
    }
  }

  const loadProviders = useCallback(() => {
    setIsLoading(true);
    setError(null);
    return client
      .getKycProviders(listCountry, corridorId, cardProviderId)
      .then((result) => {
        if (mounted.current) setProviders(result.providers);
        return result.providers;
      })
      .catch((e: unknown) => {
        if (mounted.current) {
          setProviders([]);
          setError(kycErrorMessage(e, 'load', languageRef.current));
        }
        return [] as KycProvider[];
      })
      .finally(() => {
        if (mounted.current) setIsLoading(false);
      });
  }, [client, listCountry, corridorId, cardProviderId]);

  useEffect(() => {
    void loadProviders().then((list) => {
      if (!providerId || autoOpened.current || !mounted.current) return;
      autoOpened.current = true;
      setDirectOpen(true);
      const target = list.find((p) => p.id === providerId);
      // The option a gate or a step names was chosen by the backend for this user: the
      // country this list was filtered by must not hide it behind "no providers".
      // Its country is sent only when the app named one: without it the backend takes the option's own.
      if (target) void handleSelectProvider(target, !!country);
      else
        void handleSelectProvider({ id: providerId, name: copy.title, flow: 'iframe', levels: [level] } as KycProvider, false);
    });
    // handleSelectProvider reads the latest props on each call; listing it would reload providers every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadProviders, providerId]);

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
      if (!mounted.current || controller.signal.aborted) return;
      finishWith(read);
    } catch {
      if (!mounted.current || controller.signal.aborted) return;
      setError(copy.notConfirmed);
      setStep('verifying');
    }
  }

  // Coming back from the browser is the moment the user expects an answer.
  const checkOnReturn = useRef(handleDoneVerifying);
  checkOnReturn.current = handleDoneVerifying;
  useEffect(() => {
    if (step !== 'verifying') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !openedInBrowser.current) return;
      openedInBrowser.current = false;
      void checkOnReturn.current();
    });
    return () => subscription.remove();
  }, [step]);

  async function handleOpenVerification() {
    if (!session?.kycUrl) return;
    try {
      await openHttpsUrl(session.kycUrl);
      openedInBrowser.current = true;
    } catch {
      setError(copy.openPageFailed);
    }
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
    <PollarOverlay onCancel={onClose}>
      <View style={styles.modalWrapper}>
        <KycModalTemplate
          theme={theme}
          accentColor={accentColor}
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
          onSelectProvider={handleSelectProvider}
          onOpenVerification={handleOpenVerification}
          onDoneVerifying={handleDoneVerifying}
          onStartAgain={handleStartAgain}
          onRefresh={() => void loadProviders()}
          onClose={onClose}
          language={language}
        />
      </View>
    </PollarOverlay>
  );
}

/** The KYC modal's card while the flow that opens it reads which screen comes first. */
export function KycLoadingModal({ onClose }: { onClose: () => void }) {
  const { styles: pollarStyles } = usePollar();
  const language = useModalLanguage();
  const nothing = () => undefined;
  return (
    <PollarOverlay onCancel={onClose}>
      <View style={styles.modalWrapper}>
        <KycModalTemplate
          theme={pollarStyles.theme}
          accentColor={pollarStyles.accentColor}
          step="select_provider"
          providers={[]}
          selectedProvider={null}
          session={null}
          kycStatus="none"
          isLoading
          onSelectProvider={nothing}
          onOpenVerification={nothing}
          onDoneVerifying={nothing}
          onRefresh={nothing}
          onClose={onClose}
          language={language}
        />
      </View>
    </PollarOverlay>
  );
}

const styles = StyleSheet.create({
  modalWrapper: {
    width: '100%',
    maxWidth: 400,
  },
  card: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 25,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  header: {
    marginBottom: 12,
    marginTop: 10,
    paddingRight: 40,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    marginTop: 4,
  },
  iconButton: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  closeBtn: {
    top: 16,
    right: 16,
  },
  errorBox: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  body: {
    marginVertical: 12,
  },
  description: {
    fontSize: 14,
    marginBottom: 16,
    lineHeight: 20,
  },
  providerBtn: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  providerName: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  primaryBtn: {
    width: '100%',
    height: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  loadingBox: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultBox: {
    paddingTop: 4,
    alignItems: 'center',
  },
  resultText: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    marginVertical: 12,
  },
});

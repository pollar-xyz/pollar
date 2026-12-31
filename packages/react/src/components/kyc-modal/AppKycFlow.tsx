'use client';

import { type AppRequirementStep, isPollarApiError } from '@pollar/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { ModalFrame } from '../ModalFrame';
import { modalChrome } from '../modal-theme';
import { RegistryCheckModal } from '../registry-check-modal/RegistryCheckModal';
import { RequirementFormModal } from '../requirement-form-modal/RequirementFormModal';
import { KycModal } from './KycModal';
import { KycModalTemplate } from './KycModalTemplate';
import { KYC_COPY } from './kyc-copy';

interface AppKycFlowProps {
  onClose: () => void;
  country?: string;
  level?: 'basic' | 'intermediate' | 'enhanced';
  /** Called once every step of the app's own KYC is complete. */
  onApproved?: () => void;
  /**
   * In the host's page instead of modals: each step's card shows inline with no
   * close buttons, an approved step moves to the next one at once, and the flow
   * renders nothing once every step is complete (the host shows its own result).
   */
  inline?: boolean;
}

type FlowState =
  | { kind: 'loading' }
  /** The app's steps point at an option that cannot serve, or could not be read: nothing is offered in their place. */
  | { kind: 'notice'; notice: 'unavailable' | 'stepsFailed' }
  /** The app has no steps: the KYC modal lists its enabled options. */
  | { kind: 'options' }
  | { kind: 'step'; step: AppRequirementStep }
  /** Every step was already complete on open; the KYC modal shows the verified state on the option the user passed. */
  | { kind: 'done'; providerId: string }
  /** Inline only: every step is complete and the host shows the result. */
  | { kind: 'complete' };

/**
 * The app's own KYC, step by step: the user completes every step the app configured,
 * in order, and only the pending one is shown. A KYC step opens the KYC modal on its
 * option, a form step the form, and a registry check its own screen. After each one the
 * steps are read again.
 */
export function AppKycFlow({ onClose, country, level, onApproved, inline = false }: AppKycFlowProps) {
  const { getClient, styles } = usePollar();
  const client = getClient();
  const language = useModalLanguage();
  const [state, setState] = useState<FlowState>({ kind: 'loading' });
  const kycStepDone = useRef(false);
  // On the first read a complete flow shows its verified state; after a step it just closes.
  const firstRead = useRef(true);
  // One read at a time: development runs the mount effect twice, and the second read
  // would see the first one's `firstRead` and close the flow instead of showing it.
  const loading = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    // Set on every mount: development mounts components twice, and the cleanup of the
    // first mount would otherwise leave this false and drop every response.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * The KYC option the user holds an approval on, among the ones a step accepts. A
   * status read never opens a vendor session; opening an option the user did not pass
   * would start (and bill) one.
   */
  async function approvedOption(steps: { type: string; optionIds: string[] }[]): Promise<string | null> {
    for (const step of steps) {
      if (step.type !== 'KYC') continue;
      for (const optionId of step.optionIds) {
        const status = await client.getKycStatus(optionId).catch(() => null);
        if (status?.status === 'approved') return optionId;
      }
    }
    return null;
  }

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    kycStepDone.current = false;
    try {
      const requirements = await client.getAppRequirements();
      if (!mounted.current) return;
      if (!requirements.total) return setState({ kind: 'options' });
      const first = firstRead.current;
      firstRead.current = false;
      // A registration is with a route's or a card's provider, and the app's own steps name neither: the
      // enabled options are listed instead of opening a verification on an id that is not one.
      if (requirements.next?.type === 'PROVIDER_REGISTRATION') return setState({ kind: 'options' });
      if (requirements.next) return setState({ kind: 'step', step: requirements.next });
      onApproved?.();
      if (inline) return setState({ kind: 'complete' });
      const providerId = first ? await approvedOption(requirements.steps) : null;
      if (!mounted.current) return;
      if (providerId) setState({ kind: 'done', providerId });
      else onClose();
    } catch (err) {
      // Listing the enabled options here would let a user past the steps the app requires.
      const notConfigured = isPollarApiError(err) && err.code === 'SDK_KYC_NOT_CONFIGURED';
      if (mounted.current) setState({ kind: 'notice', notice: notConfigured ? 'unavailable' : 'stepsFailed' });
    } finally {
      loading.current = false;
    }
    // The client instance and the callback are fixed while the flow is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === 'complete') return null;

  // The KYC modal's own card, waiting: the steps decide which screen replaces it. A read that gave none says so there.
  if (state.kind === 'loading' || state.kind === 'notice') {
    const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
    const nothing = () => undefined;
    const notice = state.kind === 'notice' ? state.notice : null;
    const retry = () => {
      setState({ kind: 'loading' });
      void load();
    };
    return (
      <ModalFrame inline={inline} overlayStyle={overlayStyle} onClose={onClose}>
        <KycModalTemplate
          theme={theme}
          accentColor={accentColor}
          styleOverrides={styleOverrides}
          step="select_provider"
          providers={[]}
          selectedProvider={null}
          session={null}
          kycStatus="none"
          isLoading={!notice}
          error={notice ? KYC_COPY[language][notice] : null}
          onSelectProvider={nothing}
          onDoneVerifying={nothing}
          onRefresh={notice ? retry : nothing}
          onClose={onClose}
          language={language}
          inline={inline}
        />
      </ModalFrame>
    );
  }

  if (state.kind === 'options') {
    return (
      <KycModal
        onClose={onClose}
        inline={inline}
        {...(country !== undefined && { country })}
        {...(level !== undefined && { level })}
        {...(onApproved !== undefined && { onApproved })}
      />
    );
  }

  if (state.kind === 'done') {
    return (
      <KycModal onClose={onClose} inline={inline} providerId={state.providerId} {...(country !== undefined && { country })} />
    );
  }

  const { step } = state;
  const progress = { position: step.completed + 1, total: step.total };
  if (step.type === 'FORM') {
    return (
      <RequirementFormModal
        key={step.optionId}
        formId={step.optionId}
        progress={progress}
        inline={inline}
        onClose={onClose}
        onSubmitted={() => void load()}
      />
    );
  }
  if (step.type === 'REGISTRY_CHECK') {
    return (
      <RegistryCheckModal
        key={step.optionId}
        optionId={step.optionId}
        progress={progress}
        inline={inline}
        onClose={onClose}
        onApproved={() => void load()}
        onVerifyAgain={(optionId) => setState({ kind: 'step', step: { ...step, type: 'KYC', optionId } })}
      />
    );
  }
  // The KYC modal shows its own result; closing it after an approval moves to the next step.
  // Inline there is nothing to close: an approval moves on at once.
  return (
    <KycModal
      key={step.optionId}
      providerId={step.optionId}
      inline={inline}
      {...(country !== undefined && { country })}
      {...(level !== undefined && { level })}
      onApproved={() => {
        kycStepDone.current = true;
        if (inline) void load();
      }}
      onClose={() => {
        if (kycStepDone.current) void load();
        else onClose();
      }}
    />
  );
}

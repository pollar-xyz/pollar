'use client';

import { DistributionRule, DistributionRulesState } from '@pollar/core';
import { useCallback, useEffect, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { thrownText } from '../../lib/error-text';
import '../shared.css';
import './DistributionRulesModal.css';
import { DISTRIBUTION_RULES_COPY } from './distribution-rules-copy';
import { DistributionRulesModalTemplate } from './DistributionRulesModalTemplate';
import { modalChrome } from '../modal-theme';
import { PollarOverlay } from '../PollarOverlay';

interface DistributionRulesModalProps {
  onClose: () => void;
}

export function DistributionRulesModal({ onClose }: DistributionRulesModalProps) {
  const { getClient, styles } = usePollar();
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  const language = useModalLanguage();
  const copy = DISTRIBUTION_RULES_COPY[language];

  const [state, setState] = useState<DistributionRulesState>({ step: 'idle' });
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimErrors, setClaimErrors] = useState<Record<string, string>>({});
  const [claimedIds, setClaimedIds] = useState<Set<string>>(() => new Set());

  const load = useCallback(async () => {
    setState({ step: 'loading' });
    try {
      const rules = await getClient().listDistributionRules();
      setState({ step: 'loaded', rules });
    } catch (err) {
      const message = thrownText(err, language, copy.loadFailed);
      setState({ step: 'error', message });
    }
  }, [getClient, copy, language]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleClaim = useCallback(
    async (rule: DistributionRule) => {
      setClaimingId(rule.id);
      setClaimErrors((prev) => {
        if (!prev[rule.id]) return prev;
        const next = { ...prev };
        delete next[rule.id];
        return next;
      });
      try {
        await getClient().claimDistributionRule({ ruleId: rule.id });
        setClaimedIds((prev) => {
          const next = new Set(prev);
          next.add(rule.id);
          return next;
        });
      } catch (err) {
        const message = thrownText(err, language, copy.claimFailed);
        setClaimErrors((prev) => ({ ...prev, [rule.id]: message }));
      } finally {
        setClaimingId(null);
      }
    },
    [getClient, copy, language],
  );

  return (
    <PollarOverlay style={overlayStyle} onClick={onClose}>
      <DistributionRulesModalTemplate
        theme={theme}
        accentColor={accentColor}
        styleOverrides={styleOverrides}
        state={state}
        claimingId={claimingId}
        claimErrors={claimErrors}
        claimedIds={claimedIds}
        language={language}
        onRefresh={() => void load()}
        onClaim={handleClaim}
        onClose={onClose}
      />
    </PollarOverlay>
  );
}

'use client';

import {
  CUSTODY_MIGRATION_IN_PROGRESS_CODE,
  type CosignCustody,
  type CustodyMigrationState,
  isPollarApiError,
  isPollarNetworkError,
  transactionErrorMessage,
  thrownText,
  watchCustodyMove,
} from '@pollar/core';
import { useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import '../shared.css';
import '../recovery-modal/RecoveryModal.css';
import { modalChrome } from '../modal-theme';
import { CUSTODY_MIGRATION_COPY } from './custody-migration-copy';
import { CustodyMigrationModalTemplate } from './CustodyMigrationModalTemplate';
import { PollarOverlay } from '../PollarOverlay';

interface CustodyMigrationModalProps {
  state: CustodyMigrationState;
  /** The wallets moved: the provider reads their state again and asks for a recovery method. */
  onMoved: () => void;
  /** A blocked wallet waits for what is pending; the provider stops asking until the next session. */
  onLater: () => void;
}

export function CustodyMigrationModal({ state, onMoved, onLater }: CustodyMigrationModalProps) {
  const { getClient, styles } = usePollar();
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  const language = useModalLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedReasons, setBlockedReasons] = useState<string[] | null>(null);
  const [reread, setReread] = useState<CustodyMigrationState | null>(null);
  const [watching, setWatching] = useState(false);
  const stopWatching = useRef<(() => void) | null>(null);

  useEffect(() => () => stopWatching.current?.(), []);

  /**
   * No answer is not a refusal, and neither is the server saying a move already
   * runs: the wallets may be moving, so the move is not offered until the state
   * shows how it ended or the watch gives up.
   */
  function follow() {
    const copy = CUSTODY_MIGRATION_COPY[language];
    setWatching(true);
    setError(copy.checkingMove);
    stopWatching.current?.();
    stopWatching.current = watchCustodyMove({
      read: () => getClient().cosign.custodyMigration(),
      before: reread ?? state,
      onSettled: (outcome) => {
        stopWatching.current = null;
        if (outcome.kind === 'moved') {
          onMoved();
          return;
        }
        if (outcome.state) setReread(outcome.state);
        setWatching(false);
        if (outcome.kind === 'unknown') setError(copy.stillMoving);
        // The reason the server keeps is an internal code or error text, for the app's logs and not for the user.
        else setError(outcome.kind === 'failed' ? copy.lastAttemptFailed : null);
      },
    });
  }

  async function move(custody?: CosignCustody) {
    if (watching) return;
    setBusy(true);
    setError(null);
    setBlockedReasons(null);
    try {
      await getClient().cosign.migrateWallets(custody);
      onMoved();
    } catch (err) {
      if (isPollarApiError(err) && err.code === 'SDK_CUSTODY_MIGRATION_BLOCKED') {
        const reasons = err.body.reasons;
        setBlockedReasons(Array.isArray(reasons) ? reasons.map(String) : []);
        return;
      }
      const alreadyRunning = isPollarApiError(err) && err.code === CUSTODY_MIGRATION_IN_PROGRESS_CODE;
      if (alreadyRunning || isPollarNetworkError(err) || err instanceof TypeError) {
        follow();
        return;
      }
      setError(thrownText(err, language, transactionErrorMessage(null, null, language)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PollarOverlay style={overlayStyle}>
      <CustodyMigrationModalTemplate
        theme={theme}
        accentColor={accentColor}
        styleOverrides={styleOverrides}
        state={reread ?? state}
        busy={busy}
        waiting={watching}
        error={error}
        blockedReasons={blockedReasons}
        onMove={(custody) => void move(custody)}
        onLater={onLater}
        onLogout={() => void getClient().logout()}
        language={language}
      />
    </PollarOverlay>
  );
}

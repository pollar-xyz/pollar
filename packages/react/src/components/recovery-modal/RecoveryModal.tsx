'use client';

import {
  type PollarLanguage,
  type CosignDevicesContent,
  isPollarApiError,
  PollarApiError,
  type RecoveryState,
  transactionErrorMessage,
  cosignRefusalMessage,
  startBackoffPoll,
  thrownText,
} from '@pollar/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import '../shared.css';
import './RecoveryModal.css';
import { modalChrome } from '../modal-theme';
import { RECOVERY_COPY } from './recovery-copy';
import { RecoveryModalTemplate, type RecoveryView } from './RecoveryModalTemplate';
import { PollarOverlay } from '../PollarOverlay';

/** How often the modal reads again while another device is asked to add this one. */
const APPROVAL_POLL_MS = 3_000;
/** How long the modal waits to read again when the read after a successful action failed. */
const RELOAD_AFTER_FAILURE_MS = 5_000;
/** An enrollment request expires after 15 minutes; past that nothing can approve it. */
const APPROVAL_WINDOW_MS = 15 * 60_000;

interface RecoveryModalProps {
  onClose: () => void;
}

function errorText(err: unknown, language: PollarLanguage): string {
  return cosignRefusalMessage(err, language) ?? thrownText(err, language, transactionErrorMessage(null, null, language));
}

/**
 * The recovery methods of a co-signed or self-custody wallet: add and remove passkeys, confirm
 * an email, approve another device, export the recovery phrase, and, on a
 * device that is not part of the wallet, get back in. Until one method exists
 * the wallet signs nothing but its own setup, so this is also where a locked
 * wallet sends the user.
 */
export function RecoveryModal({ onClose }: RecoveryModalProps) {
  const { getClient, styles, refreshRecovery, appConfig } = usePollar();
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  const language = useModalLanguage();
  const copy = RECOVERY_COPY[language];
  const recovery = getClient().cosign.recovery;

  const [state, setState] = useState<RecoveryState | null>(null);
  const [devices, setDevices] = useState<CosignDevicesContent | null>(null);
  const [thisDeviceKey, setThisDeviceKey] = useState<string | null>(null);
  const [view, setView] = useState<RecoveryView>('overview');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [phrase, setPhrase] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const client = getClient();
    const [nextState, nextDevices, key] = await Promise.all([
      client.cosign.recovery.status(),
      client.cosign.devices(),
      client.cosign.publicKeyHex(),
    ]);
    // Without its list of devices the answer does not say whether this device is one of them: a failed read.
    if (!Array.isArray(nextDevices?.devices)) throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR');
    setState(nextState);
    setDevices(nextDevices);
    setThisDeviceKey(key.toLowerCase());
    if (nextState.email.address) setEmailDraft((d) => d || nextState.email.address!);
    refreshRecovery();
  }, [getClient, refreshRecovery]);

  // Read by the first load's error: a language that settles later must not load the state again.
  const languageRef = useRef(language);
  languageRef.current = language;
  useEffect(() => {
    load().catch((err: unknown) => setError(errorText(err, languageRef.current)));
  }, [load]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(
    () =>
      getClient().onAuthStateChange((authState) => {
        if (authState.step === 'idle') onCloseRef.current();
      }),
    [getClient],
  );

  /** Run one action with its spinner and error, then read the state again. */
  const run = useCallback(
    async (key: string, action: () => Promise<unknown>, after?: { notice?: string; view?: RecoveryView }) => {
      setBusy(key);
      setError(null);
      setNotice(null);
      try {
        try {
          await action();
        } catch (err) {
          setError(errorText(err, language));
          return;
        }
        // The action went through. A failed read after it (a rate limit) must not
        // show as its failure: the user would repeat a step already done, such as
        // an email code that is now spent. Read again a little later instead.
        await load().catch(() => {
          setTimeout(() => void load().catch(() => undefined), RELOAD_AFTER_FAILURE_MS);
        });
        if (after?.notice) setNotice(after.notice);
        if (after?.view) setView(after.view);
      } finally {
        setBusy(null);
      }
    },
    [load, language],
  );

  // The address a send in this view would go to, and the seconds until it may get another code.
  const codeEmail = view === 'recover-email' ? (state?.email.address ?? '') : emailDraft.trim();
  const codeAvailableAt = codeEmail ? recovery.codeAvailableAt(codeEmail) : 0;
  const sendWaitSeconds = codeAvailableAt > now ? Math.ceil((codeAvailableAt - now) / 1000) : 0;
  useEffect(() => {
    if (!codeAvailableAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [codeAvailableAt]);

  const enrolled = !!thisDeviceKey && !!devices?.devices.some((d) => d.publicKey.toLowerCase() === thisDeviceKey);

  // The approval happens on another device, so nothing here learns of it unless
  // this modal reads again: while the request is open it looks every few
  // seconds and says so the moment this device is in.
  const [awaitingApproval, setAwaitingApproval] = useState(false);
  useEffect(() => {
    if (!awaitingApproval) return;
    if (enrolled) {
      setAwaitingApproval(false);
      setNotice(copy.deviceAdded);
      return;
    }
    const stopPoll = startBackoffPoll(load, APPROVAL_POLL_MS);
    const stop = setTimeout(() => setAwaitingApproval(false), APPROVAL_WINDOW_MS);
    return () => {
      stopPoll();
      clearTimeout(stop);
    };
  }, [awaitingApproval, enrolled, load, copy]);

  return (
    <PollarOverlay style={overlayStyle} onClick={busy ? undefined : onClose}>
      <RecoveryModalTemplate
        theme={theme}
        accentColor={accentColor}
        styleOverrides={styleOverrides}
        state={state}
        devices={devices}
        thisDeviceKey={thisDeviceKey}
        thisDeviceEnrolled={enrolled}
        passkeyAvailable={recovery.passkeyAvailable}
        selfCustodyRisks={appConfig.application?.walletCustodyMode === 'SELF_CUSTODY' && devices?.custody === 'SELF_CUSTODY'}
        view={view}
        busy={busy}
        error={error}
        notice={notice}
        emailDraft={emailDraft}
        codeSent={codeSent}
        sendWaitSeconds={sendWaitSeconds}
        phrase={phrase}
        onView={(next) => {
          setError(null);
          setNotice(null);
          setCodeSent(false);
          if (next !== 'export') setPhrase(null);
          setView(next);
        }}
        onEmailDraft={setEmailDraft}
        onAddPasskey={() => void run('passkey', () => recovery.addPasskey(), { notice: copy.passkeyAdded })}
        onRemovePasskey={(id) => void run(`passkey:${id}`, () => recovery.removePasskey(id))}
        onSendEmailCode={() =>
          void run('email-send', async () => {
            try {
              await recovery.startEmail(emailDraft.trim());
              setCodeSent(true);
            } finally {
              setNow(Date.now());
            }
          })
        }
        onConfirmEmail={(code) =>
          void run('email-confirm', () => recovery.confirmEmail(code.trim()), { notice: copy.emailConfirmed, view: 'overview' })
        }
        onApproveDevice={(id) => void run(`approve:${id}`, () => recovery.approveDevice(id), { notice: copy.deviceAdded })}
        onRejectDevice={(id) => void run(`reject:${id}`, () => recovery.rejectDevice(id))}
        onRequestEnrollment={() =>
          void run(
            'enroll',
            async () => {
              await recovery.requestDeviceEnrollment();
              setAwaitingApproval(true);
            },
            { notice: copy.requestSent },
          )
        }
        onRecoverWithPasskey={() =>
          void run('recover-passkey', () => recovery.recoverWithPasskey(), {
            notice: copy.recovered,
          })
        }
        onSendRecoveryCode={() =>
          void run('recover-send', async () => {
            try {
              await recovery.startEmailRecovery();
              setCodeSent(true);
            } finally {
              setNow(Date.now());
            }
          })
        }
        onRecoverWithCode={(code) =>
          void run('recover-code', () => recovery.recoverWithEmailCode(code.trim()), {
            notice: copy.recovered,
            view: 'overview',
          })
        }
        onExport={() =>
          void run('export', async () => {
            try {
              setPhrase(await recovery.exportWallet());
            } catch (err) {
              // The user said no at the prompt: there is nothing to report back to them.
              if (isPollarApiError(err) && err.code === 'SDK_CONFIRMATION_DECLINED') return;
              throw err;
            }
          })
        }
        onClose={onClose}
        language={language}
      />
    </PollarOverlay>
  );
}

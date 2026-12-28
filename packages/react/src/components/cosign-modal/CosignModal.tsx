'use client';

import {
  type CosignRequest,
  type CosignVerification,
  isPollarApiError,
  isTransientApiError,
  startBackoffPoll,
  isPollarNetworkError,
  transactionErrorMessage,
} from '@pollar/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { explorerTxUrl } from '../commons';
import { useCosign } from '../../useCosign';
import '../shared.css';
import './CosignModal.css';
import { CosignModalTemplate } from './CosignModalTemplate';
import { isSignIn } from '../tx-review/tx-review-model';
import { COSIGN_COPY } from './cosign-copy';
import { modalChrome } from '../modal-theme';
import { PollarOverlay } from '../PollarOverlay';

/** How often the prompt looks for the next request while a flow says one is coming. */
const NEXT_REQUEST_EVERY_MS = 2_000;
/** How often the prompt reads a sent transaction again while its chain has not confirmed it. */
const CONFIRMATION_EVERY_MS = 3_000;
/** How often a device that is not linked yet looks whether it has been added. */
const LINK_CHECK_EVERY_MS = 3_000;

interface CosignModalProps {
  /** The approval a flow asks for next (`setCosignNextStep`); the prompt waits for it instead of closing. */
  nextStep?: string | null;
  onClose: () => void;
}

/**
 * The approval prompt of a co-signed wallet. This device reads the unsigned
 * payload of each request before Approve is enabled, so the user only ever
 * confirms a transaction the device checked itself.
 */
export function CosignModal(props: CosignModalProps) {
  const { styles } = usePollar();
  const { overlayStyle } = modalChrome(styles);
  return (
    <PollarOverlay style={overlayStyle}>
      <CosignPrompt {...props} />
    </PollarOverlay>
  );
}

/**
 * The prompt itself, for a flow that shows it inside its own modal (`inline`):
 * no card, no close button; the flow's own X and screens frame it.
 */
export function CosignPrompt({ nextStep = null, onClose, inline = false }: CosignModalProps & { inline?: boolean }) {
  const { getClient, styles, network, openRecoveryModal, recovery, passkeySigning } = usePollar();
  const { theme, accentColor, styleOverrides } = modalChrome(styles);
  const { pending, lastResolved, loaded, loadFailed, refresh, approve, reject, verify, inspectQuorum } = useCosign();
  const language = useModalLanguage();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [verification, setVerification] = useState<CosignVerification | null>(null);
  const [busy, setBusy] = useState<'approving' | 'rejecting' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The request whose approval just failed. Approving it again cannot succeed
  // until something changes (a balance, a fresh request), so Approve stays off.
  const [approveFailedFor, setApproveFailedFor] = useState<string | null>(null);
  // The quorum as this device read it from the signing provider, once per open. Approving
  // anything on a sub-organization that is not the quorum its custody promises would be a
  // vote on a wallet someone else can also control, so a bad reading fails
  // every verification below.
  const [quorumFailure, setQuorumFailure] = useState<string | null>(null);
  // Another origin or install of the same user holds its own key: until it is
  // added, every vote it stamps is refused, so it is told how to add itself.
  const [deviceNotLinked, setDeviceNotLinked] = useState(false);
  // Bumped when this device gets linked while the prompt is open: the quorum
  // and the shown request are checked again with the device now able to vote.
  const [deviceLinks, setDeviceLinks] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setDeviceNotLinked(false);
    setQuorumFailure(null);
    inspectQuorum()
      .then((q) => {
        if (cancelled || q.ok) return;
        if (q.code === 'DEVICE_NOT_ENROLLED') setDeviceNotLinked(true);
        else setQuorumFailure(q.reason);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [inspectQuorum, deviceLinks]);
  // The prompt stays mounted under the recovery modal (inline in a flow, it
  // never closes), so the link is noticed here: at once when the recovery
  // state is read again (a passkey or the email added it), and by polling
  // for a device that approves it from elsewhere.
  useEffect(() => {
    if (!deviceNotLinked) return;
    let stopped = false;
    const check = async () => {
      if (!(await getClient().cosign.isDeviceEnrolled()) || stopped) return;
      stopped = true;
      setDeviceLinks((n) => n + 1);
    };
    void check().catch(() => undefined);
    const stop = startBackoffPoll(check, LINK_CHECK_EVERY_MS);
    return () => {
      stopped = true;
      stop();
    };
  }, [deviceNotLinked, recovery, getClient]);

  const current = pending.find((r) => r.id === selectedId) ?? pending[0] ?? null;

  // Every request resolved while the prompt is open: a flow's earlier steps stay listed as signed.
  // One resolved before it opened belongs to another flow and is left out.
  const [history, setHistory] = useState<CosignRequest[]>([]);
  const resolvedBeforeOpen = useRef(lastResolved?.id);
  useEffect(() => {
    if (!lastResolved || lastResolved.id === resolvedBeforeOpen.current) return;
    setHistory((list) => [...list.filter((r) => r.id !== lastResolved.id), lastResolved]);
  }, [lastResolved]);

  // A request left unsigned holds up the app's flow, so closing over one asks first and only
  // the X gets there: a click outside does nothing. With nothing waiting, the X just closes.
  const [askedToClose, setAskedToClose] = useState(false);
  const confirmingClose = askedToClose && pending.length > 0;
  const requestClose = () => (pending.length > 0 ? setAskedToClose(true) : onClose());

  // Verify whenever the shown request changes; a stale result must never
  // enable Approve for a different request. Keyed by id: every refresh of the
  // pending list hands back new objects for the same requests, and re-running
  // on those would cancel the check in flight.
  const currentRef = useRef(current);
  currentRef.current = current;
  const currentId = current?.id ?? null;
  useEffect(() => {
    const request = currentRef.current;
    if (!request) return;
    setVerification(null);
    setError(null);
    setApproveFailedFor(null);
    let cancelled = false;
    verify(request)
      .then((v) => {
        if (!cancelled) setVerification(v);
      })
      .catch((err: unknown) => {
        if (!cancelled) setVerification({ ok: false, reason: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [currentId, verify, deviceLinks]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    return getClient().onAuthStateChange((authState) => {
      if (authState.step === 'idle') onCloseRef.current();
    });
  }, [getClient]);

  // The prompt closes by itself, with no countdown, once nothing is left to do: a provider's sign-in signed (its
  // signature is sent nowhere and the ramp that asked for it carries on), a transaction confirmed on-chain, or a
  // vote with nothing to read. A signed XDR the app still has to send, a transaction sent and not yet confirmed,
  // or one that failed stays up until closed.
  const done = pending.length === 0 && lastResolved?.status === 'APPROVED' ? lastResolved : null;
  const signIn = !!done && isSignIn(done.operation, done.details ?? {});
  const sent = !!done?.submit?.hash;
  const confirmed = done?.submit?.status === 'SUCCESS';
  const silent = pending.length === 0 && (!lastResolved || (!!done && !done.submit && (!done.signedXdr || signIn)));
  // A flow with another approval coming keeps the prompt up and shows that request when it arrives.
  const awaitingNext = sent && !!nextStep;
  // Nothing closes the prompt before it knows what waits: its first read, or a request resolved in it.
  const knowsQueue = loaded || (!!lastResolved && lastResolved.id !== resolvedBeforeOpen.current);
  const closeNow = knowsQueue && !awaitingNext && (confirmed || silent);
  // A transaction sent and not yet confirmed: read the request again until its chain answers, then close on success.
  const confirming = !!done && done.submit?.status === 'PENDING' && !nextStep;
  const doneId = done?.id;
  useEffect(() => {
    if (!confirming || !doneId) return;
    return startBackoffPoll(() => getClient().cosign.get(doneId, { sync: true }), CONFIRMATION_EVERY_MS);
  }, [confirming, doneId, getClient]);
  useEffect(() => {
    if (!awaitingNext) return;
    return startBackoffPoll(refresh, NEXT_REQUEST_EVERY_MS);
  }, [awaitingNext, refresh]);
  useEffect(() => {
    if (closeNow) onCloseRef.current();
  }, [closeNow, lastResolved?.id]);

  const run = useCallback(
    async (kind: 'approving' | 'rejecting', request: CosignRequest, action: (r: CosignRequest) => Promise<CosignRequest>) => {
      setBusy(kind);
      setError(null);
      try {
        await action(request);
      } catch (err) {
        // fetch rejects with a TypeError when no answer comes back (offline, a replica mid-deploy).
        // Approving again is safe: approve() reads the request back first and never proposes it twice.
        if (isPollarNetworkError(err) || err instanceof TypeError) {
          setError(COSIGN_COPY[language].unreachable);
          void refresh().catch(() => undefined);
          return;
        }
        setError(
          transactionErrorMessage(isPollarApiError(err) ? err.code : null, err instanceof Error ? err.message : null, language),
        );
        // The network fee still on its way, a rate limit or a server error: the
        // same approval goes through on a later try.
        const retryable = isTransientApiError(err) || (isPollarApiError(err) && err.code === 'SDK_COSIGN_GAS_PENDING');
        if (kind === 'approving' && !retryable) setApproveFailedFor(request.id);
      } finally {
        setBusy(null);
      }
    },
    [language, refresh],
  );

  return (
    <CosignModalTemplate
      inline={inline}
      // Opening the account or a trustline takes the device's key, passkey or not.
      passkey={!!passkeySigning?.active && current?.intent !== 'account_create' && current?.operation !== 'change_trust'}
      theme={theme}
      accentColor={accentColor}
      styleOverrides={styleOverrides}
      pending={pending}
      current={current}
      verification={current ? (quorumFailure ? { ok: false, reason: quorumFailure } : verification) : null}
      busy={busy}
      error={error}
      queue={loadFailed ? 'failed' : loaded ? 'read' : 'reading'}
      onRetryLoad={() => void refresh().catch(() => undefined)}
      approveBlocked={!!current && approveFailedFor === current.id}
      deviceNotLinked={deviceNotLinked}
      onLinkDevice={() => {
        onClose();
        openRecoveryModal();
      }}
      {...(lastResolved ? { lastResolved } : {})}
      nextStep={awaitingNext ? nextStep : null}
      language={language}
      network={network}
      history={history}
      explorerUrlOf={(r) => (r.submit?.hash ? explorerTxUrl(r.network, r.submit.hash, network) : null)}
      onSelect={(r) => setSelectedId(r.id)}
      onApprove={(r) => void run('approving', r, approve)}
      onReject={(r) => void run('rejecting', r, reject)}
      onClose={requestClose}
      confirmingClose={confirmingClose}
      onKeepOpen={() => setAskedToClose(false)}
      onCloseAnyway={onClose}
    />
  );
}

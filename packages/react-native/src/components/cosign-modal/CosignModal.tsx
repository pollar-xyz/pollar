import {
  type CosignRequest,
  type CosignVerification,
  isPollarApiError,
  isPollarNetworkError,
  startBackoffPoll,
  transactionErrorMessage,
} from '@pollar/core';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { PollarOverlay } from '../commons';
import { COSIGN_COPY } from './cosign-copy';
import { CosignModalTemplate } from './CosignModalUI';
import { isSignIn } from '../tx-review/tx-review-model';
import { explorerTxUrl } from '../explorer';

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
 * The approval prompt of a co-signed wallet. Verifies each request
 * against the signing provider before enabling Approve.
 */
export function CosignModal({ nextStep = null, onClose }: CosignModalProps) {
  const { getClient, styles, cosign, copyText, network, openRecoveryModal, recovery, passkeySigning } = usePollar();
  const { theme = 'light', accentColor = '#005DB4' } = styles;
  const { pending, lastResolved } = cosign;
  const language = useModalLanguage();
  const copy = COSIGN_COPY[language];

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [verification, setVerification] = useState<CosignVerification | null>(null);
  const [busy, setBusy] = useState<'approving' | 'rejecting' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = pending.find((r) => r.id === selectedId) ?? pending[0] ?? null;

  // A request left unsigned holds up the app's flow, so closing over one asks first: the X and
  // Android's back button get there, a tap on the backdrop does nothing. With nothing waiting, they just close.
  const [askedToClose, setAskedToClose] = useState(false);
  const confirmingClose = askedToClose && pending.length > 0;
  const requestClose = () => (pending.length > 0 ? setAskedToClose(true) : onClose());

  // A read that failed says nothing about what waits: the prompt stays up and offers to read again.
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(() => {
    setLoadFailed(false);
    return getClient()
      .cosign.pending()
      .then(
        () => setLoaded(true),
        () => setLoadFailed(true),
      );
  }, [getClient]);
  useEffect(() => {
    void load();
  }, [load]);

  // Every request resolved while the prompt is open: a flow's earlier steps stay listed as signed.
  // One resolved before it opened belongs to another flow and is left out.
  const [history, setHistory] = useState<CosignRequest[]>([]);
  const resolvedBeforeOpen = useRef(lastResolved?.id);
  useEffect(() => {
    if (!lastResolved || lastResolved.id === resolvedBeforeOpen.current) return;
    setHistory((list) => [...list.filter((r) => r.id !== lastResolved.id), lastResolved]);
  }, [lastResolved]);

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
    return startBackoffPoll(() => getClient().cosign.pending(), NEXT_REQUEST_EVERY_MS);
  }, [awaitingNext, getClient]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (closeNow) onCloseRef.current();
  }, [closeNow, lastResolved?.id]);

  // The quorum as this device read it from the signing provider, once per open; a bad
  // reading fails every verification so nothing is approved on it.
  const [quorumFailure, setQuorumFailure] = useState<string | null>(null);
  // Another install of the same user holds its own key: until it is added,
  // every vote it stamps is refused, so it is told how to add itself.
  const [deviceNotLinked, setDeviceNotLinked] = useState(false);
  // Bumped when this device gets linked while the prompt is open: the quorum
  // and the shown request are checked again with the device now able to vote.
  const [deviceLinks, setDeviceLinks] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setDeviceNotLinked(false);
    setQuorumFailure(null);
    getClient()
      .cosign.inspectQuorum()
      .then((q) => {
        if (cancelled || q.ok) return;
        if (q.code === 'DEVICE_NOT_ENROLLED') setDeviceNotLinked(true);
        else setQuorumFailure(q.reason);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [getClient, deviceLinks]);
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

  // Keyed by id: every refresh of the pending list hands back new objects for
  // the same requests, and re-running on those would cancel the check in flight.
  const currentRef = useRef(current);
  currentRef.current = current;
  const currentId = current?.id ?? null;
  useEffect(() => {
    const request = currentRef.current;
    if (!request) return;
    setVerification(null);
    setError(null);
    let cancelled = false;
    getClient()
      .cosign.verify(request)
      .then((v) => {
        if (!cancelled) setVerification(v);
      })
      .catch((err: unknown) => {
        if (!cancelled) setVerification({ ok: false, reason: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [currentId, getClient, deviceLinks]);

  const run = useCallback(
    async (kind: 'approving' | 'rejecting', request: CosignRequest) => {
      setBusy(kind);
      setError(null);
      try {
        if (kind === 'approving') await getClient().cosign.approve(request);
        else await getClient().cosign.reject(request);
      } catch (err) {
        // fetch rejects with a TypeError when no answer comes back (offline, a replica mid-deploy).
        if (isPollarNetworkError(err) || err instanceof TypeError) setError(copy.unreachable);
        else
          setError(
            transactionErrorMessage(
              isPollarApiError(err) ? err.code : null,
              err instanceof Error ? err.message : null,
              language,
            ),
          );
      } finally {
        setBusy(null);
      }
    },
    [getClient, copy, language],
  );

  return (
    <PollarOverlay onCancel={requestClose} dismissOnBackdrop={false}>
      <CosignModalTemplate
        // Opening the account or a trustline takes the device's key, passkey or not.
        passkey={!!passkeySigning?.active && current?.intent !== 'account_create' && current?.operation !== 'change_trust'}
        theme={theme}
        accentColor={accentColor}
        pending={pending}
        current={current}
        verification={current ? (quorumFailure ? { ok: false, reason: quorumFailure } : verification) : null}
        busy={busy}
        error={error}
        queue={loadFailed ? 'failed' : loaded ? 'read' : 'reading'}
        onRetryLoad={() => void load()}
        deviceNotLinked={deviceNotLinked}
        onLinkDevice={() => {
          onClose();
          openRecoveryModal();
        }}
        {...(lastResolved ? { lastResolved } : {})}
        nextStep={awaitingNext ? nextStep : null}
        language={language}
        network={network}
        copyText={copyText}
        history={history}
        explorerUrlOf={(r) => (r.submit?.hash ? explorerTxUrl(r.network, r.submit.hash, network ?? 'mainnet') : null)}
        onSelect={(r) => setSelectedId(r.id)}
        onApprove={(r) => void run('approving', r)}
        onReject={(r) => void run('rejecting', r)}
        onClose={requestClose}
        confirmingClose={confirmingClose}
        onKeepOpen={() => setAskedToClose(false)}
        onCloseAnyway={onClose}
      />
    </PollarOverlay>
  );
}

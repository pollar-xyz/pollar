import type { CustodyMigrationState } from '../types';

/** The server's answer to a move of a wallet that another request is already moving. */
export const CUSTODY_MIGRATION_IN_PROGRESS_CODE = 'SDK_CUSTODY_MIGRATION_IN_PROGRESS';

const READ_INTERVAL_MS = 5_000;
/**
 * A run cut off on the server leaves its row PENDING for good, so the wait has
 * an end of its own: past the 90s a move request is given, with room for the
 * wallets that follow the first.
 */
const WATCH_BOUND_MS = 180_000;

/** How a move that gave no answer ended, as the migration state shows it. */
export type CustodyMoveOutcome =
  | { kind: 'moved'; state: CustodyMigrationState }
  | { kind: 'failed'; state: CustodyMigrationState; reason: string | null }
  /** The run ended with a wallet moved and others left that nothing is moving. */
  | { kind: 'stopped'; state: CustodyMigrationState }
  /** The bound passed with the move neither finished nor failed. `state` is the last read, when one answered. */
  | { kind: 'unknown'; state: CustodyMigrationState | null };

function outcomeOf(before: CustodyMigrationState, now: CustodyMigrationState): CustodyMoveOutcome | null {
  const required = now.wallets.filter((w) => w.required);
  if (required.length === 0) return { kind: 'moved', state: now };
  // A failure the state already showed before the move was asked for says nothing about this run.
  const failed = required.find((w) => {
    if (w.status !== 'FAILED') return false;
    const was = before.wallets.find((b) => b.chain === w.chain);
    return !(was && was.status === 'FAILED' && was.error === w.error);
  });
  if (failed) return { kind: 'failed', state: now, reason: failed.error };
  if (required.some((w) => w.status !== 'NONE')) return null;
  // The client asks for each wallet in turn: one that moved while the rest never started means the run is over.
  return required.length < before.wallets.filter((w) => w.required).length ? { kind: 'stopped', state: now } : null;
}

/**
 * Follow a move that may be running on the server after its request got no
 * answer, or was refused because another one runs: read the migration state
 * now and then on an interval until it shows how the move ended, or the bound
 * passes. `before` is the state the move was asked from. `onSettled` is called
 * once; the returned function stops the reads without calling it.
 */
export function watchCustodyMove(options: {
  read: () => Promise<CustodyMigrationState>;
  before: CustodyMigrationState;
  onSettled: (outcome: CustodyMoveOutcome) => void;
  intervalMs?: number;
  boundMs?: number;
}): () => void {
  const { read, before, onSettled, intervalMs = READ_INTERVAL_MS, boundMs = WATCH_BOUND_MS } = options;
  const deadline = Date.now() + boundMs;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const tick = async () => {
    const now = await read().catch(() => null);
    if (stopped) return;
    const outcome = now ? outcomeOf(before, now) : null;
    if (outcome) return onSettled(outcome);
    if (Date.now() >= deadline) return onSettled({ kind: 'unknown', state: now });
    timer = setTimeout(() => void tick(), intervalMs);
  };
  void tick();

  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}

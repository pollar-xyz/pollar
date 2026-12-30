// A custody move that gave no answer is followed by its state until it shows
// how the move ended, or a bound passes. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type CustodyMoveOutcome, watchCustodyMove } from '../src/lib/custody-move-watch';
import type { CustodyMigrationState } from '../src/types';

type Row = CustodyMigrationState['wallets'][number];
const row = (chain: Row['chain'], status: Row['status'], extra: Partial<Row> = {}): Row => ({
  chain,
  address: `${chain}-address`,
  required: true,
  status,
  addressChanges: chain !== 'STELLAR',
  newAddress: null,
  error: null,
  ...extra,
});
const stateOf = (...wallets: Row[]): CustodyMigrationState => ({
  required: wallets.some((w) => w.required),
  toCustody: 'COSIGNED',
  choice: false,
  wallets,
});
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Watches with a 5 ms interval over the states `reads` answers in turn (the last one repeats; `null` is a failed read). */
function watch(before: CustodyMigrationState, reads: (CustodyMigrationState | null)[], boundMs = 10_000) {
  let count = 0;
  let stop = () => {};
  const settled = new Promise<CustodyMoveOutcome>((resolve) => {
    stop = watchCustodyMove({
      read: async () => {
        const now = reads[Math.min(count++, reads.length - 1)];
        if (!now) throw new Error('offline');
        return now;
      },
      before,
      onSettled: resolve,
      intervalMs: 5,
      boundMs,
    });
  });
  return { settled, stop, count: () => count };
}

test('a move still running is read again until no wallet is left to move', async () => {
  const before = stateOf(row('SOLANA', 'NONE'));
  const pending = stateOf(row('SOLANA', 'PENDING'));
  const done = stateOf(row('SOLANA', 'DONE', { required: false }));
  const w = watch(before, [pending, null, stateOf(row('SOLANA', 'SUBMITTED')), done]);
  const outcome = await w.settled;
  assert.equal(outcome.kind, 'moved');
  assert.equal(outcome.state, done);
  assert.equal(w.count(), 4, 'a failed read and a move in flight are read past');
});

test('a move that failed settles with the reason the server recorded', async () => {
  const before = stateOf(row('STELLAR', 'NONE'));
  const failed = stateOf(row('STELLAR', 'FAILED', { error: 'the sponsor has no reserve' }));
  const outcome = await watch(before, [stateOf(row('STELLAR', 'PENDING')), failed]).settled;
  assert.deepEqual(outcome, { kind: 'failed', state: failed, reason: 'the sponsor has no reserve' });
});

test('a failure the state showed before the move is not this move failing', async () => {
  const old = row('STELLAR', 'FAILED', { error: 'first attempt' });
  const before = stateOf(old);
  const again = stateOf(row('STELLAR', 'FAILED', { error: 'second attempt' }));
  const w = watch(before, [stateOf(old), stateOf(old), again]);
  const outcome = await w.settled;
  assert.deepEqual(outcome, { kind: 'failed', state: again, reason: 'second attempt' });
  assert.equal(w.count(), 3);
});

test('one wallet moved and the rest never started: the run is over and the move is offered for the rest', async () => {
  const before = stateOf(row('STELLAR', 'NONE'), row('SOLANA', 'NONE'));
  const rest = stateOf(row('STELLAR', 'DONE', { required: false }), row('SOLANA', 'NONE'));
  const w = watch(before, [stateOf(row('STELLAR', 'PENDING'), row('SOLANA', 'NONE')), rest]);
  assert.deepEqual(await w.settled, { kind: 'stopped', state: rest });
});

test('a state that never changes stops being read once the bound passes', async () => {
  const pending = stateOf(row('SOLANA', 'PENDING'));
  const w = watch(stateOf(row('SOLANA', 'NONE')), [pending], 40);
  const outcome = await w.settled;
  assert.deepEqual(outcome, { kind: 'unknown', state: pending });
  const reads = w.count();
  assert.ok(reads > 2, 'read more than once before giving up');
  await wait(30);
  assert.equal(w.count(), reads, 'nothing is read after the bound');
});

test('a wallet that nothing started is waited on to the bound: no answer does not say the move never began', async () => {
  const before = stateOf(row('STELLAR', 'NONE'));
  const outcome = await watch(before, [before], 30).settled;
  assert.equal(outcome.kind, 'unknown');
});

test('stopping ends the reads and settles nothing', async () => {
  let settled = false;
  const w = watch(stateOf(row('SOLANA', 'NONE')), [stateOf(row('SOLANA', 'PENDING'))]);
  void w.settled.then(() => (settled = true));
  await wait(12);
  w.stop();
  const reads = w.count();
  await wait(30);
  assert.equal(w.count(), reads);
  assert.equal(settled, false);
});

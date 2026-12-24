import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PollarApiClient } from '../src/api/client';
import { pollRampOrder } from '../src/api/endpoints/ramps';
import { setServerClockOffset } from '../src/lib/server-clock';
import type { RampOrder } from '../src/types';

const MINUTE = 60_000;

/** Runs the polling on a clock that moves only by its waits (and by `jump`), and returns every wait it took. */
async function waitsOf(script: ((now: number) => RampOrder | Error)[], jumps: Record<number, number> = {}) {
  const realNow = Date.now;
  const realSetTimeout = globalThis.setTimeout;
  let clock = 1_800_000_000_000;
  const waits: number[] = [];
  let read = 0;
  Date.now = () => clock;
  globalThis.setTimeout = ((fn: () => void, ms: number) => {
    waits.push(ms);
    clock += ms;
    return realSetTimeout(fn, 0);
  }) as typeof setTimeout;
  const api = {
    GET: async () => {
      clock += jumps[read] ?? 0;
      const next = script[Math.min(read++, script.length - 1)]!(clock);
      if (next instanceof Error) return { error: { code: 'GATEWAY_ERROR' } };
      return { data: { content: next } };
    },
  } as unknown as PollarApiClient;
  try {
    await pollRampOrder(api, 'o1', { onError: () => {} });
  } finally {
    Date.now = realNow;
    globalThis.setTimeout = realSetTimeout;
  }
  return waits;
}

const order = (now: number, patch: Partial<RampOrder> = {}): RampOrder =>
  ({
    id: 'o1',
    direction: 'ONRAMP',
    state: 'processing',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    legs: [],
    pendingAction: null,
    failure: null,
    nextPollAfter: new Date(now + 3_000).toISOString(),
    ...patch,
  }) as RampOrder;
const approval = { kind: 'COSIGN_APPROVAL', actionId: 'a1', legIndex: 0, cosignRequestId: 'r1', summary: 'Swap' };
const waiting = (now: number) => order(now, { pendingAction: approval } as Partial<RampOrder>);
const done = (now: number) => order(now, { state: 'completed', nextPollAfter: null });

test('an order left waiting on the user is read every 30s after 10 minutes, every minute after an hour', async () => {
  // Reads 0-1 at the server's 3s; read 2 comes 11 minutes on, read 4 an hour on.
  const waits = await waitsOf([waiting, waiting, waiting, waiting, waiting, done], { 2: 11 * MINUTE, 4: 60 * MINUTE });
  assert.deepEqual(waits, [3_000, 3_000, 30_000, 30_000, 60_000]);
});

test('a change goes back to the server pace', async () => {
  const moved = (now: number) => order(now, { pendingAction: { ...approval, actionId: 'a2' } } as Partial<RampOrder>);
  const waits = await waitsOf([waiting, waiting, moved, done], { 2: 11 * MINUTE });
  assert.deepEqual(waits, [3_000, 3_000, 3_000]);
});

test('an order the engine is moving keeps the server pace however long it takes', async () => {
  const waits = await waitsOf([(now) => order(now), (now) => order(now), (now) => order(now), done], {
    2: 90 * MINUTE,
  });
  assert.deepEqual(waits, [3_000, 3_000, 3_000]);
});

test('a failed read does not count as a change', async () => {
  const waits = await waitsOf([waiting, () => new Error('down'), waiting, done], { 2: 11 * MINUTE });
  assert.deepEqual(waits, [3_000, 1_000, 30_000]);
});

test('a caller that stops while a read is out hears nothing more of it, and is told at once', async () => {
  const controller = new AbortController();
  const updates: RampOrder[] = [];
  const api = {
    GET: () => new Promise((resolve) => setTimeout(() => resolve({ data: { content: waiting(Date.now()) } }), 20)),
  } as unknown as PollarApiClient;
  const started = Date.now();
  const polling = pollRampOrder(api, 'o1', { signal: controller.signal, onUpdate: (next) => updates.push(next) });
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(polling, { name: 'AbortError' });
  assert.equal(updates.length, 0);
  assert.ok(Date.now() - started < 1_000, 'the wait before the next read is not served');
});

test('an order whose legs are all done is read until its state is final, though no next read is suggested', async () => {
  const leg = { status: 'COMPLETED' } as RampOrder['legs'][number];
  const closing = (now: number) => order(now, { state: 'settling_onchain', legs: [leg], nextPollAfter: null });
  const waits = await waitsOf([(now) => order(now), closing, closing, done]);
  assert.deepEqual(waits, [3_000, 5_000, 5_000]);
});

test('a held order ends the polling: no next read, a failure and a leg that is not done', async () => {
  const failure = { code: 'COSIGN_REQUEST_EXPIRED' } as RampOrder['failure'];
  const held = (now: number) =>
    order(now, { failure, legs: [{ status: 'HELD' } as RampOrder['legs'][number]], nextPollAfter: null });
  const waits = await waitsOf([(now) => order(now), held, done]);
  assert.deepEqual(waits, [3_000]);
});

test('the next read is timed on the server clock, not on a device clock that runs ahead', async () => {
  // The device is 10 minutes ahead: by its own clock every deadline the server names has passed.
  setServerClockOffset(-600);
  try {
    const waits = await waitsOf([(now) => order(now - 600_000), (now) => order(now - 600_000), done]);
    assert.deepEqual(waits, [3_000, 3_000]);
  } finally {
    setServerClockOffset(0);
  }
});

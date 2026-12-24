// destroy(): a client torn down during its start wires nothing afterwards, and
// one torn down with a confirmation open ends the signing call that waits on it.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { API_KEY, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { NobleKeyManager } from '../src/keys/noble';
import { withSignal } from '../src/lib/abort';

type Internals = {
  _askUser: (input: unknown) => Promise<{ ok: boolean; code?: string }>;
  _confirmationListeners: Set<unknown>;
  _resume: () => Promise<void>;
};

test('a client destroyed while it starts subscribes to nothing', async () => {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const keyManager = new NobleKeyManager(storage, API_KEY);
  let release: (() => void) | null = null;
  const init = keyManager.init.bind(keyManager);
  keyManager.init = async () => {
    await new Promise<void>((resolve) => (release = resolve));
    await init();
  };
  const made = makeClient(() => json({ success: true, content: {} }), { storage, config: { keyManager } });
  await settle();
  made.client.destroy();
  release!();
  await made.client.ready();
  await settle();

  assert.equal(made.visibility.subscribed, 0);
  assert.equal(made.client.getAuthState().step, 'idle');
  assert.deepEqual(made.paths(), [], 'no session check went out');
});

test('a destroyed client does not check its session again', async () => {
  const made = makeClient(() => json({ success: true, content: {} }));
  await made.client.ready();
  made.client.destroy();
  await (made.client as unknown as Internals)._resume();
  assert.deepEqual(made.paths(), []);
});

test('destroy ends an open confirmation as declined and drops its subscribers', async () => {
  const made = makeClient(() => json({ success: true, content: {} }));
  await made.client.ready();
  const internals = made.client as unknown as Internals;
  const lists: number[] = [];
  made.client.onConfirmationRequest((pending) => lists.push(pending.length));
  const answer = internals._askUser({ kind: 'transaction', title: 'Send' });
  assert.equal(made.client.getPendingConfirmations().length, 1);

  made.client.destroy();

  const settled = await answer;
  assert.equal(settled.ok, false);
  assert.equal(settled.code, 'SDK_CONFIRMATION_DECLINED');
  assert.deepEqual(lists, [0, 1, 0], 'the subscriber saw the list empty');
  assert.equal(internals._confirmationListeners.size, 0);
});

function countingSignal() {
  const controller = new AbortController();
  const signal = controller.signal;
  const counts = { added: 0, removed: 0 };
  const add = signal.addEventListener.bind(signal);
  const remove = signal.removeEventListener.bind(signal);
  signal.addEventListener = ((...args: Parameters<typeof add>) => {
    counts.added++;
    add(...args);
  }) as typeof signal.addEventListener;
  signal.removeEventListener = ((...args: Parameters<typeof remove>) => {
    counts.removed++;
    remove(...args);
  }) as typeof signal.removeEventListener;
  return { controller, signal, counts };
}

test('withSignal leaves no listener on the signal once the wait settles', async () => {
  const { signal, counts } = countingSignal();
  assert.equal(await withSignal(Promise.resolve('ok'), signal), 'ok');
  await assert.rejects(withSignal(Promise.reject(new Error('wallet closed')), signal), /wallet closed/);
  assert.deepEqual(counts, { added: 2, removed: 2 });
});

test('withSignal rejects with an AbortError when the signal aborts first, or already has', async () => {
  const { controller, signal } = countingSignal();
  const waiting = withSignal(new Promise(() => {}), signal);
  controller.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  await assert.rejects(withSignal(Promise.resolve('late'), signal), { name: 'AbortError' });
});

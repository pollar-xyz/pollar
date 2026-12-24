// A listener of the app that throws breaks nothing: not the login or the logout
// it was called from, not the listeners after it, not its own subscribe call.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { json, makeClient, memoryStorage, sessionKey, sessionRow } from './helpers/client-runtime';
import type { AuthState } from '../src/index';

type Internals = {
  _storeSession: (session: unknown) => Promise<void>;
  _session: unknown;
};

const boom = () => {
  throw new Error('listener bug');
};

async function loggedIn() {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const made = makeClient(() => json({ success: true, content: {} }), { storage });
  await made.client.ready();
  return made;
}

test('subscribing with a callback that throws on the replay still returns the unsubscribe', async () => {
  const { client, log } = await loggedIn();
  const subscribes = [
    client.onAuthStateChange.bind(client),
    client.onNetworkStateChange.bind(client),
    client.onTxHistoryStateChange.bind(client),
    client.onWalletBalanceStateChange.bind(client),
    client.onEnabledAssetsStateChange.bind(client),
    client.onSessionsStateChange.bind(client),
  ] as ((cb: () => void) => () => void)[];
  for (const subscribe of subscribes) {
    const unsubscribe = subscribe(boom);
    assert.equal(typeof unsubscribe, 'function');
    unsubscribe();
  }
  assert.ok(log.said('listener threw on replay'));
  client.destroy();
});

test('a logout reaches idle, and the listeners after the one that throws, whatever store it listens to', async () => {
  const { client, storage } = await loggedIn();
  let armed = false;
  const throwing = () => {
    if (armed) boom();
  };
  client.onTxHistoryStateChange(throwing);
  client.onWalletBalanceStateChange(throwing);
  client.onEnabledAssetsStateChange(throwing);
  client.onSessionsStateChange(throwing);
  client.onNetworkStateChange(throwing);
  client.onAuthStateChange(throwing);
  const seen: AuthState['step'][] = [];
  client.onAuthStateChange((state) => seen.push(state.step));
  let historyAfter = 0;
  client.onTxHistoryStateChange(() => historyAfter++);
  armed = true;

  await client.logout();

  assert.equal(client.getAuthState().step, 'idle');
  assert.equal(seen[seen.length - 1], 'idle');
  assert.ok(historyAfter >= 2, 'the listener after the throwing one got the reset');
  assert.equal(storage.data.has(await sessionKey()), false);
  client.destroy();
});

test('a login ends authenticated when a store listener throws on the reset it causes', async () => {
  const { client } = makeClient(() => json({ success: true, content: {} }));
  await client.ready();
  let armed = false;
  for (const subscribe of [client.onTxHistoryStateChange.bind(client), client.onAuthStateChange.bind(client)] as ((
    cb: () => void,
  ) => () => void)[]) {
    subscribe(() => {
      if (armed) boom();
    });
  }
  armed = true;
  await (client as unknown as Internals)._storeSession({ ...sessionRow(), data: undefined });
  assert.equal(client.getAuthState().step, 'authenticated');
  client.destroy();
});

test('setNetwork and setLocale reach the listeners after one that throws', async () => {
  const { client } = makeClient(() => json({ success: true, content: {} }));
  await client.ready();
  const networks: string[] = [];
  const locales: (string | undefined)[] = [];
  let armed = false;
  client.onNetworkStateChange(() => {
    if (armed) boom();
  });
  client.onLocaleChange(boom);
  client.onNetworkStateChange((state) => networks.push(state.step === 'connected' ? state.network : state.step));
  client.onLocaleChange((locale) => locales.push(locale));
  armed = true;
  client.setNetwork('mainnet');
  client.setLocale('es');
  assert.equal(networks[networks.length - 1], 'mainnet');
  assert.deepEqual(locales, ['es']);
  client.destroy();
});

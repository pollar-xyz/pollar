// A storage adapter that throws (a locked Keychain, a value over the adapter's
// limit) costs persistence, never the session in memory or the client itself.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { API_KEY, json, makeClient, memoryStorage, sessionKey, sessionRow } from './helpers/client-runtime';
import { NobleKeyManager } from '../src/keys/noble';

type Internals = {
  _storeSession: (session: unknown) => Promise<void>;
  _restoreSession: () => Promise<void>;
  _session: { clientSessionId: string } | null;
  _refreshTimer: unknown;
};

test('a login whose session write fails ends authenticated, with the refresh armed', async () => {
  const storage = memoryStorage();
  const key = await sessionKey();
  const { client, log } = makeClient(() => json({ success: true, content: {} }), { storage });
  await client.ready();
  storage.failSet = (k) => k === key;
  const internals = client as unknown as Internals;

  await internals._storeSession(sessionRow());

  assert.equal(client.getAuthState().step, 'authenticated');
  assert.ok(internals._refreshTimer, 'the proactive refresh is armed');
  assert.ok(log.said('Failed to persist the session'));
  assert.equal(storage.data.has(key), false);
  client.destroy();
});

test('a cold start over a storage that cannot be read ends ready and logged out', async () => {
  const storage = memoryStorage();
  const key = await sessionKey();
  storage.data.set(key, JSON.stringify(sessionRow()));
  storage.failGet = (k) => k === key;
  const { client, visibility, log } = makeClient(() => json({ success: true, content: {} }), { storage });

  await client.ready();

  assert.equal(client.getAuthState().step, 'idle');
  assert.equal(visibility.subscribed, 1, 'the client finished its start');
  assert.ok(log.said('Could not read the session from storage'));
  assert.ok(storage.data.has(key), 'the row is left for the next start');
  client.destroy();
});

test('a restore that cannot read storage keeps the session already held', async () => {
  const storage = memoryStorage();
  const key = await sessionKey();
  storage.data.set(key, JSON.stringify(sessionRow()));
  const { client } = makeClient(() => json({ success: true, content: {} }), { storage });
  await client.ready();
  const internals = client as unknown as Internals;
  assert.equal(internals._session?.clientSessionId, 'cs_1');

  storage.failGet = (k) => k === key;
  await internals._restoreSession();

  assert.equal(internals._session?.clientSessionId, 'cs_1');
  assert.equal(client.getAuthState().step, 'authenticated');
  client.destroy();
});

test('a key read that fails gives a key for this run and leaves the stored one in place', async () => {
  const storage = memoryStorage();
  const first = new NobleKeyManager(storage, API_KEY);
  const original = await first.getThumbprint();
  const stored = [...storage.data.entries()];
  assert.equal(stored.length, 1);

  storage.failGet = () => true;
  const unreadable = new NobleKeyManager(storage, API_KEY);
  const temporary = await unreadable.getThumbprint();
  assert.notEqual(temporary, original);
  assert.deepEqual([...storage.data.entries()], stored, 'the stored key is untouched');

  storage.failGet = null;
  const later = new NobleKeyManager(storage, API_KEY);
  assert.equal(await later.getThumbprint(), original);
});

test('a stored key that is not a key is replaced', async () => {
  const storage = memoryStorage();
  const first = new NobleKeyManager(storage, API_KEY);
  await first.init();
  const [key] = [...storage.data.keys()];
  storage.data.set(key!, 'not!a!key');
  const next = new NobleKeyManager(storage, API_KEY);
  await next.init();
  assert.notEqual(storage.data.get(key!), 'not!a!key');
});

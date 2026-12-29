// A storage adapter or a key manager that never answers does not hold the client:
// each step of the start waits its own time, says in the log which one ran out,
// and the client goes on. A device key that could not be read does not end the
// session bound to it. Timers are mocked. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { API_KEY, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { NobleKeyManager } from '../src/keys/noble';
import { WebCryptoKeyManager } from '../src/keys/web-crypto';

const never = <T>() => new Promise<T>(() => {});
const ok = () => json({ success: true, content: { clientSessionId: 'cs_1' } });

function watch(p: Promise<unknown>) {
  const seen = { settled: false };
  void p.then(
    () => (seen.settled = true),
    () => (seen.settled = true),
  );
  return seen;
}

async function tick(ms: number) {
  mock.timers.tick(ms);
  await settle(30);
}

/** Runs `body` over mocked timers; real ones are back before the client clears its own. */
async function withMockedTimers(body: () => Promise<void>) {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await body();
  } finally {
    mock.timers.reset();
  }
}

test('a cleanup removal that never settles is not waited for', async () => {
  const storage = memoryStorage();
  storage.remove = () => never();
  const made = makeClient(ok, { storage });
  await made.client.ready();
  await made.client.getAppConfig();
  assert.ok(made.paths().length > 0, 'requests go out');
  made.client.destroy();
});

test('a storage whose reads never settle: each read runs out by itself and the client starts logged out', async () => {
  await withMockedTimers(async () => {
    const storage = memoryStorage();
    storage.get = () => never();
    const made = makeClient(ok, { storage, config: { keyManager: new NobleKeyManager(memoryStorage(), API_KEY) } });
    const ready = watch(made.client.ready());
    await settle(30);
    assert.equal(ready.settled, false);
    await tick(1_000);
    assert.ok(made.log.said('DPoP nonce read'), 'the nonce read is named');
    await tick(1_000);
    assert.ok(made.log.said('clock offset read'), 'the clock offset read is named');
    await tick(4_999);
    assert.equal(ready.settled, false, 'the session read has five seconds');
    await tick(2);
    assert.ok(made.log.said('session read'), 'the session read is named');
    assert.equal(ready.settled, true);
    assert.equal(made.client.getAuthState().step, 'idle');
    mock.timers.reset();
    await made.client.getAppConfig();
    assert.ok(made.paths().length > 0, 'requests go out');
    made.client.destroy();
  });
});

/** A storage whose session read is answered by `release`, the other reads at once. */
async function slowSessionRead() {
  const storage = memoryStorage();
  const key = await sessionKey();
  storage.data.set(key, JSON.stringify(sessionRow()));
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const get = storage.get.bind(storage);
  storage.get = async (k: string) => {
    if (k === key) await gate;
    return get(k);
  };
  return { storage, release };
}

test('a session read that answers late is restored when nothing happened meanwhile', async () => {
  await withMockedTimers(async () => {
    const { storage, release } = await slowSessionRead();
    const made = makeClient(ok, { storage });
    const ready = watch(made.client.ready());
    await settle(30);
    await tick(5_001);
    assert.equal(ready.settled, true);
    assert.equal(made.client.getAuthState().step, 'idle');
    release();
    await settle(60);
    assert.equal(made.client.getAuthState().step, 'authenticated');
    assert.ok(made.log.said('answered late'));
    mock.timers.reset();
    made.client.destroy();
  });
});

test('a session read that answers late is left alone once a login began', async () => {
  await withMockedTimers(async () => {
    const { storage, release } = await slowSessionRead();
    const made = makeClient(ok, { storage });
    void made.client.ready();
    await settle(30);
    await tick(5_001);
    made.client.beginEmailLogin();
    await settle(30);
    const step = made.client.getAuthState().step;
    assert.notEqual(step, 'idle');
    release();
    await settle(60);
    assert.equal(made.client.getAuthState().step, step, 'the login keeps the state');
    mock.timers.reset();
    made.client.destroy();
  });
});

test('a key manager whose init never settles is waited for five seconds', async () => {
  await withMockedTimers(async () => {
    const storage = memoryStorage();
    const keyManager = new NobleKeyManager(storage, API_KEY);
    keyManager.init = () => never();
    const made = makeClient(ok, { storage, config: { keyManager } });
    const ready = watch(made.client.ready());
    await settle(30);
    await tick(4_999);
    assert.equal(ready.settled, false);
    await tick(2);
    assert.equal(ready.settled, true);
    assert.ok(made.log.said('KeyManager init did not answer'));
    mock.timers.reset();
    made.client.destroy();
  });
});

test('a device key that cannot be read leaves the session bound to it in storage, for the next start', async () => {
  const storage = memoryStorage();
  const jkt = await new NobleKeyManager(storage, API_KEY).getThumbprint();
  const key = await sessionKey();
  storage.data.set(key, JSON.stringify(sessionRow({ dpopJkt: jkt })));

  storage.failGet = (k) => k.startsWith('pollar:dpop-key:');
  const locked = makeClient(ok, { storage });
  await locked.client.ready();
  await settle();
  assert.equal(locked.client.getAuthState().step, 'idle', 'this start goes on without the session');
  assert.ok(storage.data.has(key), 'the row is still there');
  assert.ok(locked.log.said('left in storage'));
  assert.equal(locked.paths().includes('GET /auth/session/resume'), false, 'nothing is signed with a stand-in key');
  locked.client.destroy();

  storage.failGet = null;
  const healthy = makeClient(ok, { storage });
  await healthy.client.ready();
  assert.equal(healthy.client.getAuthState().step, 'authenticated', 'the next start restores it');
  healthy.client.destroy();
});

test('a device key that is known to be another one still ends the session', async () => {
  const storage = memoryStorage();
  const key = await sessionKey();
  storage.data.set(key, JSON.stringify(sessionRow({ dpopJkt: 'a-key-that-is-gone' })));
  const made = makeClient(ok, { storage });
  await made.client.ready();
  await settle();
  assert.equal(made.client.getAuthState().step, 'idle');
  assert.equal(storage.data.has(key), false, 'the row is removed');
  made.client.destroy();
});

type OpenRequest = {
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onblocked: (() => void) | null;
  onupgradeneeded: (() => void) | null;
  result?: { close: () => void };
};

/** An IndexedDB whose open request fires nothing until the test does. */
function silentIndexedDB() {
  const requests: OpenRequest[] = [];
  const indexedDB = {
    open: () => {
      const req: OpenRequest = { onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
      requests.push(req);
      return req;
    },
  };
  return { indexedDB, requests };
}

test('the web key manager gives a key for this page when the database does not open in three seconds', async () => {
  const idb = silentIndexedDB();
  const globals = globalThis as { indexedDB?: unknown };
  const before = globals.indexedDB;
  globals.indexedDB = idb.indexedDB;
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const keys = new WebCryptoKeyManager(API_KEY);
    const pending = keys.init();
    const init = watch(pending);
    await settle(30);
    await tick(2_999);
    assert.equal(init.settled, false);
    await tick(2);
    // Past the timeout, init still generates and exports a key with WebCrypto, which runs on
    // real time: a fixed number of turns is not enough on a slow runner, so wait for it.
    await pending;
    assert.equal(init.settled, true);
    assert.equal(typeof (await keys.getThumbprint()), 'string');
    assert.equal(keys.storedKeyUnread(), true, 'the key stands in for one that was not read');
    assert.equal(idb.requests.length, 1, 'nothing was written over the stored pair');

    // The database opens after all: the connection nobody waits for is closed.
    let closed = 0;
    idb.requests[0]!.result = { close: () => closed++ };
    idb.requests[0]!.onsuccess?.();
    assert.equal(closed, 1);
  } finally {
    mock.timers.reset();
    globals.indexedDB = before;
  }
});

test('the web key manager does not wait on a blocked open', async () => {
  const idb = silentIndexedDB();
  const globals = globalThis as { indexedDB?: unknown };
  const before = globals.indexedDB;
  globals.indexedDB = idb.indexedDB;
  try {
    const keys = new WebCryptoKeyManager(API_KEY);
    const init = keys.init();
    await settle(30);
    idb.requests[0]!.onblocked?.();
    await init;
    assert.equal(keys.storedKeyUnread(), true);
  } finally {
    globals.indexedDB = before;
  }
});

test('without IndexedDB the web key manager has no stored key it failed to read', async () => {
  const globals = globalThis as { indexedDB?: unknown };
  const before = globals.indexedDB;
  delete globals.indexedDB;
  try {
    const keys = new WebCryptoKeyManager(API_KEY);
    await keys.init();
    assert.equal(keys.storedKeyUnread(), false, 'a session bound to another key is known to be lost');
  } finally {
    globals.indexedDB = before;
  }
});

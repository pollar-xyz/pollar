// The token refresh and the request middleware around it: tabs that refresh
// together, a device clock that is off, an idle client, a request with no
// proof, and a 401 that is not about the token.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { API_KEY, type Call, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { NobleKeyManager } from '../src/keys/noble';
import type { PollarClient } from '../src/index';

type Internals = {
  _session: { clientSessionId: string; token: { accessToken: string; refreshToken: string; expiresAt: number } } | null;
  _clockOffsetSec: number;
  _lastRequestAt: number;
  _refreshTimer: unknown;
  _maybeProactiveRefresh: () => Promise<void>;
  _api: { POST: (path: string, init: unknown) => Promise<unknown>; GET: (path: string, init?: unknown) => Promise<unknown> };
};
const inside = (client: PollarClient) => client as unknown as Internals;
const nowSec = () => Math.floor(Date.now() / 1000);

let serial = 1;
const rotation = (expiresIn = 600) => {
  serial++;
  return { accessToken: `at_${serial}`, refreshToken: `rt_${serial}`, expiresAt: nowSec() + expiresIn + serial };
};
const refreshed = () => json({ success: true, content: { token: rotation() } });

const live: PollarClient[] = [];
afterEach(() => {
  for (const client of live.splice(0)) client.destroy();
  delete (navigator as { locks?: unknown }).locks;
});

async function loggedIn(
  respond: (call: Call) => Response | Promise<Response>,
  options: { storage?: ReturnType<typeof memoryStorage>; row?: Record<string, unknown>; config?: Record<string, unknown> } = {},
) {
  const storage = options.storage ?? memoryStorage();
  if (options.row !== undefined || !options.storage) {
    storage.data.set(await sessionKey(), JSON.stringify(sessionRow(options.row)));
  }
  const made = makeClient(respond, { storage, ...(options.config ? { config: options.config } : {}) });
  live.push(made.client);
  await made.client.ready();
  await settle();
  made.calls.length = 0;
  return made;
}

/** Web Locks, as far as the client uses them: one holder per name, the rest wait in order. */
function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>();
  const state = { requests: 0 };
  (navigator as { locks?: unknown }).locks = {
    request: (name: string, _options: unknown, callback: () => Promise<unknown>) => {
      state.requests++;
      const run = (tails.get(name) ?? Promise.resolve()).then(() => callback());
      tails.set(
        name,
        run.catch(() => undefined),
      );
      return run;
    },
  };
  return state;
}

test('two tabs refreshing together send the refresh token once; the second takes the first one result', async () => {
  const locks = fakeLocks();
  const storage = memoryStorage();
  let refreshes = 0;
  const respond = async (call: Call) => {
    if (call.path !== '/auth/refresh') return json({ success: true, content: {} });
    refreshes++;
    await settle(3);
    return refreshed();
  };
  const a = await loggedIn(respond, { storage, row: {} });
  const b = await loggedIn(respond, { storage });
  refreshes = 0;

  await Promise.all([a.client.refresh(), b.client.refresh()]);

  assert.equal(refreshes, 1, 'one request reached the server');
  assert.ok(locks.requests >= 2);
  assert.equal(inside(b.client)._session?.token.refreshToken, inside(a.client)._session?.token.refreshToken);
  const stored = JSON.parse(storage.data.get(await sessionKey())!) as { token: { refreshToken: string } };
  assert.equal(stored.token.refreshToken, inside(a.client)._session?.token.refreshToken);
  const state = b.client.getAuthState();
  assert.equal(state.step === 'authenticated' && state.session.token.refreshToken, stored.token.refreshToken);
});

test('a stored token that is not later than the one held is not taken: the refresh goes to the server', async () => {
  fakeLocks();
  const made = await loggedIn((call) => (call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} })));
  const held = inside(made.client)._session!.token;
  made.storage.data.set(
    await sessionKey(),
    JSON.stringify(sessionRow({ token: { accessToken: 'at_old', refreshToken: 'rt_old', expiresAt: held.expiresAt - 30 } })),
  );

  await made.client.refresh();

  assert.deepEqual(made.paths(), ['POST /auth/refresh']);
  assert.equal((made.calls[0]!.body as { refreshToken: string }).refreshToken, held.refreshToken);
});

test('a lock that cannot be taken does not stop the refresh', async () => {
  (navigator as { locks?: unknown }).locks = { request: () => Promise.reject(new Error('locks are not available here')) };
  const made = await loggedIn((call) => (call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} })));
  await made.client.refresh();
  assert.deepEqual(made.paths(), ['POST /auth/refresh']);
});

test('a runtime without Web Locks refreshes as before', async () => {
  const made = await loggedIn((call) => (call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} })));
  await made.client.refresh();
  assert.deepEqual(made.paths(), ['POST /auth/refresh']);
  assert.match(inside(made.client)._session!.token.accessToken, /^at_\d+$/);
});

test('the expiry is read on the server clock: a device an hour behind renews a token that looks fresh to it', async () => {
  const made = await loggedIn((call) => (call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} })));
  inside(made.client)._clockOffsetSec = 3600;
  await inside(made.client)._maybeProactiveRefresh();
  assert.deepEqual(made.paths(), ['POST /auth/refresh']);
});

test('a device an hour ahead does not renew a token the server still honors', async () => {
  const made = await loggedIn((call) => (call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} })), {
    row: { token: { accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: nowSec() + 600 } },
  });
  // The device reads one hour later than the server: by its own clock the token expired 50 minutes ago.
  inside(made.client)._session!.token.expiresAt = nowSec() - 3000;
  inside(made.client)._clockOffsetSec = -3600;
  await inside(made.client)._maybeProactiveRefresh();
  assert.deepEqual(made.paths(), []);
  assert.ok(inside(made.client)._refreshTimer, 'the refresh is scheduled for later');
});

test('a clock offset that was never learned leaves the device clock as it is', async () => {
  const made = await loggedIn((call) => (call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} })));
  inside(made.client)._clockOffsetSec = undefined as unknown as number;
  await inside(made.client)._maybeProactiveRefresh();
  assert.deepEqual(made.paths(), [], 'a token with ten minutes left is not renewed');
});

test('maxIdleMs: the refresh itself does not count as activity', async () => {
  const made = await loggedIn((call) => (call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} })), {
    config: { maxIdleMs: 60_000 },
  });
  const internals = inside(made.client);
  const longAgo = Date.now() - 10 * 60_000;
  internals._lastRequestAt = longAgo;
  await made.client.refresh();
  assert.equal(internals._lastRequestAt, longAgo, 'still idle after a refresh');

  internals._session!.token.expiresAt = nowSec() - 5;
  await internals._maybeProactiveRefresh();
  assert.deepEqual(made.paths(), ['POST /auth/refresh'], 'an idle client is not renewed by the timer');

  await internals._api.GET('/tx/history');
  assert.ok(internals._lastRequestAt > longAgo, 'a request of the app counts');
});

test('without a DPoP proof the request carries no token, and its 401 spends no refresh', async () => {
  const storage = memoryStorage();
  const keyManager = new NobleKeyManager(storage, API_KEY);
  const made = await loggedIn(
    (call) => (call.path === '/tx/history' ? json({ code: 'SDK_AUTH_REQUIRED', success: false }, 401) : refreshed()),
    { storage, row: {}, config: { keyManager } },
  );
  keyManager.sign = async () => {
    throw new Error('SubtleCrypto is unavailable');
  };

  await inside(made.client)._api.GET('/tx/history');

  assert.deepEqual(made.paths(), ['GET /tx/history']);
  assert.equal(made.calls[0]!.headers.get('Authorization'), null);
  assert.equal(made.calls[0]!.headers.get('DPoP'), null);
  assert.ok(inside(made.client)._session, 'the session is kept');
});

test('a 401 from a login endpoint does not touch the session the user still holds', async () => {
  const made = await loggedIn((call) => {
    if (call.path === '/auth/email/verify-code') return json({ code: 'EXPIRED_CLIENT_ID', success: false }, 401);
    if (call.path === '/auth/refresh') return json({ code: 'SDK_AUTH_INVALID_TOKEN', success: false }, 401);
    return json({ success: true, content: {} });
  });
  // A second login started while logged in: its code check fails for its own reasons.
  await inside(made.client)._api.POST('/auth/email/verify-code', { body: { clientSessionId: 'cs_new', code: '123456' } });

  assert.deepEqual(made.paths(), ['POST /auth/email/verify-code']);
  assert.equal(inside(made.client)._session?.clientSessionId, 'cs_1');
  assert.equal(made.client.getAuthState().step, 'authenticated');
});

test('the session endpoints under /auth still renew an expired token', async () => {
  let lists = 0;
  const made = await loggedIn((call) => {
    if (call.path === '/auth/sessions') {
      return ++lists === 1
        ? json({ code: 'SDK_AUTH_TOKEN_EXPIRED', success: false }, 401)
        : json({ success: true, content: { sessions: [] } });
    }
    return call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} });
  });
  assert.deepEqual(await made.client.listSessions(), []);
  assert.deepEqual(made.paths(), ['GET /auth/sessions', 'POST /auth/refresh', 'GET /auth/sessions']);
});

test('a 401 to a request that carried the token still renews it, and a GET goes again', async () => {
  let reads = 0;
  const made = await loggedIn((call) => {
    if (call.path === '/tx/history') {
      return ++reads === 1 ? json({ code: 'SDK_AUTH_TOKEN_EXPIRED', success: false }, 401) : json({ success: true });
    }
    return call.path === '/auth/refresh' ? refreshed() : json({ success: true, content: {} });
  });
  await inside(made.client)._api.GET('/tx/history');
  assert.deepEqual(made.paths(), ['GET /tx/history', 'POST /auth/refresh', 'GET /tx/history']);
});

test('a base URL with /auth/ in its own path does not turn every request into a login request', async () => {
  let reads = 0;
  const made = await loggedIn(
    (call) => {
      if (call.path.endsWith('/tx/history')) {
        return ++reads === 1 ? json({ code: 'SDK_AUTH_TOKEN_EXPIRED', success: false }, 401) : json({ success: true });
      }
      return call.path.endsWith('/auth/refresh') ? refreshed() : json({ success: true, content: {} });
    },
    { config: { baseUrl: 'https://proxy.test/auth/pollar' } },
  );
  await inside(made.client)._api.GET('/tx/history');
  assert.deepEqual(
    made.paths().map((p) => p.replace('/auth/pollar/v3', '')),
    ['GET /tx/history', 'POST /auth/refresh', 'GET /tx/history'],
  );
});

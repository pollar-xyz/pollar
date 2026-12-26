// logout() and the session check at start: what ends a session and what does
// not, and what a logout still owes when its own token renewal fails.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { API_KEY, type Call, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { NobleKeyManager } from '../src/keys/noble';

type Internals = {
  _walletAdapter: unknown;
  _session: { clientSessionId: string; token: { accessToken: string } } | null;
  _resume: () => Promise<void>;
  _resumeBackoffUntil: number;
};

const expired = (code: string) => json({ code, success: false }, 401);
const rotated = () =>
  json({
    success: true,
    content: { token: { accessToken: 'at_2', refreshToken: 'rt_2', expiresAt: Math.floor(Date.now() / 1000) + 600 } },
  });

async function loggedIn(respond: (call: Call) => Response) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const keyManager = new NobleKeyManager(storage, API_KEY);
  let resets = 0;
  const reset = keyManager.reset.bind(keyManager);
  keyManager.reset = async () => {
    resets++;
    await reset();
  };
  const made = makeClient(respond, { storage, config: { keyManager } });
  await made.client.ready();
  await settle();
  let disconnects = 0;
  (made.client as unknown as Internals)._walletAdapter = {
    type: 'probe',
    disconnect: async () => {
      disconnects++;
    },
  };
  return { ...made, resets: () => resets, disconnects: () => disconnects };
}

test('a logout whose own refresh fails still disconnects the wallet and rotates the key', async () => {
  const made = await loggedIn((call) => {
    if (call.path === '/auth/logout') return expired('SDK_AUTH_TOKEN_EXPIRED');
    if (call.path === '/auth/refresh') return expired('SDK_AUTH_REFRESH_REUSED');
    return json({ success: true, content: {} });
  });

  await made.client.logout();

  assert.equal(made.client.getAuthState().step, 'idle');
  assert.equal(made.disconnects(), 1, 'the wallet adapter was disconnected');
  assert.equal(made.resets(), 1, 'the DPoP key was rotated');
  assert.equal(made.storage.data.has(await sessionKey()), false);
  assert.equal(made.log.said('Logout superseded'), false);
  made.client.destroy();
});

test('a logout with an expired access token revokes the session once the token is renewed', async () => {
  let logouts = 0;
  const made = await loggedIn((call) => {
    if (call.path === '/auth/logout') return ++logouts === 1 ? expired('SDK_AUTH_TOKEN_EXPIRED') : json({ success: true });
    if (call.path === '/auth/refresh') return rotated();
    return json({ success: true, content: {} });
  });

  await made.client.logout();

  const sent = made.calls.filter((c) => c.path === '/auth/logout');
  assert.equal(sent.length, 2, 'the logout went again after the refresh');
  assert.match(sent[1]!.headers.get('Authorization') ?? '', /^DPoP at_2$/);
  assert.equal(made.client.getAuthState().step, 'idle');
  assert.equal(made.disconnects(), 1);
  assert.equal(made.resets(), 1);
  made.client.destroy();
});

test('a logout that a newer login replaced leaves that login alone', async () => {
  let release: (() => void) | null = null;
  const made = await loggedIn(() => json({ success: true, content: {} }));
  const internals = made.client as unknown as Internals & { _storeSession: (s: unknown) => Promise<void> };
  const disconnect = new Promise<void>((resolve) => (release = resolve));
  internals._walletAdapter = { type: 'probe', disconnect: () => disconnect };

  const loggingOut = made.client.logout();
  await settle();
  await internals._storeSession(sessionRow({ clientSessionId: 'cs_2' }));
  release!();
  await loggingOut;

  assert.equal(internals._session?.clientSessionId, 'cs_2');
  assert.equal(made.client.getAuthState().step, 'authenticated');
  assert.equal(made.resets(), 0, 'the key the new session is bound to stays');
  made.client.destroy();
});

for (const status of [403, 410]) {
  test(`a ${status} on the session check keeps the session, unverified, to be checked again`, async () => {
    const made = await loggedIn((call) =>
      call.path === '/auth/session/resume'
        ? json({ code: 'ORIGIN_NOT_ALLOWED', success: false }, status)
        : json({ success: true, content: {} }),
    );
    const internals = made.client as unknown as Internals;
    const state = made.client.getAuthState();
    assert.equal(state.step, 'authenticated');
    assert.equal(state.step === 'authenticated' && state.verified, false);
    assert.ok(made.storage.data.has(await sessionKey()), 'the row stays');
    assert.ok(internals._resumeBackoffUntil > Date.now(), 'the next check waits its backoff');

    // The next check, once the server takes the request.
    internals._resumeBackoffUntil = 0;
    made.calls.length = 0;
    await internals._resume();
    assert.deepEqual(made.paths(), ['GET /auth/session/resume']);
    made.client.destroy();
  });
}

test('a 401 on the session check, with a refresh the server refuses, ends the session', async () => {
  const made = await loggedIn((call) => {
    if (call.path === '/auth/session/resume') return expired('SDK_AUTH_INVALID_TOKEN');
    if (call.path === '/auth/refresh') return expired('SDK_AUTH_INVALID_TOKEN');
    return json({ success: true, content: {} });
  });
  assert.equal(made.client.getAuthState().step, 'idle');
  assert.equal(made.storage.data.has(await sessionKey()), false);
  made.client.destroy();
});

test('a login begun right after an unawaited logout keeps its own steps: idle never lands over it', async () => {
  let release: (() => void) | null = null;
  const made = makeClient(async (call) => {
    if (call.path === '/auth/session') await new Promise<void>((resolve) => (release = resolve));
    return json({ success: true, content: { clientSessionId: 'cs_new' } });
  });
  await made.client.ready();
  await settle();
  const steps: string[] = [];
  made.client.onAuthStateChange((state) => steps.push(state.step));
  steps.length = 0;

  // What a login modal's retry does: neither call is awaited.
  void made.client.logout();
  made.client.beginEmailLogin();
  await settle();
  assert.ok(steps.length > 0, 'the login reported a step');
  assert.ok(!steps.includes('idle'), `no idle over the login: ${steps.join(', ')}`);
  release!();
  await settle();
  assert.equal(made.client.getAuthState().step, 'entering_email');
  assert.ok(!steps.includes('idle'), `no idle over the login: ${steps.join(', ')}`);
  made.client.destroy();
});

test('a logout with no login after it still ends idle', async () => {
  const made = await loggedIn(() => json({ success: true, content: {} }));
  await made.client.logout();
  assert.equal(made.client.getAuthState().step, 'idle');
  made.client.destroy();
});

test('listSessions called before the start finished waits for the session it restores', async () => {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const made = makeClient(
    (call) => json({ success: true, content: call.path === '/auth/sessions' ? { sessions: [{ familyId: 'f1' }] } : {} }),
    { storage },
  );
  // No `ready()` first: the session is still being read from storage.
  assert.deepEqual(await made.client.listSessions(), [{ familyId: 'f1' }]);
  made.client.destroy();
});

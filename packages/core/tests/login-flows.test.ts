// Where a login starts: a Solana wallet connects before the first request, and
// hosted OAuth fails at once on a runtime that cannot show its page.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { json, makeClient, settle } from './helpers/client-runtime';
import { loginWithSolanaAdapter } from '../src/client/auth/solanaWalletFlow';
import { loginWithAdapter } from '../src/client/auth/walletFlow';
import type { FlowDeps } from '../src/client/auth/deps';
import { AUTH_ERROR_CODES, type AuthState } from '../src/types';
import type { WalletAdapter } from '../src/wallets';

test('the Solana wallet connects before the login session is requested', async () => {
  const order: string[] = [];
  const states: AuthState[] = [];
  const adapter = {
    type: 'probe',
    chain: 'SOLANA',
    isAvailable: async () => true,
    connect: async () => {
      order.push('connect');
      return { address: 'So1anaAddress' };
    },
    signIn: async () => {
      order.push('signIn');
      throw new Error('stop here');
    },
  } as unknown as WalletAdapter;
  const deps = {
    api: {
      POST: async (path: string) => {
        order.push(`POST ${path}`);
        if (path === '/auth/session') return { data: { success: true, content: { clientSessionId: 'cs_1' } } };
        return { data: { success: true, content: { input: { domain: 'x.test' } } } };
      },
    },
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    signal: new AbortController().signal,
    setAuthState: (state: AuthState) => states.push(state),
  } as unknown as FlowDeps;

  await loginWithSolanaAdapter(adapter, deps);

  assert.deepEqual(order, ['connect', 'POST /auth/session', 'POST /auth/wallet/solana/challenge', 'signIn']);
  assert.equal(states[0]!.step, 'connecting_wallet');
});

test('a wallet the user does not connect asks the server for nothing', async () => {
  const posts: string[] = [];
  const states: AuthState[] = [];
  const adapter = {
    type: 'probe',
    chain: 'SOLANA',
    isAvailable: async () => true,
    connect: async () => {
      throw new Error('User rejected the request');
    },
    signIn: async () => ({}),
  } as unknown as WalletAdapter;
  const deps = {
    api: { POST: async (path: string) => (posts.push(path), { data: { success: true, content: {} } }) },
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    signal: new AbortController().signal,
    setAuthState: (state: AuthState) => states.push(state),
  } as unknown as FlowDeps;

  await loginWithSolanaAdapter(adapter, deps);

  assert.deepEqual(posts, []);
  const last = states[states.length - 1]!;
  assert.equal(last.step === 'error' && last.errorCode, AUTH_ERROR_CODES.WALLET_CONNECT_FAILED);
});

test('Google sign-in on a runtime with no way to open its page fails at once, and says why in the log', async () => {
  const made = makeClient(() => json({ success: true, content: { clientSessionId: 'cs_1' } }));
  await made.client.ready();
  made.client.login({ provider: 'google' });
  await settle();

  const state = made.client.getAuthState();
  assert.equal(state.step, 'error');
  assert.equal(state.step === 'error' && state.errorCode, AUTH_ERROR_CODES.AUTH_FAILED);
  assert.deepEqual(made.paths(), [], 'no login session was created');
  assert.ok(made.log.said('pass `openAuthUrl`'));
  made.client.destroy();
});

test('with an opener but no redirect URI it fails the same way', async () => {
  let opened = 0;
  const made = makeClient(() => json({ success: true, content: { clientSessionId: 'cs_1' } }), {
    config: { openAuthUrl: async () => void opened++ },
  });
  await made.client.ready();
  made.client.login({ provider: 'github' });
  await settle();
  assert.equal(made.client.getAuthState().step, 'error');
  assert.equal(opened, 0);
  assert.ok(made.log.said('oauthRedirectUri'));
  made.client.destroy();
});

test('with both, the opener gets the URL of the login session', async () => {
  const urls: (string | null)[] = [];
  const made = makeClient(
    (call) =>
      call.path === '/auth/session'
        ? json({ success: true, content: { clientSessionId: 'cs_1' } })
        : json({ success: false, code: 'INVALID_CLIENT_SESSION_ID' }, 404),
    {
      config: {
        oauthRedirectUri: 'myapp://auth',
        openAuthUrl: async ({ getUrl }) => {
          urls.push(await getUrl());
        },
      },
    },
  );
  await made.client.ready();
  made.client.login({ provider: 'google' });
  await settle();
  assert.equal(urls.length, 1);
  assert.match(urls[0] ?? '', /\/auth\/google\?.*redirect_uri=myapp%3A%2F%2Fauth/);
  made.client.cancelLogin();
  made.client.destroy();
});

test('a Stellar wallet connects before the login session is requested, and one not connected asks for nothing', async () => {
  const order: string[] = [];
  const adapterThat = (connect: () => Promise<{ address: string }>) =>
    ({
      type: 'probe',
      chain: 'STELLAR',
      isAvailable: async () => true,
      connect: async () => {
        order.push('connect');
        return connect();
      },
      signTransaction: async () => {
        order.push('signTransaction');
        throw new Error('stop here');
      },
    }) as unknown as WalletAdapter;
  const states: AuthState[] = [];
  const deps = {
    api: {
      POST: async (path: string) => {
        order.push(`POST ${path}`);
        if (path === '/auth/session') return { data: { success: true, content: { clientSessionId: 'cs_1' } } };
        return { data: { success: false } };
      },
    },
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    signal: new AbortController().signal,
    setAuthState: (state: AuthState) => states.push(state),
  } as unknown as FlowDeps;

  await loginWithAdapter(
    adapterThat(async () => ({ address: 'GADDRESS' })),
    deps,
  );
  assert.deepEqual(order.slice(0, 3), ['connect', 'POST /auth/session', 'POST /auth/wallet/challenge']);

  order.length = 0;
  states.length = 0;
  await loginWithAdapter(
    adapterThat(async () => {
      throw new Error('The user closed the window');
    }),
    deps,
  );
  assert.deepEqual(order, ['connect'], 'no session is opened for a wallet that did not connect');
  const last = states[states.length - 1] as { step: string; errorCode?: string };
  assert.equal(last.step, 'error');
  assert.equal(last.errorCode, AUTH_ERROR_CODES.WALLET_CONNECT_FAILED);
});

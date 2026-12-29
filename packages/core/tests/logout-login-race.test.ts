// A `logout()` the app does not await, overtaken by a wallet login through the
// same adapter instance: the login keeps its adapter connected, its wallet-type
// row and the device key its session is bound to, whichever of the two the
// server answers first. A logout with no login behind it still disconnects the
// provider and rotates the key. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { API_KEY, type Call, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { walletTypeStorageKey } from '../src/client/session';
import { hashApiKey } from '../src/lib/api-key-hash';

const ADDR = 'So1anaProbeAddress1111111111111111111111111';

type Deferred = { promise: Promise<void>; resolve: () => void };
function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

/** One instance per type, like the registered adapters: `disconnect` drops the account `signIn` needs. */
function walletAdapter() {
  const state = { connected: false, disconnects: 0, disconnectGate: null as Deferred | null };
  const adapter = {
    type: 'probe-sol',
    chain: 'SOLANA',
    custody: 'external',
    meta: { name: 'Probe', icon: '' },
    isAvailable: async () => true,
    connect: async () => {
      state.connected = true;
      return { address: ADDR };
    },
    disconnect: async () => {
      state.disconnects++;
      if (state.disconnectGate) await state.disconnectGate.promise;
      state.connected = false;
    },
    getPublicKey: async () => (state.connected ? ADDR : null),
    signIn: async () => {
      if (!state.connected) throw new Error('wallet not connected');
      return { signedMessage: new Uint8Array([1]), signature: new Uint8Array([2]) };
    },
  };
  return { adapter, state };
}

const externalWallet = { type: 'external', address: ADDR, chain: 'SOLANA', provisioning: 'READY' };

type Internals = {
  _walletAdapter: unknown;
  _walletAdapterOwner: unknown;
  _session: { clientSessionId: string; dpopJkt?: string } | null;
  _keyManager: { getThumbprint(): Promise<string> };
};

type Gates = { logout?: Deferred; login?: Deferred; walletAuth?: Deferred; remove?: Deferred };

/** A client signed in with the external wallet, whose server and storage wait on the gates given. */
async function setup(gates: Gates = {}) {
  const { adapter, state } = walletAdapter();
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ clientSessionId: 'cs_old', wallet: externalWallet })));
  const walletTypeKey = walletTypeStorageKey(await hashApiKey(API_KEY));
  storage.data.set(walletTypeKey, 'probe-sol');
  const respond = async (call: Call): Promise<Response> => {
    if (call.path === '/auth/logout') {
      await gates.logout?.promise;
      return json({ success: true });
    }
    if (call.path === '/auth/session') return json({ success: true, content: { clientSessionId: 'cs_new' } });
    if (call.path === '/auth/wallet/solana/challenge') return json({ success: true, content: { input: { nonce: 'n' } } });
    if (call.path === '/auth/wallet/solana') {
      await gates.walletAuth?.promise;
      return json({ success: true, content: {} });
    }
    if (call.path.endsWith('/poll')) return json({ success: true, content: { status: 'READY' } });
    if (call.path === '/auth/login') {
      await gates.login?.promise;
      return json({
        success: true,
        code: 'SDK_LOGIN_SUCCESS',
        content: {
          ...sessionRow({
            clientSessionId: 'cs_new',
            token: { accessToken: 'at_new', refreshToken: 'rt_new', expiresAt: Math.floor(Date.now() / 1000) + 600 },
            wallet: externalWallet,
          }),
          data: { providers: { wallet: { address: ADDR } } },
        },
      });
    }
    return json({ success: true, content: {} });
  };
  const made = makeClient(respond, { storage, config: { walletAdapters: [adapter as never] } });
  await made.client.ready();
  await settle();
  const internals = made.client as unknown as Internals;
  assert.equal(internals._walletAdapter, adapter, 'the session restored its adapter');
  state.connected = true;
  if (gates.remove) {
    const remove = storage.remove.bind(storage);
    const gate = gates.remove;
    storage.remove = async (key: string) => {
      await gate.promise;
      await remove(key);
    };
  }
  return { ...made, adapter, state, internals, walletTypeKey };
}

/** The new login landed whole: its session, its adapter still connected, its row, and the key it is bound to. */
async function assertLoginLanded(made: Awaited<ReturnType<typeof setup>>) {
  assert.equal(made.client.getAuthState().step, 'authenticated');
  assert.equal(made.internals._session?.clientSessionId, 'cs_new');
  assert.equal(made.state.disconnects, 0, 'the adapter is not disconnected while a newer login runs');
  assert.equal(made.state.connected, true);
  assert.equal(made.client.getWalletType(), 'probe-sol', 'the wallet type is the adapter the login stored');
  assert.equal(
    made.internals._session?.dpopJkt,
    await made.internals._keyManager.getThumbprint(),
    'the key the session is bound to is still the device key',
  );
  assert.equal(made.storage.data.get(made.walletTypeKey), 'probe-sol', 'the wallet-type row is in storage');
  assert.ok(made.storage.data.has(await sessionKey()), 'and so is the session row');
}

test('the revoke answers while the new login waits on the server: the adapter stays connected under it', async () => {
  const logout = deferred();
  const walletAuth = deferred();
  const made = await setup({ logout, walletAuth });
  void made.client.logout();
  made.client.login({ provider: 'probe-sol' } as never);
  await settle();
  logout.resolve();
  await settle();
  walletAuth.resolve();
  await settle(60);
  await assertLoginLanded(made);
  made.client.destroy();
});

test('the revoke answers before the new login signs: the login still has its wallet', async () => {
  const made = await setup();
  void made.client.logout();
  made.client.login({ provider: 'probe-sol' } as never);
  await settle(60);
  await assertLoginLanded(made);
  made.client.destroy();
});

test('the new login lands after the logout cleared: the adapter it stored and the key it bound are kept', async () => {
  const login = deferred();
  const made = await setup({ login });
  void made.client.logout();
  made.client.login({ provider: 'probe-sol' } as never);
  await settle(60);
  assert.equal(made.internals._session, null, 'the old session is gone while the login waits');
  assert.equal(made.internals._walletAdapter, made.adapter, 'the clear left the adapter the login stored');
  login.resolve();
  await settle(60);
  await assertLoginLanded(made);
  made.client.destroy();
});

test('the new login lands while the logout still removes the old row: it stays authenticated, with its row', async () => {
  const login = deferred();
  const remove = deferred();
  const made = await setup({ login, remove });
  void made.client.logout();
  made.client.login({ provider: 'probe-sol' } as never);
  await settle(60);
  login.resolve();
  await settle(60);
  remove.resolve();
  await settle(60);
  await assertLoginLanded(made);
  made.client.destroy();
});

test('a logout with no login behind it disconnects the provider, drops the row and rotates the key', async () => {
  const made = await setup();
  const before = await made.internals._keyManager.getThumbprint();
  await made.client.logout();
  assert.equal(made.state.disconnects, 1);
  assert.equal(made.client.getAuthState().step, 'idle');
  assert.equal(made.client.getWalletType(), null);
  assert.equal(made.internals._walletAdapterOwner, null);
  assert.equal(made.storage.data.has(made.walletTypeKey), false);
  assert.equal(made.storage.data.has(await sessionKey()), false);
  assert.notEqual(await made.internals._keyManager.getThumbprint(), before);
  made.client.destroy();
});

test('a login that began and was cancelled before the revoke answered leaves the logout whole', async () => {
  const logout = deferred();
  const walletAuth = deferred();
  const made = await setup({ logout, walletAuth });
  const before = await made.internals._keyManager.getThumbprint();
  const done = made.client.logout();
  made.client.login({ provider: 'probe-sol' } as never);
  await settle();
  made.client.cancelLogin();
  walletAuth.resolve();
  logout.resolve();
  await done;
  await settle(60);
  assert.equal(made.state.disconnects, 1, 'no login runs: the provider is disconnected');
  assert.equal(made.client.getAuthState().step, 'idle');
  assert.equal(made.internals._walletAdapter, null);
  assert.notEqual(await made.internals._keyManager.getThumbprint(), before, 'and the key is rotated');
  made.client.destroy();
});

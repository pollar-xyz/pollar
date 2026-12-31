// The calls the server answers after the 10 s transport default: each one waits
// for its own budget, so a request the server is still working on is not cut and
// sent again. The server side is a stub that answers late; timers are mocked.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { type Call, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import type { PollarClient } from '../src/index';

type Outcome = { state: 'pending' | 'resolved' | 'rejected'; error?: Error & { code?: string } };

function track(p: Promise<unknown>): Outcome {
  const o: Outcome = { state: 'pending' };
  p.then(
    () => Object.assign(o, { state: 'resolved' }),
    (error) => Object.assign(o, { state: 'rejected', error }),
  );
  return o;
}

async function tick(ms: number) {
  mock.timers.tick(ms);
  await settle(30);
}

/** Real timers back first: the client clears the ones it armed before the mock. */
function teardown(client: PollarClient) {
  mock.timers.reset();
  client.destroy();
}

/** A signed-in client whose POSTs to `slowPath` are answered after `server.delayMs`, or never when it is null. */
async function setup(slowPath: RegExp, content: unknown) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const server: { delayMs: number | null; received: number } = { delayMs: null, received: 0 };
  const made = makeClient(
    (call: Call) => {
      if (!slowPath.test(call.path) || call.method !== 'POST') return json({ success: true, content: {} });
      server.received++;
      const delayMs = server.delayMs;
      if (delayMs === null) return new Promise<Response>(() => {});
      return new Promise<Response>((resolve) => setTimeout(() => resolve(json({ success: true, content })), delayMs));
    },
    { storage },
  );
  await made.client.ready();
  mock.timers.enable({ apis: ['setTimeout'] });
  return { ...made, server };
}

/**
 * The call is still waiting past the 10 s default and resolves when the server answers 1 s inside `budgetMs`;
 * a server that never answers is cut at `budgetMs`, not before.
 */
async function waitsFor(
  budgetMs: number,
  slowPath: RegExp,
  content: unknown,
  call: (client: PollarClient) => Promise<unknown>,
) {
  const made = await setup(slowPath, content);
  try {
    made.server.delayMs = budgetMs - 1_000;
    const answered = track(call(made.client));
    await settle(30);
    await tick(10_001);
    assert.equal(answered.state, 'pending', 'not cut at the 10 s default');
    await tick(budgetMs - 1_000 - 10_001);
    assert.equal(answered.state, 'resolved', `the answer at ${budgetMs - 1_000} ms was waited for`);
    assert.equal(made.server.received, 1, 'nothing was sent again');

    made.server.delayMs = null;
    made.server.received = 0;
    const silent = track(call(made.client));
    await settle(30);
    await tick(budgetMs - 1);
    assert.equal(silent.state, 'pending', 'still inside its budget');
    await tick(2);
    assert.equal(silent.state, 'rejected');
    assert.equal(silent.error?.code, 'SDK_NETWORK_TIMEOUT');
    assert.ok(silent.error?.message.includes(`${budgetMs}ms`), silent.error?.message);
  } finally {
    teardown(made.client);
  }
}

test('POST /cards waits 30 s for the provider to issue the card', async () => {
  await waitsFor(30_000, /^\/cards$/, { card: { id: 'card_1' } }, (c) => c.issueCard({ nickname: 'travel' }));
});

test('POST /cards/holder waits 60 s', async () => {
  await waitsFor(60_000, /^\/cards\/holder$/, { holder: { id: 'h1' } }, (c) => c.createCardHolder());
});

test('POST /cards/holder/kyc waits 30 s', async () => {
  await waitsFor(30_000, /^\/cards\/holder\/kyc$/, { holder: { id: 'h1' } }, (c) =>
    c.submitCardKyc({ termsAccepted: true, kyc: {} as never }),
  );
});

test('POST /cards/holder/kyc sent again with an attested IPv4 waits 30 s too', async () => {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const made = makeClient(
    (call: Call) => {
      if (call.path === '/client-ip/attest') return json({ success: true, content: { token: 'tok-1' } });
      if (call.path !== '/cards/holder/kyc') return json({ success: true, content: {} });
      if (!call.headers.get('x-pollar-ip-attestation')) {
        return json({ success: false, code: 'SDK_CARDS_IP_NOT_SUPPORTED', ipv4BaseUrl: 'https://ip4.api.example/v3' }, 422);
      }
      return new Promise<Response>((resolve) =>
        setTimeout(() => resolve(json({ success: true, content: { holder: { id: 'h1' } } })), 29_000),
      );
    },
    { storage },
  );
  await made.client.ready();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const answered = track(made.client.submitCardKyc({ termsAccepted: true, kyc: {} as never }));
    await settle(30);
    await tick(10_001);
    assert.equal(answered.state, 'pending', 'the second attempt is not cut at the 10 s default');
    await tick(19_000);
    assert.equal(answered.state, 'resolved');
    assert.equal(made.calls.filter((c) => c.path === '/cards/holder/kyc').length, 2);
  } finally {
    teardown(made.client);
  }
});

test('POST /cards/{id}/secrets waits 30 s', async () => {
  const made = await setup(/^\/cards\/card_1\/secrets$/, {});
  try {
    const { getCardSecrets } = await import('../src/api/endpoints/cards');
    const api = (made.client as unknown as { _api: never })._api;
    made.server.delayMs = 29_000;
    const answered = track(getCardSecrets(api, 'card_1', { sessionId: 's1' }));
    await settle(30);
    await tick(10_001);
    assert.equal(answered.state, 'pending');
    await tick(19_000);
    assert.equal(answered.state, 'resolved');
    made.server.delayMs = null;
    const silent = track(getCardSecrets(api, 'card_1', { sessionId: 's1' }));
    await settle(30);
    await tick(29_999);
    assert.equal(silent.state, 'pending');
    await tick(2);
    assert.equal(silent.error?.code, 'SDK_NETWORK_TIMEOUT');
  } finally {
    teardown(made.client);
  }
});

test('POST /ramps/orders/{id}/retry waits 30 s', async () => {
  await waitsFor(30_000, /^\/ramps\/orders\/o1\/retry$/, { id: 'o1', status: 'PROCESSING' }, (c) => c.retryRampOrder('o1'));
});

test('POST /ramps/wallets/{chain} waits 30 s', async () => {
  await waitsFor(
    30_000,
    /^\/ramps\/wallets\/SOLANA$/,
    { chain: 'SOLANA', address: 'So1', custody: 'COSIGNED', recoveryConfigured: false },
    (c) => c.setUpRampWallet('SOLANA'),
  );
});

test('POST /bridge/transfers waits for the submit budget', async () => {
  await waitsFor(30_000, /^\/bridge\/transfers$/, { transfer: { id: 'bt_1' } }, (c) =>
    c.bridge({ fromChain: 'STELLAR', toChain: 'SOLANA', amount: '5' }),
  );
});

test('POST /cosign/custody/migration waits 90 s, under the 100 s cut of the edge', async () => {
  await waitsFor(90_000, /^\/cosign\/custody\/migration$/, { awaitingAccount: false, wallets: [] }, (c) =>
    c.cosign.migrateWallet(undefined, { chain: 'SOLANA' }),
  );
});

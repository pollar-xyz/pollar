// What the user is asked is what gets signed, and every call that moves funds
// asks: the build shown beside a signature is that transaction's own, a card
// funding passes the confirmation before any funding exists, a swap waits for
// a trustline still to be approved, and a rate-limited vote leaves its request
// open. No network: the API and the wallet are stubbed.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PollarApiError, PollarClient } from '../src/index';
import { usdValueOf } from '../src/lib/confirmation';

type Pending = { unsignedXdr?: string; buildData?: { unsignedXdr?: string }; operation?: string; details?: unknown };
type Asked = Pending & { confirm: () => void; reject: () => void };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Probe = any;

function clientAsking(answer: 'confirm' | 'reject' | null): { client: Probe; asked: Pending[] } {
  const client = new PollarClient({ apiKey: 'pub_testnet_probe' } as never) as Probe;
  client.getAppConfig = async () => ({ application: { signConfirmation: { mode: 'PROMPT', windowSeconds: 0, maxUsd: '0' } } });
  client._stellarWallet = () => ({ address: 'GUSER', type: 'internal', custody: 'internal' });
  client._stellarAdapter = () => null;
  client._externalSignerMissing = () => null;
  const asked: Pending[] = [];
  if (answer) {
    client.onConfirmationRequest((pending: Asked[]) => {
      const next = pending[0];
      if (!next) return;
      asked.push(next);
      next[answer]();
    });
  }
  return { client, asked };
}

test('a build left on the state by another flow is not shown beside the transaction being signed', async () => {
  const { client, asked } = clientAsking('reject');
  client._beginTx();
  client._setTransactionState({ step: 'built', buildData: { unsignedXdr: 'XDR_A', summary: { operation: 'payment' } } });
  await client.signTx('XDR_B');
  assert.equal(asked[0]?.unsignedXdr, 'XDR_B');
  assert.equal(asked[0]?.buildData, undefined, "another transaction's build is left out");

  client._setTransactionState({ step: 'built', buildData: { unsignedXdr: 'XDR_A', summary: { operation: 'payment' } } });
  await client.signAndSubmitTx('XDR_B');
  assert.equal(asked[1]?.buildData, undefined);

  client._setTransactionState({ step: 'built', buildData: { unsignedXdr: 'XDR_A', summary: { operation: 'payment' } } });
  await client.signTx('XDR_A');
  assert.equal(asked[2]?.buildData?.unsignedXdr, 'XDR_A', 'its own build still is');
  client.destroy();
});

test('a card funding asks before any funding exists, and a no creates none', async () => {
  const declined = clientAsking('reject');
  let posts = 0;
  declined.client._api = {
    POST: async () => {
      posts++;
      return { data: { content: {} } };
    },
  };
  assert.deepEqual(await declined.client.fundCard({ amount: '10.50' }), { status: 'cancelled' });
  assert.equal(posts, 0);
  assert.equal(declined.asked[0]?.operation, 'fund_card');
  assert.deepEqual(declined.asked[0]?.details, { amount: '10.50', asset: 'USDC' });
  declined.client.destroy();

  // Nothing shows the prompt: the funding is refused, not sent unasked.
  const headless = clientAsking(null);
  headless.client._api = declined.client._api;
  await assert.rejects(headless.client.fundCard({ amount: '10' }), { code: 'SDK_CONFIRMATION_UNAVAILABLE' });
  assert.equal(posts, 0);
  headless.client.destroy();

  const confirmed = clientAsking('confirm');
  confirmed.client._api = {
    POST: async () => {
      posts++;
      return { data: { content: { funding: { id: 'f1' }, pendingSignature: null } } };
    },
  };
  assert.deepEqual(await confirmed.client.fundCard({ amount: '10' }), { status: 'ok', funding: { id: 'f1' } });
  assert.equal(posts, 1);
  assert.equal(confirmed.asked.length, 1, 'asked once');
  confirmed.client.destroy();
});

test('a card funding counts against a window as its amount in dollars', () => {
  const funding = (amount: unknown) =>
    usdValueOf({ kind: 'build_sign_submit', network: 'SOLANA', operation: 'fund_card', details: { amount } }, []);
  assert.equal(funding('25.5'), 25.5);
  assert.equal(funding('10,50'), null);
  assert.equal(funding(undefined), null);
});

test('a swap stops while the trustline it needs waits for approval', async () => {
  const { client } = clientAsking('confirm');
  const request = { id: 'tl-1' };
  let built = 0;
  client.getWallet = () => ({ custody: 'internal', address: 'GUSER' });
  client.getEnabledAssetsState = () => ({ step: 'loaded', data: { assets: [] } });
  client.setTrustline = async () => ({ status: 'cosign_pending', request });
  client.runTx = async () => {
    built++;
    return { status: 'success', hash: 'h' };
  };
  client.signAndSubmitTx = client.runTx;
  const outcome = await client.swap({ buyAsset: { type: 'credit_alphanum4', code: 'USDC', issuer: 'GISSUER' } });
  assert.deepEqual(outcome, { status: 'cosign_pending', request });
  assert.equal(built, 0, 'nothing is built before the trustline exists');
  client.destroy();
});

test('a rate limit on the vote leaves the request open; any other refusal closes it', async () => {
  const settle = async (error: PollarApiError) => {
    const { client } = clientAsking('confirm');
    let rejected = 0;
    client._assertDeviceEnrolled = async () => undefined;
    client.cosign.approve = async () => {
      throw error;
    };
    client.cosign.reject = async () => {
      rejected++;
    };
    const request = { id: 'r1', status: 'PENDING' };
    const outcome = await client._settleCosign(request, { intent: 'sign_and_send', phase: 'signing-submitting' });
    client.destroy();
    return { status: outcome.status, rejected };
  };
  assert.deepEqual(await settle(new PollarApiError('SDK_COSIGN_TURNKEY_REJECTED', { httpStatus: 429 })), {
    status: 'cosign_pending',
    rejected: 0,
  });
  assert.deepEqual(await settle(new PollarApiError('SDK_COSIGN_TURNKEY_REJECTED', { httpStatus: 502 })), {
    status: 'error',
    rejected: 1,
  });
});

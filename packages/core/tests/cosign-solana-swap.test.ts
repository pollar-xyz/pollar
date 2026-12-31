// A Solana swap from a co-signed wallet, through the whole client: the build
// answers 202 with a co-sign request, the device reads the transaction, votes
// once under the request's id, and reports the swap as sent. A request that is
// not the swap of the quote is refused before any vote. Run with `npm test` in
// packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Call, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { createOwnAta, GAS, routerIx, serializeSwap, swapLimitIx, USDC_MINT, USER, WSOL } from './helpers/solana-swap-tx';
import type { CosignRequest, SolanaSwapQuote } from '../src/types';

const IN_AMOUNT = '1000000000';

const quote = {
  chain: 'SOLANA',
  provider: 'jupiter',
  inputMint: WSOL,
  outputMint: USDC_MINT,
  inAmount: IN_AMOUNT,
  outAmount: '150000000',
  minOut: '149000000',
} as unknown as SolanaSwapQuote;

/** The co-sign request the build answers with: the swap the platform compiled, and what it says it does. */
function swapRequest(details: Record<string, unknown> = {}): CosignRequest {
  return {
    id: 'swap-1',
    status: 'PENDING',
    kind: 'TX',
    network: 'SOLANA',
    intent: 'sign_and_send',
    operation: 'swap',
    signWith: USER,
    subOrgId: 'org-1',
    unsignedPayload: serializeSwap({ payer: GAS, instructions: [swapLimitIx, createOwnAta(GAS), routerIx()] }),
    payloadHash: '',
    activityId: null,
    details: { feePayer: GAS, provider: 'jupiter', inputMint: WSOL, outputMint: USDC_MINT, inAmount: IN_AMOUNT, ...details },
  } as unknown as CosignRequest;
}

/** A signed-in client with a Solana wallet the device co-signs, over a server that opens `request` for a swap build. */
async function start(request: CosignRequest, config: Record<string, unknown> = {}) {
  const storage = memoryStorage();
  const stellar = { type: 'internal', address: 'GABC', provisioning: 'READY' };
  const solana = { type: 'internal', address: USER, chain: 'SOLANA' };
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ wallet: stellar, wallets: [stellar, solana] })));
  const server = { status: 'PENDING' };
  const current = () => ({
    ...request,
    status: server.status,
    ...(server.status === 'APPROVED'
      ? { activityId: 'activity-1', submit: { hash: 'solana-signature', status: 'SUCCESS' } }
      : {}),
  });
  const made = makeClient(
    (call: Call) => {
      if (call.path === '/applications/config') {
        return json({ success: true, content: { application: { signConfirmation: { mode: 'AUTO' } } } });
      }
      if (call.path === '/swap/build') {
        return json(
          { success: true, code: 'SDK_COSIGN_PENDING', content: { pendingSignature: { kind: 'cosign', request: current() } } },
          202,
        );
      }
      if (call.path === '/cosign/relay') {
        server.status = 'APPROVED';
        return json({ success: true, content: { request: current() } });
      }
      if (call.path === `/cosign/requests/${request.id}`) return json({ success: true, content: { request: current() } });
      return json({ success: true, content: {} });
    },
    { storage, config: { cosignManual: false, ...config } },
  );
  await made.client.ready();
  await settle();
  made.client.onConfirmationRequest((pending) => pending[0]?.confirm());
  const relays = () => made.calls.filter((c) => c.path === '/cosign/relay');
  return { ...made, server, relays };
}

test('a co-signed swap is voted once by the device, under the id of the request, and reported as sent', async () => {
  const made = await start(swapRequest());
  const outcome = await made.client.swapSolana(quote, { idempotencyKey: 'key-1' });

  assert.deepEqual(outcome, { status: 'success', hash: 'solana-signature' });
  const build = made.calls.find((c) => c.path === '/swap/build')?.body as Record<string, unknown>;
  assert.equal(build.idempotencyKey, 'key-1');
  assert.equal(build.amount, IN_AMOUNT);

  assert.equal(made.relays().length, 1, 'one vote');
  const vote = made.relays()[0]!.body as { path: string; body: string; stamp: string; requestId: string };
  assert.equal(vote.requestId, 'swap-1');
  assert.equal(vote.path, '/public/v1/submit/sign_transaction');
  assert.ok(vote.stamp, 'stamped by the device key');
  const proposed = JSON.parse(vote.body) as { organizationId: string; parameters: Record<string, unknown> };
  assert.equal(proposed.organizationId, 'org-1');
  assert.equal(proposed.parameters.signWith, USER);
  assert.equal(
    proposed.parameters.unsignedTransaction,
    swapRequest().unsignedPayload,
    'the transaction it read is the one it signs',
  );
  assert.equal(made.client.getTransactionState().step, 'success');
  made.client.destroy();
});

for (const [what, details] of [
  ['another input token', { inputMint: USDC_MINT }],
  ['another output token', { outputMint: WSOL }],
  ['another amount', { inAmount: '2000000000' }],
] as const) {
  test(`a request for ${what} than the quote is refused, and nothing is relayed`, async () => {
    const made = await start(swapRequest(details));
    const outcome = (await made.client.swapSolana(quote)) as { status: string; code?: string };
    assert.equal(outcome.status, 'error');
    assert.equal(outcome.code, 'SDK_COSIGN_VERIFICATION_FAILED');
    assert.equal(made.relays().length, 0, 'the device voted on nothing');
    assert.equal(made.client.getTransactionState().step, 'error');
    made.client.destroy();
  });
}

test('a request that is not a swap at all is refused the same way', async () => {
  const made = await start({ ...swapRequest(), operation: 'transfer' } as CosignRequest);
  const outcome = (await made.client.swapSolana(quote)) as { status: string; code?: string };
  assert.equal(outcome.code, 'SDK_COSIGN_VERIFICATION_FAILED');
  assert.equal(made.relays().length, 0);
  made.client.destroy();
});

test('an app that votes itself gets the request back, unvoted', async () => {
  const made = await start(swapRequest(), { cosignManual: true });
  const outcome = (await made.client.swapSolana(quote)) as { status: string; request?: CosignRequest };
  assert.equal(outcome.status, 'cosign_pending');
  assert.equal(outcome.request?.id, 'swap-1');
  assert.equal(made.relays().length, 0);
  assert.equal(made.client.getTransactionState().step, 'awaiting_cosign');
  assert.ok(
    made.client.getCosignState().pending.some((r) => r.id === 'swap-1'),
    'and it is in the pending list',
  );
  made.client.destroy();
});

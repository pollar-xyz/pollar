// A co-sign request is held to the kind of call that opened it, one the call stops voting while it is still open
// goes back to the prompt, a rejection and a pending read never act on a stale copy, and a ramp leg whose signature
// got no answer is read again before anyone signs twice. No network: the API and the votes are stubbed.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CosignManager } from '../src/cosign/manager';
import { PollarClient } from '../src/index';
import type { CosignRequest } from '../src/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Probe = any;

const logger = { warn: () => undefined, info: () => undefined, error: () => undefined, debug: () => undefined } as never;

function client(): Probe {
  const c = new PollarClient({ apiKey: 'pub_testnet_probe' } as never) as Probe;
  c.getAppConfig = async () => ({ application: { signConfirmation: { mode: 'AUTO', windowSeconds: 0, maxUsd: '0' } } });
  c._assertDeviceEnrolled = async () => undefined;
  return c;
}

const pendingAnswer = (request: Record<string, unknown>) => ({
  data: { code: 'SDK_COSIGN_PENDING', content: { pendingSignature: { kind: 'cosign', request } } },
});

test('a transfer is not settled by a request labelled as another kind of call', async () => {
  const run = async (operation: string) => {
    const c = client();
    const voted: string[] = [];
    const rejected: string[] = [];
    c.getWallets = () => [{ chain: 'SOLANA', custody: 'internal', address: 'So1' }];
    c._api = {
      POST: async () =>
        pendingAnswer({ id: 'r1', status: 'PENDING', operation, details: { destination: 'Dest', amount: '10', mint: null } }),
    };
    c.cosign.approve = async (request: CosignRequest) => {
      voted.push(request.id);
      return { ...request, status: 'APPROVED', submit: { status: 'SUCCESS', hash: 'h' } };
    };
    c.cosign.settle = async (request: CosignRequest) => request;
    c.cosign.reject = async (request: CosignRequest) => {
      rejected.push(request.id);
    };
    const outcome = await c.sendPayment({ chain: 'SOLANA', destination: 'Dest', amount: '10' });
    c.destroy();
    return { status: outcome.status, code: outcome.code, voted, rejected };
  };
  assert.deepEqual(await run('transfer'), { status: 'success', code: undefined, voted: ['r1'], rejected: [] });
  // A swap may call a router the device cannot read into: the label is not the server's to pick.
  for (const operation of ['swap', 'program_call', 'earn_deposit']) {
    assert.deepEqual(await run(operation), {
      status: 'error',
      code: 'SDK_COSIGN_VERIFICATION_FAILED',
      voted: [],
      rejected: ['r1'],
    });
  }
});

test('a swap is not settled by a request labelled as a transfer of the same tokens', async () => {
  const c = client();
  const rejected: string[] = [];
  c.getWallets = () => [{ chain: 'SOLANA', custody: 'internal', address: 'So1' }];
  c._api = {
    POST: async () =>
      pendingAnswer({
        id: 'r1',
        status: 'PENDING',
        operation: 'transfer',
        details: { inputMint: 'A', outputMint: 'B', inAmount: '5' },
      }),
  };
  c.cosign.approve = async () => assert.fail('nothing is voted');
  c.cosign.reject = async (request: CosignRequest) => {
    rejected.push(request.id);
  };
  const outcome = await c.swapSolana({
    provider: 'p',
    inputMint: 'A',
    outputMint: 'B',
    inAmount: '5',
    outAmount: '9',
    minOut: '8',
  });
  assert.equal(outcome.code, 'SDK_COSIGN_VERIFICATION_FAILED');
  assert.deepEqual(rejected, ['r1']);
  c.destroy();
});

test('a request the call stops voting while it is still open is offered to the user again', async () => {
  const request = { id: 'r1', status: 'PENDING', activityId: null } as unknown as CosignRequest;
  const left = async (fail: () => never, read: () => Promise<CosignRequest>) => {
    const c = client();
    let pendingReads = 0;
    c.cosign.approve = async () => fail();
    c.cosign.get = read;
    c.cosign.pending = async () => {
      pendingReads++;
      return [request];
    };
    c.cosign.reject = async () => assert.fail('the request stays open');
    // What `_cosignPendingOf` does with the 202: the request is kept out of the store while the call votes it.
    c._autoHandling.add(request.id);
    c._noteCosignRequest(request);
    assert.deepEqual(c.getCosignState().pending, []);
    const outcome = await c._settleCosign(request, { intent: 'sign_and_send', phase: 'signing-submitting' });
    const shown = c.getCosignState().pending.map((r: CosignRequest) => r.id);
    c.destroy();
    return { status: outcome.status, shown, pendingReads };
  };
  const offline = () => {
    throw new TypeError('Network request failed');
  };
  // The vote got no answer and neither did the read that asks what happened.
  assert.deepEqual(await left(offline, async () => offline()), { status: 'cosign_pending', shown: ['r1'], pendingReads: 1 });
  // The vote got no answer and the request is still pending when read.
  const c = client();
  c.cosign.approve = async () => offline();
  c.cosign.get = async () => request;
  c.cosign.settle = async (r: CosignRequest) => r;
  c.cosign.pending = async () => [request];
  c._autoHandling.add(request.id);
  const outcome = await c._settleCosign(request, { intent: 'sign_and_send', phase: 'signing-submitting' });
  assert.equal(outcome.status, 'cosign_pending');
  assert.deepEqual(
    c.getCosignState().pending.map((r: CosignRequest) => r.id),
    ['r1'],
  );
  c.destroy();
});

function manager(api: Record<string, unknown>) {
  const m = new CosignManager({
    api: api as never,
    keyManager: {} as never,
    logger,
    networkPassphrase: () => 'Test SDF Network ; September 2015',
    onRequest: () => undefined,
  });
  (m as unknown as { stamp: (body: string) => Promise<string> }).stamp = async () => 'stamp';
  return m;
}

test('a rejection reads the request from the signing provider before it cancels', async () => {
  const reads: Array<string | undefined> = [];
  const posts: string[] = [];
  const m = manager({
    GET: async (_path: string, init: { params: { query: { sync?: string } } }) => {
      reads.push(init.params.query.sync);
      return { data: { content: { request: { id: 'r1', status: 'PENDING' } } } };
    },
    POST: async (path: string) => {
      posts.push(path);
      return { data: { content: { request: { id: 'r1', status: 'REJECTED' } } } };
    },
  });
  await m.reject('r1');
  assert.deepEqual(reads, ['1']);
  assert.deepEqual(posts, ['/cosign/requests/{id}/cancel']);
});

test('a read of the pending requests that left before a vote is not handed to the next caller', async () => {
  let listReads = 0;
  let release: (value: unknown) => void = () => undefined;
  const m = manager({
    GET: async () => {
      listReads++;
      if (listReads === 1) {
        // The first read is still in flight when the vote lands.
        await new Promise((resolve) => (release = resolve));
        return { data: { content: { requests: [{ id: 'r1', status: 'PENDING' }] } } };
      }
      return { data: { content: { requests: [] } } };
    },
    POST: async () => ({ data: { content: { status: 200, body: {}, request: { id: 'r1', status: 'APPROVED' } } } }),
  });
  const before = m.pending();
  const relay = (m as unknown as { relay: (path: string, body: object, o: { requestId: string }) => Promise<unknown> }).relay;
  await relay.call(m, '/public/v1/submit/sign_raw_payload', {}, { requestId: 'r1' });
  const after = m.pending();
  release(undefined);
  assert.deepEqual(
    (await before).map((r) => r.id),
    ['r1'],
  );
  assert.deepEqual(await after, [], 'the caller after the vote gets a read that started after it');
  assert.equal(listReads, 2);
  // With no vote in between, two callers still share one read.
  const [a, b] = await Promise.all([m.pending(), m.pending()]);
  assert.equal(a, b);
  assert.equal(listReads, 3);
});

const action = {
  kind: 'SIGNATURE',
  actionId: 'a1',
  legIndex: 0,
  chain: 'STELLAR',
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  payload: { encoding: 'xdr', value: 'XDR' },
};

function rampClient(orders: Array<Record<string, unknown>>, submit: () => unknown) {
  const c = client();
  const headers: Array<Record<string, string> | undefined> = [];
  let reads = 0;
  c._api = {
    GET: async () => ({ data: { content: orders[Math.min(reads++, orders.length - 1)] } }),
    POST: async (_path: string, init: { headers?: Record<string, string> }) => {
      headers.push(init.headers);
      return submit();
    },
  };
  c.registerRampSigningHandler('STELLAR', 'xdr', async () => 'SIGNED');
  return { c, headers, reads: () => reads };
}

test("a ramp leg's signature waits as long as a submit, and an unanswered one is read again before it fails", async () => {
  const waiting = { id: 'o1', status: 'ACTION_REQUIRED', pendingAction: action };
  const moved = { id: 'o1', status: 'PROCESSING', pendingAction: null };
  const offline = () => {
    throw new TypeError('Network request failed');
  };

  const answered = rampClient([waiting], () => ({ data: { content: moved } }));
  assert.equal((await answered.c.signRampLeg('o1', 'a1')).status, 'PROCESSING');
  assert.equal(answered.headers[0]?.['x-pollar-timeout-ms'], '30000');
  answered.c.destroy();

  // No answer, and the order moved past the action: the server took the signature.
  const taken = rampClient([waiting, moved], offline);
  assert.equal((await taken.c.signRampLeg('o1', 'a1')).status, 'PROCESSING');
  assert.equal(taken.reads(), 2);
  taken.c.destroy();

  // No answer, and the order still waits on the same action: nothing was taken, the failure is the caller's.
  const lost = rampClient([waiting, waiting], offline);
  await assert.rejects(lost.c.signRampLeg('o1', 'a1'), /Network request failed/);
  lost.c.destroy();

  // A refusal the server did answer with is not read around.
  const refused = rampClient([waiting, moved], () => ({ error: { code: 'SDK_RAMPS_ACTION_EXPIRED' } }));
  await assert.rejects(refused.c.signRampLeg('o1', 'a1'), { code: 'SDK_RAMPS_ACTION_EXPIRED' });
  assert.equal(refused.reads(), 1);
  refused.c.destroy();
});

function bridgeClient(transfers: Array<Record<string, unknown>>, submit: () => unknown) {
  const c = client();
  const headers: Array<Record<string, string> | undefined> = [];
  let reads = 0;
  c._api = {
    GET: async () => ({ data: { content: { transfer: transfers[Math.min(reads++, transfers.length - 1)] } } }),
    POST: async (_path: string, init: { headers?: Record<string, string> }) => {
      headers.push(init.headers);
      return submit();
    },
  };
  c.registerRampSigningHandler('STELLAR', 'xdr', async () => 'SIGNED');
  return { c, headers, reads: () => reads };
}

test("a bridge step's signature waits as long as a submit, and an unanswered one is read again before it fails", async () => {
  const waiting = { id: 't1', status: 'AWAITING_ACTION', pendingAction: action };
  const moved = { id: 't1', status: 'PENDING', pendingAction: null };
  const offline = () => {
    throw new TypeError('Network request failed');
  };

  const answered = bridgeClient([waiting], () => ({ data: { content: { transfer: moved } } }));
  assert.equal((await answered.c.signBridgeStep('t1', 'a1')).status, 'PENDING');
  assert.equal(answered.headers[0]?.['x-pollar-timeout-ms'], '30000');
  answered.c.destroy();

  // No answer, and the transfer moved past the action: the server took the signature.
  const taken = bridgeClient([waiting, moved], offline);
  assert.equal((await taken.c.signBridgeStep('t1', 'a1')).status, 'PENDING');
  assert.equal(taken.reads(), 2);
  taken.c.destroy();

  // No answer, and the transfer still waits on the same action: the failure is the caller's.
  const lost = bridgeClient([waiting, waiting], offline);
  await assert.rejects(lost.c.signBridgeStep('t1', 'a1'), /Network request failed/);
  lost.c.destroy();

  // A refusal the server did answer with is not read around.
  const refused = bridgeClient([waiting, moved], () => ({ error: { code: 'SDK_BRIDGE_ACTION_EXPIRED' } }));
  await assert.rejects(refused.c.signBridgeStep('t1', 'a1'), { code: 'SDK_BRIDGE_ACTION_EXPIRED' });
  assert.equal(refused.reads(), 1);
  refused.c.destroy();
});

// Under the app's `'auto'` confirmation a co-signed wallet's own setup (its account
// creation, the trustlines the app enables and pays for) is approved without a
// prompt. Anything else Pollar opens, and any other policy, still waits for the
// user. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, type xdr } from '@stellar/stellar-sdk';
import { json, makeClient, memoryStorage, sessionKey, sessionRow, type Call } from './helpers/client-runtime';
import type { CosignRequest, PollarClientConfig } from '../src/types';

const wallet = Keypair.random().publicKey();
const sponsor = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();

function request(id: string, operations: xdr.Operation[], extra: Record<string, unknown> = {}): CosignRequest {
  const builder = new TransactionBuilder(new Account(sponsor, '1'), { fee: '100', networkPassphrase: Networks.TESTNET });
  for (const operation of operations) builder.addOperation(operation);
  const tx = builder.setTimeout(300).build();
  return {
    id,
    status: 'PENDING',
    kind: 'TX',
    network: 'STELLAR',
    intent: 'sign_and_send',
    operation: 'change_trust',
    signWith: wallet,
    account: wallet,
    subOrgId: 'sub-1',
    unsignedPayload: tx.toXDR(),
    payloadHash: tx.hash().toString('hex'),
    appPaysFee: true,
    refreshable: true,
    activityId: null,
    summary: '',
    details: {},
    ...extra,
  } as unknown as CosignRequest;
}
const sponsored = (operation: xdr.Operation) => [
  Operation.beginSponsoringFutureReserves({ sponsoredId: wallet }),
  operation,
  Operation.endSponsoringFutureReserves({ source: wallet }),
];
const trustline = (code: string, extra?: Record<string, unknown>) =>
  request(`trust-${code}`, sponsored(Operation.changeTrust({ asset: new Asset(code, issuer), source: wallet })), extra);
const creation = (extra?: Record<string, unknown>) =>
  request('create', sponsored(Operation.createAccount({ destination: wallet, startingBalance: '0' })), {
    intent: 'account_create',
    operation: 'create_account',
    ...extra,
  });
const payment = (extra?: Record<string, unknown>) =>
  request('pay', [Operation.payment({ destination: issuer, asset: Asset.native(), amount: '5', source: wallet })], extra);

/** Closed whatever the test did: an open client keeps the process alive. */
const open: Array<{ destroy(): void }> = [];
afterEach(() => open.splice(0).forEach((c) => c.destroy()));

/**
 * A signed-in user of a co-signed wallet whose server opens `queue` one at a time, the next once the one before
 * is approved, as sdk-api does for the assets of an app.
 */
async function signedIn(
  queue: CosignRequest[],
  options: {
    mode?: 'AUTO' | 'PROMPT' | 'WINDOW' | null;
    config?: Partial<PollarClientConfig>;
    quorum?: { ok: boolean; reason?: string };
    rebuild?: (r: CosignRequest) => CosignRequest;
    vote?: (r: CosignRequest) => Response | null;
    onCall?: (call: Call) => void | Promise<void>;
  } = {},
) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ wallet: { type: 'internal', address: wallet } })));
  const votes: string[] = [];
  const mode = options.mode === undefined ? 'AUTO' : options.mode;
  const made = makeClient(
    async (call) => {
      await options.onCall?.(call);
      if (call.path === '/applications/config') {
        return mode
          ? json({
              success: true,
              content: { application: { signConfirmation: { mode, windowSeconds: 300, maxUsd: '50' } }, styles: {} },
            })
          : json({ success: false, code: 'INTERNAL_SERVER_ERROR' }, 500);
      }
      if (call.path === '/cosign/requests') return json({ success: true, content: { requests: queue.slice(0, 1) } });
      if (call.path.endsWith('/refresh')) {
        return json({ success: true, content: { request: (options.rebuild ?? ((r) => r))(queue[0]!) } });
      }
      if (call.path === '/cosign/relay') {
        const current = queue[0]!;
        const body = call.body as { requestId: string; stampHeader?: string };
        votes.push(`${body.requestId}${body.stampHeader ? ` ${body.stampHeader}` : ''}`);
        const refused = options.vote?.(current);
        if (refused) return refused;
        queue.shift();
        const approved = { ...current, status: 'APPROVED', submit: { hash: 'h', status: 'SUCCESS' } };
        return json({ success: true, content: { status: 200, body: {}, request: approved } });
      }
      return json({ success: true, content: {} });
    },
    { storage, config: { cosignManual: false, ...options.config } },
  );
  open.push(made.client);
  /** Every id that was ever offered to the user, in any emission. */
  const shown = new Set<string>();
  made.client.onCosignStateChange((state) => state.pending.forEach((r) => shown.add(r.id)));
  let inspections = 0;
  made.client.cosign.inspectQuorum = (async () => {
    inspections++;
    return options.quorum ?? { ok: true };
  }) as never;
  await made.client.ready();
  await made.client.cosign.pending();
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 2));
  return { ...made, votes, shown: [...shown], inspections: () => inspections };
}

test('Never ask: the account and each trustline are approved one after the other, and no prompt ever opens', async () => {
  const made = await signedIn([creation(), trustline('ARS'), trustline('PEN'), trustline('USDC')]);
  assert.deepEqual(made.votes, ['create', 'trust-ARS', 'trust-PEN', 'trust-USDC']);
  assert.deepEqual(made.shown, []);
  assert.equal(made.client.getCosignState().pending.length, 0);
  assert.equal(made.inspections(), 4, 'the quorum is read before every vote, as the prompt does');
});

test('the vote is the device key, never a passkey prompt', async () => {
  let prompts = 0;
  const ceremony = {
    create: async () => assert.fail('not expected'),
    get: async () => (prompts++, assert.fail('not expected')),
  };
  const made = await signedIn([creation()], { config: { recoveryPasskey: ceremony as never } });
  assert.deepEqual(made.votes, ['create']);
  assert.equal(prompts, 0);
});

for (const [name, options] of [
  ['Always ask', { mode: 'PROMPT' }],
  ['Ask, then remember', { mode: 'WINDOW' }],
  ['a setting that cannot be read', { mode: null }],
  ["the code's own 'prompt', stricter than the dashboard", { config: { confirmation: 'prompt' } }],
  ["the code's 'auto' under a dashboard that asks", { mode: 'PROMPT', config: { confirmation: 'auto' } }],
] as const) {
  test(`${name}: the setup waits for the user`, async () => {
    const made = await signedIn([creation()], options as never);
    assert.deepEqual(made.votes, []);
    assert.deepEqual(made.shown, ['create']);
    assert.equal(made.client.getCosignState().pending[0]?.id, 'create');
  });
}

test('cosignManual keeps every request with the app', async () => {
  const made = await signedIn([creation()], { config: { cosignManual: true } });
  assert.deepEqual([made.votes, made.shown], [[], ['create']]);
});

for (const [name, open] of [
  ['a payment labelled as a trustline', () => payment()],
  ['a payment labelled as the account creation', () => payment({ intent: 'account_create', operation: 'create_account' })],
  [
    'a trustline with a payment behind it',
    () =>
      request('mixed', [
        Operation.changeTrust({ asset: new Asset('USDC', issuer), source: wallet }),
        Operation.payment({ destination: issuer, asset: Asset.native(), amount: '5', source: wallet }),
      ]),
  ],
  [
    'a trustline being removed',
    () => request('remove', [Operation.changeTrust({ asset: new Asset('USDC', issuer), limit: '0', source: wallet })]),
  ],
  [
    'a trustline on another account',
    () => request('other', [Operation.changeTrust({ asset: new Asset('USDC', issuer), source: issuer })]),
  ],
  ['a trustline the user pays for', () => trustline('USDC', { appPaysFee: false })],
  ['a step of a ramp', () => trustline('USDC', { stepKey: 'ramp:t1:0:payment.1' })],
  [
    'an account on a new chain',
    () => ({ ...creation(), id: 'solana', kind: 'ACCOUNT', network: 'SOLANA', intent: 'add_accounts' }) as CosignRequest,
  ],
] as const) {
  test(`Never ask still shows ${name}`, async () => {
    const pending = open();
    const made = await signedIn([pending]);
    assert.deepEqual(made.votes, []);
    assert.deepEqual(made.shown, [pending.id]);
  });
}

test('a request the server swaps for a payment while rebuilding it is never voted, and the user sees it', async () => {
  const made = await signedIn([trustline('USDC')], { rebuild: (r) => payment({ id: r.id }) });
  assert.deepEqual(made.votes, []);
  assert.deepEqual(made.shown, ['trust-USDC']);
});

test('the payload that was recognized is the one voted: it is rebuilt once', async () => {
  const made = await signedIn([trustline('USDC')]);
  assert.equal(made.paths().filter((p) => p.endsWith('/refresh')).length, 1);
});

test('a hash that is not the one of the transaction is not voted', async () => {
  const made = await signedIn([trustline('USDC', { payloadHash: 'ff'.repeat(32) })]);
  assert.deepEqual(made.votes, []);
  assert.deepEqual(made.shown, ['trust-USDC']);
});

test('a device or a quorum that is not what the wallet promises leaves it to the prompt, which says why', async () => {
  const made = await signedIn([creation()], { quorum: { ok: false, reason: 'threshold 1' } });
  assert.deepEqual(made.votes, []);
  assert.deepEqual(made.shown, ['create']);
});

test('a vote that fails is tried once, never rejected, and left for the user', async () => {
  const made = await signedIn([creation(), trustline('USDC')], {
    vote: () => json({ success: false, code: 'SDK_CREDITS_INSUFFICIENT' }, 402),
  });
  assert.deepEqual(made.votes, ['create']);
  assert.deepEqual(made.shown, ['create']);
  assert.ok(!made.paths().some((p) => p.endsWith('/cancel')));
  await made.client.cosign.pending();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(made.votes, ['create'], 'another read does not vote again');
});

test('a user who signs out while the setting is read votes for nothing', async () => {
  let made: Awaited<ReturnType<typeof signedIn>>['client'] | undefined;
  const result = await signedIn([creation()], {
    onCall: async (call) => {
      if (call.path !== '/applications/config') return;
      made = open.at(-1) as never;
      (made as unknown as { _session: null })._session = null;
    },
  });
  assert.deepEqual(result.votes, []);
});

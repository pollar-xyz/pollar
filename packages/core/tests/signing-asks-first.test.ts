// What asks the user and what a failed signature answers: a message signature and a recovery phrase export pass the
// confirmation, a call that cannot be signed never asks, a card funding is `cancelled` only for a decline, a payment
// off Stellar carries the caller's idempotency key, and a window values the payment an external wallet is about to
// sign. No network: the API and the wallet are stubbed.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Account,
  Address,
  Asset,
  Keypair,
  Memo,
  nativeToScVal,
  Networks,
  Operation,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';
import { PollarApiError, PollarClient } from '../src/index';
import { usdValueOf } from '../src/lib/confirmation';

type Pending = {
  kind?: string;
  operation?: string;
  message?: string;
  details?: Record<string, unknown>;
};
type Asked = Pending & { confirm: () => void; reject: () => void };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Probe = any;

function clientAsking(
  answer: 'confirm' | 'reject' | null,
  mode: 'PROMPT' | 'AUTO' = 'PROMPT',
): { client: Probe; asked: Pending[] } {
  const client = new PollarClient({ apiKey: 'pub_testnet_probe' } as never) as Probe;
  client.getAppConfig = async () => ({ application: { signConfirmation: { mode, windowSeconds: 0, maxUsd: '0' } } });
  client._stellarWallet = () => ({ address: 'GUSER', type: 'internal', custody: 'internal' });
  client._stellarAdapter = () => null;
  client._externalSignerMissing = () => null;
  client._usdPrices = async () => [];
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

const refusingApi = () => {
  const calls: string[] = [];
  return {
    calls,
    api: {
      POST: async (path: string) => {
        calls.push(path);
        return { error: { code: 'NOT_EXPECTED' } };
      },
    },
  };
};

test('a SEP-53 message is shown before it is signed, and a no signs nothing', async () => {
  const declined = clientAsking('reject');
  const { calls, api } = refusingApi();
  declined.client._api = api;
  const outcome = await declined.client.stellar.sep53.signMessage('I own this account');
  assert.deepEqual(outcome, {
    status: 'error',
    code: 'SDK_CONFIRMATION_DECLINED',
    details: 'the user declined the transaction',
  });
  assert.equal(declined.asked[0]?.kind, 'sign_message');
  assert.equal(declined.asked[0]?.message, 'I own this account');
  assert.deepEqual(calls, []);
  declined.client.destroy();

  const confirmed = clientAsking('confirm');
  confirmed.client._api = {
    POST: async (path: string, init: { body: unknown }) => {
      assert.equal(path, '/stellar/sep53/sign');
      assert.deepEqual(init.body, { address: 'GUSER', message: 'hello' });
      return { data: { success: true, content: { signature: 'c2ln', signerAddress: 'GUSER' } } };
    },
  };
  assert.deepEqual(await confirmed.client.stellar.sep53.signMessage('hello'), {
    status: 'signed',
    signature: 'c2ln',
    signerAddress: 'GUSER',
    scheme: 'sep53',
  });
  assert.equal(confirmed.asked.length, 1);
  confirmed.client.destroy();

  // An external wallet that cannot sign a message is told so without a prompt.
  const unable = clientAsking('confirm');
  unable.client._stellarAdapter = () => ({ type: 'plain' });
  const refused = await unable.client.stellar.sep53.signMessage('hello');
  assert.equal(refused.status, 'error');
  assert.equal(unable.asked.length, 0);
  unable.client.destroy();
});

test("showing the recovery phrase asks under every policy, 'auto' included", async () => {
  const auto = clientAsking('confirm', 'AUTO');
  await auto.client._confirmWalletExport();
  assert.equal(auto.asked[0]?.kind, 'export_wallet');
  auto.client.destroy();

  const declined = clientAsking('reject', 'AUTO');
  await assert.rejects(declined.client._confirmWalletExport(), { code: 'SDK_CONFIRMATION_DECLINED' });
  declined.client.destroy();

  // Nothing shows the prompt: the phrase is not revealed unasked.
  const headless = clientAsking(null, 'AUTO');
  await assert.rejects(headless.client._confirmWalletExport(), { code: 'SDK_CONFIRMATION_UNAVAILABLE' });
  headless.client.destroy();
});

test('an auth entry that cannot be signed is refused before the user is asked', async () => {
  const noWallet = clientAsking('confirm');
  noWallet.client._stellarWallet = () => null;
  const outcome = await noWallet.client.signAuthEntry('AAAA', { validUntilLedger: 10 });
  assert.equal(outcome.code, 'SDK_WALLET_REQUIRED');
  assert.equal(noWallet.asked.length, 0);
  noWallet.client.destroy();

  const unable = clientAsking('confirm');
  unable.client._stellarAdapter = () => ({ type: 'plain' });
  await assert.rejects(unable.client.signAuthEntry('AAAA', { validUntilLedger: 10 }), /cannot sign a Soroban auth entry/);
  assert.equal(unable.asked.length, 0);
  unable.client.destroy();
});

test('a Solana swap from a wallet that is not connected is refused before the user is asked', async () => {
  const { client, asked } = clientAsking('confirm');
  client.getWallets = () => [{ chain: 'SOLANA', custody: 'external', address: 'So1' }];
  client._externalSignerMissing = () => ({ status: 'error', details: 'Wallet not connected. Reconnect your wallet to sign.' });
  const outcome = await client.swapSolana({
    provider: 'p',
    inputMint: 'A',
    outputMint: 'B',
    inAmount: '1',
    outAmount: '1',
    minOut: '1',
  });
  assert.equal(outcome.status, 'error');
  assert.equal(asked.length, 0);
  client.destroy();
});

const user = Keypair.random();
const PAY_TO = Keypair.random().publicKey();
const USDC = new Asset('USDC', 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN');

function transferEntry(contractId: string, amount: bigint): string {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(user.publicKey()).toScAddress(),
        nonce: new xdr.Int64(9),
        signatureExpirationLedger: 1100,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(contractId).toScAddress(),
          functionName: 'transfer',
          args: [
            nativeToScVal(user.publicKey(), { type: 'address' }),
            nativeToScVal(PAY_TO, { type: 'address' }),
            nativeToScVal(amount, { type: 'i128' }),
          ],
        }),
      ),
      subInvocations: [],
    }),
  }).toXDR('base64');
}

test('an auth entry shows a decimal amount only for a known Stellar asset contract', async () => {
  const { client } = clientAsking(null);
  client._networkPassphrase = () => Networks.PUBLIC;
  client._usdPrices = async () => [{ chain: 'STELLAR', asset: `USDC:${USDC.getIssuer()}`, usd: '1' }];

  const known = await client._authEntryConfirmation(transferEntry(USDC.contractId(Networks.PUBLIC), 500000n));
  assert.equal(known.details.amount, '0.05');
  assert.equal(known.details.asset, 'USDC');
  assert.equal(known.details.amountBaseUnits, undefined);

  // Another token contract: its decimals are not known, so no decimal amount is made up for it.
  const other = new Asset('USDC', Keypair.random().publicKey()).contractId(Networks.PUBLIC);
  const unknown = await client._authEntryConfirmation(transferEntry(other, 500000n));
  assert.equal(unknown.details.amount, undefined);
  assert.equal(unknown.details.amountBaseUnits, '500000');
  assert.equal(unknown.details.asset, other);
  assert.equal(unknown.details.destination, PAY_TO);
  assert.equal(usdValueOf(unknown, [{ chain: 'STELLAR', asset: `USDC:${USDC.getIssuer()}`, usd: '1' }]), null);
  client.destroy();
});

test('the confirmation of a payment shows its memo', async () => {
  const { client, asked } = clientAsking('reject');
  const params = { destination: PAY_TO, amount: '5', asset: { type: 'native' } };
  await client.buildAndSignAndSubmitTx('payment', params, { memo: { type: 'id', value: '4242' } });
  assert.deepEqual(asked[0]?.details, { ...params, memo: { type: 'id', value: '4242' } });
  await client.buildAndSignAndSubmitTx('payment', params);
  assert.deepEqual(asked[1]?.details, params);
  client.destroy();
});

test('a payment off Stellar is sent under the key the caller gave it', async () => {
  const bodies: Array<{ idempotencyKey: string }> = [];
  const { client } = clientAsking('confirm');
  client.getWallets = () => [{ chain: 'SOLANA', custody: 'internal', address: 'So1' }];
  client._api = {
    POST: async (_path: string, init: { body: { idempotencyKey: string } }) => {
      bodies.push(init.body);
      return { data: { success: true, content: { hash: 'h', status: 'SUCCESS' } } };
    },
  };
  const send = { chain: 'SOLANA', destination: 'Dest', amount: '10' };
  await client.sendPayment({ ...send, idempotencyKey: 'retry-1' });
  await client.sendPayment({ ...send, idempotencyKey: 'retry-1' });
  await client.sendPayment(send);
  assert.equal(bodies[0]!.idempotencyKey, 'retry-1');
  assert.equal(bodies[1]!.idempotencyKey, 'retry-1', 'a retry is the same payment');
  assert.notEqual(bodies[2]!.idempotencyKey, 'retry-1');
  assert.match(bodies[2]!.idempotencyKey, /^[0-9a-f-]{36}$/);
  client.destroy();
});

test('a transaction the network refused at once carries the code of its result', async () => {
  const { client } = clientAsking('confirm');
  client._api = {
    POST: async () => ({ data: { success: true, content: { hash: 'h', status: 'FAILED', resultCode: 'op_underfunded' } } }),
  };
  const outcome = await client.submitTx('SIGNED');
  assert.equal(outcome.status, 'error');
  assert.equal(outcome.code, 'TX_INSUFFICIENT_BALANCE');
  assert.equal(outcome.resultCode, 'op_underfunded');
  assert.equal(client.getTransactionState().code, 'TX_INSUFFICIENT_BALANCE');

  const atomic = await client.buildAndSignAndSubmitTx('payment', {
    destination: PAY_TO,
    amount: '1',
    asset: { type: 'native' },
  });
  assert.equal(atomic.code, 'TX_INSUFFICIENT_BALANCE');
  client.destroy();
});

function fundingClient(pendingSignature: unknown): Probe {
  const { client } = clientAsking('confirm');
  client._api = {
    POST: async (path: string) => {
      if (path === '/cards/funding' || path.startsWith('/cards/')) {
        return { data: { content: { funding: { id: 'f1' }, pendingSignature } } };
      }
      return { error: { code: 'NOT_EXPECTED' } };
    },
    GET: async () => ({ data: { content: { funding: { id: 'f1', status: 'SENT' } } } }),
  };
  return client;
}

test('a card funding is cancelled only when the user declines; any other failure throws with its code', async () => {
  const stellar = { kind: 'xdr', unsignedXdr: 'XDR' };

  // The user's own wallet did not sign.
  const refused = fundingClient(stellar);
  refused._stellarWallet = () => ({ address: 'GUSER', type: 'external', custody: 'external' });
  refused._stellarAdapter = () => ({
    type: 'ext',
    signTransaction: async () => {
      throw new Error('User rejected the request');
    },
  });
  assert.deepEqual(await refused.fundCard({ amount: '10' }), { status: 'cancelled', funding: { id: 'f1' } });
  refused.destroy();

  // The wallet is not connected: nobody declined anything.
  const disconnected = fundingClient(stellar);
  disconnected._externalSignerMissing = () => ({
    status: 'error',
    details: 'Wallet not connected. Reconnect your wallet to sign.',
  });
  await assert.rejects(disconnected.fundCard({ amount: '10' }), /Wallet not connected/);
  disconnected.destroy();

  // The backend refused to sign: the failure keeps its code.
  const failed = fundingClient(stellar);
  failed._signTx = async () => ({ status: 'error', code: 'TX_SIGN_FAILED', details: 'the signer is down' });
  await assert.rejects(failed.fundCard({ amount: '10' }), (err: unknown) => {
    assert.ok(err instanceof PollarApiError);
    assert.equal(err.code, 'TX_SIGN_FAILED');
    assert.equal(err.details, 'the signer is down');
    return true;
  });
  failed.destroy();

  // A co-signed wallet: a rejected request is a decline, a failed check is not.
  const cosign = { kind: 'cosign', request: { id: 'r1', status: 'PENDING' } };
  const rejected = fundingClient(cosign);
  rejected._settleCosign = async () => ({ status: 'error', code: 'SDK_COSIGN_REJECTED' });
  assert.deepEqual(await rejected.fundCard({ amount: '10' }), { status: 'cancelled', funding: { id: 'f1' } });
  rejected.destroy();

  const mismatch = fundingClient(cosign);
  mismatch._settleCosign = async () => ({
    status: 'error',
    code: 'SDK_COSIGN_VERIFICATION_FAILED',
    details: 'not the payment',
  });
  await assert.rejects(mismatch.fundCard({ amount: '10' }), { code: 'SDK_COSIGN_VERIFICATION_FAILED' });
  mismatch.destroy();

  // A Solana wallet of the user's: the same rule, read off the signing outcome and not off the shared state.
  const solana = { kind: 'solana', unsignedTransaction: '00', idempotencyKey: 'k' };
  const solanaRefused = fundingClient(solana);
  solanaRefused._walletAdapter = {
    type: 'sol',
    signSolanaTransaction: async () => {
      throw new Error('User rejected');
    },
  };
  assert.deepEqual(await solanaRefused.fundCard({ amount: '10', chain: 'SOLANA' }), {
    status: 'cancelled',
    funding: { id: 'f1' },
  });
  solanaRefused.destroy();

  const solanaFailed = fundingClient(solana);
  solanaFailed._walletAdapter = { type: 'sol', signSolanaTransaction: async () => new Uint8Array([1]) };
  solanaFailed._api.POST = async (path: string) =>
    path === '/tx/submit'
      ? { error: { code: 'TX_SUBMIT_FAILED', details: 'blockhash not found' } }
      : { data: { content: { funding: { id: 'f1' }, pendingSignature: solana } } };
  await assert.rejects(solanaFailed.fundCard({ amount: '10', chain: 'SOLANA' }), { code: 'TX_SUBMIT_FAILED' });
  solanaFailed.destroy();
});

test("a card funding from the user's own Stellar wallet signs the transaction it was handed and submits that signature", async () => {
  const client = fundingClient({ kind: 'xdr', unsignedXdr: 'UNSIGNED_FUNDING_XDR' });
  const posts: { path: string; init: { params?: unknown; body?: unknown } }[] = [];
  const create = client._api.POST;
  client._api.POST = async (path: string, init: { params?: unknown; body?: unknown }) => {
    posts.push({ path, init });
    if (path === '/cards/funding/{fundingId}/signature') {
      return { data: { content: { funding: { id: 'f1', status: 'SENT' } } } };
    }
    return create(path, init);
  };
  const signed: { xdr: string; options: Record<string, unknown> }[] = [];
  client._stellarWallet = () => ({ address: 'GUSER', type: 'external', custody: 'external' });
  client._stellarAdapter = () => ({
    type: 'ext',
    signTransaction: async (xdrToSign: string, options: Record<string, unknown>) => {
      signed.push({ xdr: xdrToSign, options });
      return { signedTxXdr: 'SIGNED_FUNDING_XDR' };
    },
  });

  assert.deepEqual(await client.fundCard({ amount: '10' }), { status: 'ok', funding: { id: 'f1', status: 'SENT' } });
  assert.deepEqual(
    signed.map((s) => [s.xdr, s.options.accountToSign, s.options.networkPassphrase]),
    [['UNSIGNED_FUNDING_XDR', 'GUSER', Networks.TESTNET]],
    'the wallet signs the funding transaction, once, as the session account',
  );
  const submit = posts.find((p) => p.path === '/cards/funding/{fundingId}/signature');
  assert.deepEqual(submit?.init.params, { path: { fundingId: 'f1' } });
  assert.deepEqual(submit?.init.body, { signedXdr: 'SIGNED_FUNDING_XDR' });
  assert.ok(posts.findIndex((p) => p.path === '/cards/funding') < posts.indexOf(submit!), 'after the funding exists');
  client.destroy();

  // A co-signed wallet under `cosignManual`: the open request is the answer, with the funding it pays.
  const manual = fundingClient({ kind: 'xdr', unsignedXdr: 'UNSIGNED_FUNDING_XDR' });
  const request = { id: 'r1', status: 'PENDING' };
  manual._signTx = async () => ({ status: 'cosign_pending', request });
  assert.deepEqual(await manual.fundCard({ amount: '10' }), {
    status: 'cosign_pending',
    funding: { id: 'f1' },
    request,
  });
  manual.destroy();
});

const SOURCE = Keypair.random().publicKey();

function builtPayment(operations: xdr.Operation[], memo?: Memo): string {
  const builder = new TransactionBuilder(new Account(SOURCE, '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    ...(memo && { memo }),
  });
  for (const op of operations) builder.addOperation(op);
  return builder.setTimeout(300).build().toXDR();
}

test('a window values the payment an external Stellar wallet is about to sign, read from the envelope', () => {
  const prices = [
    { chain: 'STELLAR' as const, asset: 'native', usd: '0.5' },
    { chain: 'STELLAR' as const, asset: `USDC:${USDC.getIssuer()}`, usd: '1' },
  ];
  const valueOf = (unsignedXdr: string, built = true) =>
    usdValueOf(
      { kind: 'sign_and_send', network: 'STELLAR', unsignedXdr, ...(built && { buildData: { unsignedXdr } as never }) },
      prices,
    );
  const pay = (amount: string, asset: Asset = Asset.native()) => Operation.payment({ destination: PAY_TO, asset, amount });

  assert.equal(valueOf(builtPayment([pay('4')])), 2);
  assert.equal(valueOf(builtPayment([pay('12.5', USDC)], Memo.id('7'))), 12.5);
  // A look-alike from another issuer has no price: it asks.
  assert.equal(valueOf(builtPayment([pay('12.5', new Asset('USDC', Keypair.random().publicKey()))])), null);
  // Anything beside the one payment and nothing says the payment is all it does.
  assert.equal(valueOf(builtPayment([pay('4'), pay('1')])), null);
  assert.equal(
    valueOf(builtPayment([pay('4'), Operation.setOptions({ signer: { ed25519PublicKey: PAY_TO, weight: 1 } })])),
    null,
  );
  // A transaction the client did not build is a raw signature.
  assert.equal(valueOf(builtPayment([pay('4')]), false), null);
  assert.equal(valueOf('not-xdr'), null);
});

test('a Polygon token is priced whatever the case its address is written in', () => {
  const prices = [{ chain: 'POLYGON' as const, asset: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', decimals: 6, usd: '1' }];
  const value = (mint: string) =>
    usdValueOf(
      { kind: 'build_sign_submit', network: 'POLYGON', operation: 'payment', details: { amount: '2500000', mint } },
      prices,
    );
  assert.equal(value('0x3c499c542cef5e3811e1192ce70d8cc03d5c3359'), 2.5);
  assert.equal(value('0x3C499C542CEF5E3811E1192CE70D8CC03D5C3359'), 2.5);
  assert.equal(value('0xc2132D05D31c914a87C6611C10748AEb04B58e8F'), null);
});

test('a Solana program call or earn move from a wallet that is not connected is refused before the user is asked', async () => {
  const { client, asked } = clientAsking('confirm');
  const { calls, api } = refusingApi();
  client._api = api;
  client.getWallets = () => [{ chain: 'SOLANA', custody: 'external', address: 'So1' }];
  client._externalSignerMissing = () => ({ status: 'error', details: 'Wallet not connected. Reconnect your wallet to sign.' });

  const called = await client._callSolanaProgram({ instructions: [] });
  assert.equal(called.status, 'error');
  assert.match(called.details, /Wallet not connected/);
  const earned = await client.earnSolanaDeposit({ opportunity: 'o1', amount: '1' });
  assert.equal(earned.status, 'error');

  // A connected wallet that has no Solana signing is told so, not asked.
  client._externalSignerMissing = () => null;
  client._walletAdapter = { type: 'plain' };
  const unable = await client.earnSolanaWithdraw({ opportunity: 'o1', amount: '1' });
  assert.match(unable.details, /cannot sign a Solana transaction/);

  assert.equal(asked.length, 0);
  assert.deepEqual(calls, [], 'nothing was built');
  client.destroy();
});

test("a Stellar payment carries the caller's idempotency key, and none when the caller names none", async () => {
  const { client } = clientAsking('confirm');
  const bodies: Array<Record<string, unknown>> = [];
  client._api = {
    POST: async (_path: string, init: { body: Record<string, unknown> }) => {
      bodies.push(init.body);
      return { data: { success: true, content: { hash: 'h', status: 'SUCCESS' } } };
    },
  };
  const send = { destination: PAY_TO, amount: '1', asset: { type: 'native' } };
  await client.sendPayment({ ...send, idempotencyKey: 'retry-1' });
  await client.sendPayment(send);
  await client.runTx('payment', send, undefined, { idempotencyKey: 'retry-2' });
  assert.deepEqual(
    bodies.map((b) => b.idempotencyKey),
    ['retry-1', undefined, 'retry-2'],
  );
  client.destroy();
});

test('a co-signed card funding is held to the amount the user confirmed', async () => {
  const run = async (request: Record<string, unknown>, amount: string) => {
    const client = fundingClient({ kind: 'cosign', request: { id: 'r1', status: 'PENDING', ...request } });
    client._cosignManual = true;
    const rejected: string[] = [];
    client.cosign.reject = async (r: { id: string }) => {
      rejected.push(r.id);
    };
    const outcome = await client.fundCard({ amount }).catch((err: unknown) => err);
    client.destroy();
    return { outcome, rejected };
  };
  const stellar = { network: 'STELLAR', operation: 'payment', details: { amount: '10.5000000' } };
  const solana = { network: 'SOLANA', operation: 'transfer', details: { amount: '10500000' } };

  for (const request of [stellar, solana]) {
    const same = await run(request, '10.50');
    assert.equal(same.outcome.status, 'cosign_pending', `${request.network}: the amount asked for`);
    assert.deepEqual(same.rejected, []);

    const other = await run(request, '1.05');
    assert.ok(other.outcome instanceof PollarApiError);
    assert.equal(other.outcome.code, 'SDK_COSIGN_VERIFICATION_FAILED');
    assert.deepEqual(other.rejected, ['r1'], `${request.network}: a request for another amount is closed`);
  }

  // A request on a chain whose details are not read here is left to the device's own check of the payload.
  const elsewhere = await run({ network: 'POLYGON', operation: 'transfer', details: { amount: '1' } }, '10.50');
  assert.equal(elsewhere.outcome.status, 'cosign_pending');
});

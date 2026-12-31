// A co-signed Stellar request is held to what it says: the device reads the
// transaction it is asked to sign, and the client ties the request to what the
// call asked the server for. The transactions are built with stellar-sdk, the
// way sdk-api builds and describes them (`parseUnsignedXdr`). No network.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Account,
  Address,
  Asset,
  Keypair,
  nativeToScVal,
  Networks,
  Operation,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';
import { PollarClient } from '../src/index';
import { CosignManager } from '../src/cosign/manager';
import { authEntryMismatch } from '../src/cosign/stellar-auth-entry';
import { checkStellarTransaction } from '../src/cosign/stellar-transaction';
import type { CosignRequest } from '../src/types';

const user = Keypair.random();
const payee = Keypair.random().publicKey();
const other = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();
const usdc = new Asset('USDC', issuer);

function build(ops: xdr.Operation[]) {
  let builder = new TransactionBuilder(new Account(user.publicKey(), '41'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  });
  for (const op of ops) builder = builder.addOperation(op);
  return builder.setTimeout(300).build();
}
const check = (ops: xdr.Operation[], operation: string, details: Record<string, unknown> = {}) =>
  checkStellarTransaction({ unsignedPayload: build(ops).toXDR(), operation, details } as never);
const pay = (destination: string, amount: string, asset: Asset = usdc) => Operation.payment({ destination, amount, asset });
const described = { destination: payee, amount: '10.0000000', asset: `USDC:${issuer}` };

test('a payment is the payment its request describes, or it is refused', () => {
  assert.deepEqual(check([pay(payee, '10')], 'payment', described), { ok: true, exact: true });
  assert.equal(check([pay(other, '10')], 'payment', described).ok, false, 'another destination');
  assert.equal(check([pay(payee, '1000')], 'payment', described).ok, false, 'another amount');
  assert.equal(check([pay(payee, '10', Asset.native())], 'payment', described).ok, false, 'another asset');
  assert.deepEqual(check([pay(payee, '10', Asset.native())], 'payment', { ...described, asset: 'XLM' }), {
    ok: true,
    exact: true,
  });
});

test('a transaction that moves more than its request describes is signed, but not called exact', () => {
  assert.deepEqual(check([pay(payee, '10'), pay(other, '500')], 'payment', described), { ok: true, exact: false });
});

test('an account merge and a change of signers pass only when the request names them', () => {
  const merge = Operation.accountMerge({ destination: other });
  assert.equal(check([pay(payee, '10'), merge], 'payment', described).ok, false);
  assert.equal(check([merge], 'accountMerge').ok, true);
  const addSigner = Operation.setOptions({ signer: { ed25519PublicKey: other, weight: 1 } });
  assert.equal(check([pay(payee, '10'), addSigner], 'payment', described).ok, false);
  assert.equal(check([Operation.setOptions({ masterWeight: 0 })], 'change_trust').ok, false);
  assert.equal(check([addSigner], 'set_options').ok, true);
  assert.equal(check([Operation.setOptions({ homeDomain: 'x.test' })], 'setOptions').ok, true, 'no signer is touched');
});

test("the wallet's own setup reads whole: a sponsored account, a trustline", () => {
  const sponsored = [
    Operation.beginSponsoringFutureReserves({ sponsoredId: user.publicKey(), source: other }),
    Operation.createAccount({ destination: user.publicKey(), startingBalance: '0' }),
    Operation.endSponsoringFutureReserves({ source: user.publicKey() }),
  ];
  assert.deepEqual(check(sponsored, 'create_account', { destination: user.publicKey() }), { ok: true, exact: true });
  assert.equal(check(sponsored, 'create_account', { destination: other }).ok, false);
  assert.deepEqual(check([Operation.changeTrust({ asset: usdc })], 'change_trust', { asset: `USDC:${issuer}` }), {
    ok: true,
    exact: true,
  });
});

test('a swap on the order book is the one described', () => {
  const swap = (sendAmount: string) =>
    Operation.pathPaymentStrictSend({
      sendAsset: Asset.native(),
      sendAmount,
      destination: user.publicKey(),
      destAsset: usdc,
      destMin: '1',
      path: [],
    });
  const details = { destination: user.publicKey(), sendAmount: '5.0000000', sendAsset: 'XLM' };
  assert.deepEqual(check([swap('5')], 'path_payment_strict_send', details), { ok: true, exact: true });
  assert.equal(check([swap('50')], 'path_payment_strict_send', details).ok, false);
});

test('what the reader does not read is signed on its hash, never called exact', () => {
  const call = Operation.invokeContractFunction({
    contract: 'CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE',
    function: 'approve',
    args: [],
  });
  assert.deepEqual(check([call], 'invoke_contract'), { ok: true, exact: false });
  const offer = Operation.manageSellOffer({ selling: Asset.native(), buying: usdc, amount: '1', price: '1' });
  assert.deepEqual(check([offer], 'manageSellOffer'), { ok: true, exact: false });
});

test('the device refuses a transaction that is not what its request says, whatever its hash', async () => {
  const manager = new CosignManager({
    api: {} as never,
    keyManager: {} as never,
    logger: { warn() {}, info() {}, error() {}, debug() {} } as never,
    networkPassphrase: () => Networks.TESTNET,
    onRequest: () => undefined,
  });
  const request = (tx: ReturnType<typeof build>) =>
    ({
      id: 'r1',
      status: 'PENDING',
      kind: 'TX',
      network: 'STELLAR',
      signWith: user.publicKey(),
      unsignedPayload: tx.toXDR(),
      payloadHash: tx.hash().toString('hex'),
      operation: 'payment',
      details: described,
    }) as unknown as CosignRequest;
  const honest = await manager.verify(request(build([pay(payee, '10')])));
  assert.equal(honest.ok, true);
  assert.equal(honest.ok && honest.partial, undefined);
  const lying = await manager.verify(request(build([pay(other, '10')])));
  assert.deepEqual(lying.ok === false && lying.reason, 'the transaction is not the payment the request describes');
});

function authEntry(amount: bigint, expiration: number): string {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(user.publicKey()).toScAddress(),
        nonce: new xdr.Int64(7),
        signatureExpirationLedger: expiration,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address('CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75').toScAddress(),
          functionName: 'transfer',
          args: [nativeToScVal(user.publicKey(), { type: 'address' }), nativeToScVal(amount, { type: 'i128' })],
        }),
      ),
      subInvocations: [],
    }),
  }).toXDR('base64');
}

test('an auth entry to sign is the entry that was asked for, with the expiration asked for', () => {
  const asked = authEntry(10000n, 0);
  assert.equal(authEntryMismatch(authEntry(10000n, 1100), asked, 1100), null);
  assert.match(authEntryMismatch(authEntry(10000n, 9999), asked, 1100) ?? '', /expires at another ledger/);
  assert.match(authEntryMismatch(authEntry(99999999n, 1100), asked, 1100) ?? '', /not the entry that was asked for/);
});

test('a request that is not what the call asked for is closed, the vote left to the app included', async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = new PollarClient({ apiKey: 'pub_testnet_probe', cosignManual: true } as never) as any;
  let rejected = 0;
  let approved = 0;
  client.cosign.reject = async () => {
    rejected++;
  };
  client.cosign.approve = async () => {
    approved++;
    throw new Error('never voted');
  };
  const request = { id: 'r1', status: 'PENDING', unsignedPayload: build([pay(other, '10')]).toXDR(), details: {} };
  const asked = build([pay(payee, '10')]).toXDR();

  const entry = await client._settleCosignAuthEntry(
    { ...request, unsignedPayload: authEntry(99999999n, 1100) },
    { entryXdr: authEntry(10000n, 0), validUntilLedger: 1100 },
  );
  assert.equal(entry.status, 'error');
  assert.equal(entry.code, 'SDK_COSIGN_VERIFICATION_FAILED');

  // The same guard `signTx` puts on the request it gets back for the XDR it sent.
  const sent = await client._settleCosign(request, {
    intent: 'sign',
    phase: 'signing',
    expect: (r: CosignRequest) => (r.unsignedPayload === asked ? null : 'the request to sign is not what was asked for'),
  });
  assert.equal(sent.status, 'error');
  assert.equal(sent.code, 'SDK_COSIGN_VERIFICATION_FAILED');
  assert.equal(rejected, 2);
  assert.equal(approved, 0);
  client.destroy();
});

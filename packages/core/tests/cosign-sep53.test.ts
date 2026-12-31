// A co-signed wallet signs a SEP-53 message on its device. The device recomputes
// the digest from the message with the SEP-53 prefix, so a request can never get
// it to sign anything else, such as a transaction hash, under a message's name.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { Keypair, Networks } from '@stellar/stellar-sdk';
import { CosignManager } from '../src/cosign/manager';
import type { CosignRequest } from '../src/types';

const user = Keypair.random();
const MESSAGE = 'prove this wallet is mine';
const digest = (message: string) => createHash('sha256').update(`Stellar Signed Message:\n${message}`).digest('hex');

function manager() {
  return new CosignManager({
    api: {} as never,
    keyManager: {} as never,
    logger: { warn: () => undefined, info: () => undefined, error: () => undefined, debug: () => undefined } as never,
    networkPassphrase: () => Networks.PUBLIC,
    onRequest: () => undefined,
  });
}

function request(payloadHash: string): CosignRequest {
  return {
    id: 'req-sep53',
    status: 'PENDING',
    kind: 'SEP53',
    network: 'STELLAR',
    intent: 'sign',
    subOrgId: 'sub-org-1',
    signWith: user.publicKey(),
    account: user.publicKey(),
    unsignedPayload: MESSAGE,
    payloadHash,
    refreshable: false,
    activityId: null,
    fingerprint: null,
  } as unknown as CosignRequest;
}

test('a SEP-53 message is proposed as the raw signature of its prefixed digest', async () => {
  const report = await manager().verify(request(digest(MESSAGE)));
  assert.ok(report.ok);
  const parameters = (report.proposal.body as { parameters: Record<string, string> }).parameters;
  assert.equal(parameters.payload, digest(MESSAGE));
  assert.equal(parameters.signWith, user.publicKey());
  assert.equal(parameters.hashFunction, 'HASH_FUNCTION_NOT_APPLICABLE');
});

test('a SEP-53 request whose hash is not the digest of its message is refused', async () => {
  const forged = await manager().verify(request(createHash('sha256').update('a transaction').digest('hex')));
  assert.equal(forged.ok, false);
});

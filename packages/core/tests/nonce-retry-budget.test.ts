// The request the client sends again by itself after a DPoP nonce challenge waits
// as long as the first attempt was allowed to: a call with a longer budget keeps
// it, and a call without one keeps the default. A failed read of the card steps
// carries its HTTP status. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Call, json, makeClient, memoryStorage, sessionKey, sessionRow } from './helpers/client-runtime';

const REQUEST_TIMEOUT_MS = 60;
const SLOW_MS = 400;

const challenge = () =>
  json({ success: false, code: 'SDK_AUTH_DPOP_NONCE' }, 401, {
    'WWW-Authenticate': 'DPoP error="use_dpop_nonce"',
    'DPoP-Nonce': 'nonce-1',
  });
const slow = (body: unknown) => new Promise<Response>((resolve) => setTimeout(() => resolve(json(body)), SLOW_MS));

/** A signed-in client whose first request to `path` is nonce-challenged and whose second answers late. */
async function challenged(path: string, content: unknown) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  let seen = 0;
  const made = makeClient(
    (call: Call) => {
      if (call.path !== path) return json({ success: true, content: {} });
      seen++;
      return seen === 1 ? challenge() : slow({ success: true, content });
    },
    { storage, config: { requestTimeoutMs: REQUEST_TIMEOUT_MS } },
  );
  await made.client.ready();
  return { ...made, sent: () => made.calls.filter((c) => c.path === path).length };
}

test('a ramp order that is nonce-challenged is sent again under its provider budget', async () => {
  const made = await challenged('/ramps/orders', { order: { id: 'o1' } });
  await made.client.createRampOrder({ quoteId: 'q1' } as never);
  assert.equal(made.sent(), 2, 'the order went out again and its late answer was waited for');
  made.client.destroy();
});

test('a card funding has a budget of its own, on the first attempt and on the retry', async () => {
  const made = await challenged('/cards/funding', { funding: { id: 'f1', status: 'PENDING' } });
  const internals = made.client as unknown as { _api: unknown };
  const { createCardFunding } = await import('../src/api/endpoints/cards');
  const started = await createCardFunding(internals._api as never, { amount: '20' });
  assert.equal(started.funding.id, 'f1');
  assert.equal(made.sent(), 2);
  made.client.destroy();
});

test('creating the card holder has a budget of its own, on the first attempt and on the retry', async () => {
  const made = await challenged('/cards/holder', { holder: { id: 'h1' } });
  const holder = await made.client.createCardHolder();
  assert.equal(holder.id, 'h1');
  assert.equal(made.sent(), 2);
  made.client.destroy();
});

test('a call with no budget of its own keeps the default on its retry', async () => {
  const made = await challenged('/cards/funding/f1/signature', { funding: { id: 'f1' } });
  const internals = made.client as unknown as { _api: unknown };
  const { submitCardFundingSignature } = await import('../src/api/endpoints/cards');
  await assert.rejects(
    () => submitCardFundingSignature(internals._api as never, 'f1', { signedXdr: 'AAAA' }),
    (err: Error) => err.name === 'PollarNetworkError' && err.message.includes(`${REQUEST_TIMEOUT_MS}ms`),
  );
  assert.equal(made.sent(), 2);
  made.client.destroy();
});

test('a failed read of the card steps carries its status, with the code when the server names one', async () => {
  const missing = makeClient(() => new Response('404 Not Found', { status: 404, headers: { 'content-type': 'text/plain' } }));
  await missing.client.ready();
  await assert.rejects(
    () => missing.client.getCardRequirements({ cardProviderId: 'p1' }),
    (err: { name: string; body: Record<string, unknown> }) =>
      err.name === 'PollarApiError' && err.body.httpStatus === 404 && err.body.code === undefined,
  );
  missing.client.destroy();

  const failed = makeClient(() => json({ success: false, code: 'INTERNAL_SERVER_ERROR' }, 500));
  await failed.client.ready();
  await assert.rejects(
    () => failed.client.getCardRequirements({ cardProviderId: 'p1' }),
    (err: { code: string; body: Record<string, unknown> }) =>
      err.code === 'INTERNAL_SERVER_ERROR' && err.body.httpStatus === 500,
  );
  failed.client.destroy();
});

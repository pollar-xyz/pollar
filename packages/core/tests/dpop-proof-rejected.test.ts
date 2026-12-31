// A 401 that refuses the DPoP proof itself (`jti-replay`, `iat-skew`) is sent again
// with a fresh proof and never spends a refresh, on a read and on a write alike. The
// clock is learned from the `Date` of that 401 even on a GET, where a 200's `Date`
// teaches nothing because the browser cache can hand back an old one.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Call, json, makeClient, memoryStorage, sessionKey, sessionRow } from './helpers/client-runtime';

type Proof = { iat: number; jti: string };

function proofOf(call: Call): Proof {
  const proof = call.headers.get('DPoP');
  assert.ok(proof, `${call.method} ${call.path} carries a DPoP proof`);
  return JSON.parse(Buffer.from(proof.split('.')[1]!, 'base64url').toString()) as Proof;
}

const nowSec = () => Math.floor(Date.now() / 1000);
const dateAhead = (seconds: number) => ({ Date: new Date(Date.now() + seconds * 1000).toUTCString() });
const refused = (reason: string, headers: Record<string, string> = {}) =>
  json({ success: false, code: 'SDK_AUTH_DPOP_INVALID', reason }, 401, headers);
const ok = (call?: Call) =>
  json({ success: true, content: call?.path === '/tx/submit' ? { hash: 'h1', status: 'SUCCESS' } : {} });

async function loggedIn(respond: (call: Call, nth: number) => Response) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const seen = new Map<string, number>();
  const made = makeClient(
    (call) => {
      const key = `${call.method} ${call.path}`;
      const nth = (seen.get(key) ?? 0) + 1;
      seen.set(key, nth);
      return respond(call, nth);
    },
    { storage },
  );
  await made.client.ready();
  return made;
}

const requests = (calls: Call[], method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);

test('a proof refused as a replay is sent again with a new one, on a read and on a write, without a refresh', async () => {
  const { client, calls, paths } = await loggedIn((call, nth) =>
    (call.path === '/tx/history' || call.path === '/tx/submit') && nth === 1 ? refused('jti-replay') : ok(call),
  );
  await client.fetchTxHistory();
  await client.submitTx('SIGNED_XDR');

  for (const [method, path] of [
    ['GET', '/tx/history'],
    ['POST', '/tx/submit'],
  ] as const) {
    const sent = requests(calls, method, path);
    assert.equal(sent.length, 2, `${method} ${path} is sent again once`);
    assert.notEqual(proofOf(sent[0]!).jti, proofOf(sent[1]!).jti, 'under a proof of its own');
  }
  assert.ok(!paths().includes('POST /auth/refresh'), 'a refused proof is not an expired token');
  assert.equal(client.getAuthState().step, 'authenticated');
  client.destroy();
});

test('a 401 that is not about the proof refreshes the token, and only a read is sent again', async () => {
  const expired = () => json({ success: false, code: 'SDK_AUTH_TOKEN_EXPIRED' }, 401);
  const { client, calls } = await loggedIn((call, nth) => {
    if (call.path === '/auth/refresh') {
      return json({
        success: true,
        content: { token: { accessToken: 'at_2', refreshToken: 'rt_2', expiresAt: nowSec() + 600 } },
      });
    }
    return (call.path === '/tx/history' || call.path === '/tx/submit') && nth === 1 ? expired() : ok(call);
  });
  await client.fetchTxHistory();
  assert.equal(requests(calls, 'POST', '/auth/refresh').length, 1);
  assert.equal(requests(calls, 'GET', '/tx/history').length, 2);

  await client.submitTx('SIGNED_XDR');
  assert.equal(requests(calls, 'POST', '/tx/submit').length, 1, 'a write the server may have run is not replayed');
  client.destroy();
});

// Last in the file: the learned offset is kept for the process, as it is for a page.
test('a read refused for its clock learns the offset from that 401 and is sent again with it', async () => {
  const AHEAD = 1000;
  const { client, calls, paths } = await loggedIn((call, nth) => {
    if (call.path !== '/tx/history') return ok();
    // A 200 a cache could have stored: its Date says nothing about now.
    if (nth === 1) return json({ success: true, content: {} }, 200, dateAhead(5000));
    if (nth === 2) return refused('iat-skew', dateAhead(AHEAD));
    return ok();
  });
  await client.fetchTxHistory();
  await client.fetchTxHistory();

  const history = requests(calls, 'GET', '/tx/history');
  assert.equal(history.length, 3, 'the refused read is sent again once');
  assert.ok(Math.abs(proofOf(history[1]!).iat - nowSec()) < 5, 'the Date of a 200 on a read taught nothing');
  assert.ok(
    Math.abs(proofOf(history[2]!).iat - (nowSec() + AHEAD)) < 5,
    `the proof sent again is dated on the server clock (${proofOf(history[2]!).iat - nowSec()}s ahead)`,
  );
  assert.ok(!paths().includes('POST /auth/refresh'), 'a clock that is off is not an expired token');
  assert.equal(client.getAuthState().step, 'authenticated');
  client.destroy();
});

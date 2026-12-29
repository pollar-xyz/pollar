// The idempotency key of a card issue: sent when the caller names one, absent
// otherwise, and the server's "no card yet" for a key it holds reaches the
// caller by its code. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Call, json, makeClient, memoryStorage, sessionKey, sessionRow } from './helpers/client-runtime';
import { CARD_ISSUE_IN_PROGRESS_CODE, isPollarApiError } from '../src/index';

const card = { id: 'card-1', last4: '4242', status: 'ACTIVE', type: 'VIRTUAL', nickname: null };

async function signedIn(answer: (call: Call) => Response) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const issues: Call[] = [];
  const made = makeClient(
    (call: Call) => {
      if (call.method !== 'POST' || !/\/cards$/.test(call.path)) return json({ success: true, content: {} });
      issues.push(call);
      return answer(call);
    },
    { storage },
  );
  await made.client.ready();
  return { ...made, issues };
}

test('issueCard sends the key it is given, and none when the caller names none', async () => {
  const made = await signedIn(() => json({ success: true, code: 'SDK_CARDS_ISSUED', content: { card } }, 201));
  try {
    assert.equal((await made.client.issueCard({ nickname: 'Travel', idempotencyKey: 'issue-1' })).id, 'card-1');
    assert.deepEqual(made.issues[0]?.body, { nickname: 'Travel', idempotencyKey: 'issue-1' });

    await made.client.issueCard({ nickname: 'Travel', idempotencyKey: 'issue-1' });
    assert.deepEqual(made.issues[1]?.body, made.issues[0]?.body, 'a retry is the same request');

    await made.client.issueCard({ nickname: 'Travel' });
    assert.deepEqual(made.issues[2]?.body, { nickname: 'Travel' });
    await made.client.issueCard();
    assert.deepEqual(made.issues[3]?.body, {});
  } finally {
    made.client.destroy();
  }
});

test('a key the server holds with no card yet throws its code, once: the call does not send it again', async () => {
  const made = await signedIn(() => json({ success: false, code: CARD_ISSUE_IN_PROGRESS_CODE }, 409));
  try {
    await assert.rejects(
      made.client.issueCard({ idempotencyKey: 'issue-1' }),
      (e: unknown) => isPollarApiError(e) && e.code === 'SDK_CARDS_ISSUE_IN_PROGRESS',
    );
    assert.equal(made.issues.length, 1);
  } finally {
    made.client.destroy();
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PollarApiClient } from '../src/api/client';
import { pollKycDecision } from '../src/api/endpoints/kyc';

const api = (reads: { count: number }, content: Record<string, unknown>) =>
  ({
    GET: async () => {
      reads.count++;
      return { data: { content } };
    },
  }) as unknown as PollarApiClient;

test('the status reads end as soon as the caller aborts, without waiting out the interval', async () => {
  const reads = { count: 0 };
  const controller = new AbortController();
  const started = Date.now();
  const polling = pollKycDecision(api(reads, { status: 'pending' }), 'option-a', {
    intervalMs: 60_000,
    timeoutMs: 120_000,
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(polling, { name: 'AbortError' });
  assert.equal(reads.count, 1);
  assert.ok(Date.now() - started < 5_000, 'the wait before the next read is not served');
});

test('a signal aborted before the first read reads nothing', async () => {
  const reads = { count: 0 };
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(pollKycDecision(api(reads, { status: 'pending' }), 'option-a', { signal: controller.signal }), {
    name: 'AbortError',
  });
  assert.equal(reads.count, 0);
});

test('a settled decision is returned as before, signal or not', async () => {
  const reads = { count: 0 };
  const read = await pollKycDecision(api(reads, { status: 'approved' }), 'option-a', {
    signal: new AbortController().signal,
  });
  assert.equal(read.status, 'approved');
});

// What goes out and what comes back under the API client: reads skip the
// browser's HTTP cache, and the login status stream is read event by event
// however the network cuts it. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchWithTimeout } from '../src/api/client';
import type { PollarApiClient } from '../src/api/client';
import { SessionStatusError, streamUntilFound } from '../src/client/stream';

const quiet = { debug() {}, info() {}, warn() {}, error() {} };

test('a read asks the browser not to answer from its cache; a write is sent as it is', async () => {
  const inits: (RequestInit | undefined)[] = [];
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    inits.push(init);
    return new Response('{}');
  }) as typeof fetch;
  await fetchWithTimeout(new Request('https://api.test/v3/wallet/state'), 1_000, fetchImpl);
  await fetchWithTimeout(new Request('https://api.test/v3/wallet/state'), 0, fetchImpl);
  await fetchWithTimeout(new Request('https://api.test/v3/tx/submit', { method: 'POST', body: '{}' }), 1_000, fetchImpl);
  assert.equal(inits[0]?.cache, 'no-store');
  assert.equal(inits[1]?.cache, 'no-store');
  assert.equal(inits[2]?.cache, undefined);
  assert.ok(inits[0]?.signal, 'the timeout signal is still passed');
});

function streamingApi(chunks: Uint8Array[]): PollarApiClient {
  let served = false;
  return {
    GET: async () => {
      if (served) return { data: undefined, error: { code: 'DONE' }, response: new Response(null, { status: 500 }) };
      served = true;
      const data = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      });
      return { data, error: undefined, response: new Response(null, { status: 200 }) };
    },
  } as unknown as PollarApiClient;
}

const bytes = (text: string) => new TextEncoder().encode(text);
const ready = (data: Record<string, unknown>) => data['status'] === 'READY';

test('an event cut between two reads is still read', async () => {
  const event = 'data: {"status":"READY","name":"ok"}\n\n';
  const api = streamingApi([bytes('data: {"status":"PENDING"}\n\n' + event.slice(0, 17)), bytes(event.slice(17))]);
  const found = await streamUntilFound(api, 'cs_1', ready, 1, undefined, quiet);
  assert.equal(found['name'], 'ok');
});

test('a character cut between two reads is put back together', async () => {
  const whole = bytes('data: {"status":"READY","name":"Añó"}\n\n');
  const cut = whole.indexOf(0xc3) + 1;
  const api = streamingApi([whole.slice(0, cut), whole.slice(cut)]);
  const found = await streamUntilFound(api, 'cs_1', ready, 1, undefined, quiet);
  assert.equal(found['name'], 'Añó');
});

test('the last event counts when the server closes without the blank line after it', async () => {
  const api = streamingApi([bytes('data: {"status":"READY"}')]);
  const found = await streamUntilFound(api, 'cs_1', ready, 1, undefined, quiet);
  assert.equal(found['status'], 'READY');
});

test('CRLF line ends and a terminal event split in two', async () => {
  const api = streamingApi([bytes(': keep-alive\r\n\r\ndata: {"error":"EXPIRED_'), bytes('CLIENT_ID"}\r\n\r\n')]);
  await assert.rejects(streamUntilFound(api, 'cs_1', ready, 1, undefined, quiet), SessionStatusError);
});

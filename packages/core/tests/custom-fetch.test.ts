// PollarClientConfig.fetch: every request of the client goes out through the
// fetch the app passes (Expo apps pass one whose responses are the global
// `Response`), and none through the global one.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root).
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createApiClient } from '../src/api/client';
import { waitForSessionReady } from '../src/client/stream';
import { PollarClient } from '../src/index';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The global fetch must not be reached: it records the URL and fails. */
function forbidGlobalFetch() {
  const reached: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    reached.push(input instanceof Request ? input.url : String(input));
    throw new Error('global fetch used');
  }) as typeof fetch;
  return reached;
}

function recordingFetch(reply: (url: string) => Response) {
  const urls: string[] = [];
  const impl = (async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    urls.push(url);
    return reply(url);
  }) as typeof fetch;
  return { impl, urls };
}

test('the API client sends through the fetch it is given, with and without a timeout', async () => {
  const reached = forbidGlobalFetch();
  const { impl, urls } = recordingFetch(() => json(200, { code: 'SDK_API_HEALTH_OK', success: true, content: {} }));
  for (const timeoutMs of [0, 5_000]) {
    const api = createApiClient('https://sdk.api.example/v3', { fetch: impl, timeoutMs, retry: { attempts: 1 } });
    const { response } = await api.GET('/health');
    assert.equal(response.status, 200);
  }
  assert.deepEqual(urls, ['https://sdk.api.example/v3/health', 'https://sdk.api.example/v3/health']);
  assert.deepEqual(reached, []);
});

test('a PollarClient sends its API requests through config.fetch', async () => {
  const reached = forbidGlobalFetch();
  const { impl, urls } = recordingFetch(() =>
    json(200, { code: 'SDK_APPLICATION_CONFIG', success: true, content: { probe: true } }),
  );
  const client = new PollarClient({
    apiKey: 'pub_testnet_probe',
    baseUrl: 'https://sdk.api.example',
    fetch: impl,
    logLevel: 'silent',
  });
  try {
    assert.deepEqual(await client.getAppConfig(), { probe: true });
    assert.ok(
      urls.some((url) => url.endsWith('/applications/config')),
      urls.join(', '),
    );
    assert.deepEqual(reached, []);
  } finally {
    client.destroy();
  }
});

test('a fetch that is not a function is refused when the client is built', () => {
  assert.throws(
    () => new PollarClient({ apiKey: 'pub_testnet_probe', fetch: 'nope' as unknown as typeof fetch, logLevel: 'silent' }),
    /config\.fetch must be a function/,
  );
});

test('the login status polling (React Native) goes through the fetch it is given', async () => {
  const reached = forbidGlobalFetch();
  const { impl, urls } = recordingFetch(() =>
    json(200, { code: 'SDK_SESSION_STATUS', success: true, content: { status: 'READY' } }),
  );
  const content = await waitForSessionReady({
    api: createApiClient('https://sdk.api.example/v3', { fetch: impl }),
    baseUrl: 'https://sdk.api.example/v3',
    clientSessionId: 'cs-1',
    check: (data) => data.status === 'READY',
    useStreaming: false,
    retryDelayMs: 1,
    logger: { debug() {}, info() {}, warn() {}, error() {} } as never,
    fetch: impl,
  });
  assert.deepEqual(content, { status: 'READY' });
  assert.deepEqual(urls, ['https://sdk.api.example/v3/auth/session/status/cs-1/poll']);
  assert.deepEqual(reached, []);
});

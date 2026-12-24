// Turns the test process into a client runtime, so a unit test can drive a whole
// PollarClient (restore, login, logout, refresh) and not only its pure parts.
// Import this file BEFORE anything from `../src`: the client reads the runtime
// once, when its module loads. Every request goes to the `fetch` a test passes.
import './react-native-global';
import { PollarClient } from '../../src/index';
import { sessionStorageKey } from '../../src/client/session';
import { NobleKeyManager } from '../../src/keys/noble';
import { hashApiKey } from '../../src/lib/api-key-hash';
import type { PollarClientConfig } from '../../src/types';

export const API_KEY = 'pub_testnet_probe';

export type Logged = { level: string; args: unknown[] };

export function recordingLogger() {
  const lines: Logged[] = [];
  const at =
    (level: string) =>
    (...args: unknown[]) => {
      lines.push({ level, args });
    };
  return {
    lines,
    logger: { error: at('error'), warn: at('warn'), info: at('info'), debug: at('debug') },
    said: (text: string) => lines.some((l) => l.args.some((a) => typeof a === 'string' && a.includes(text))),
  };
}

export type MemoryStorage = {
  data: Map<string, string>;
  /** Set to make `get` / `set` reject for the keys the predicate accepts. */
  failGet: ((key: string) => boolean) | null;
  failSet: ((key: string) => boolean) | null;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

export function memoryStorage(): MemoryStorage {
  const storage: MemoryStorage = {
    data: new Map(),
    failGet: null,
    failSet: null,
    async get(key) {
      if (storage.failGet?.(key)) throw new Error('storage read failed');
      return storage.data.get(key) ?? null;
    },
    async set(key, value) {
      if (storage.failSet?.(key)) throw new Error('storage write failed');
      storage.data.set(key, value);
    },
    async remove(key) {
      storage.data.delete(key);
    },
  };
  return storage;
}

export async function sessionKey(): Promise<string> {
  return sessionStorageKey(await hashApiKey(API_KEY));
}

export function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    clientSessionId: 'cs_1',
    userId: 'user_1',
    status: 'READY',
    token: { accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: Math.floor(Date.now() / 1000) + 600 },
    user: { id: 'user_1', ready: true },
    wallet: { type: 'internal', address: 'GABC', provisioning: 'READY' },
    ...overrides,
  };
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

export type Call = { method: string; path: string; headers: Headers; body: unknown };

/**
 * A client over memory storage whose requests all land in `respond`. `visible`
 * starts true; `setVisible` fires the visibility listener the client wired.
 */
export function makeClient(
  respond: (call: Call) => Response | Promise<Response>,
  options: { storage?: MemoryStorage; config?: Partial<PollarClientConfig> } = {},
) {
  const storage = options.storage ?? memoryStorage();
  const log = recordingLogger();
  const calls: Call[] = [];
  const visibility = { visible: true, listeners: new Set<(visible: boolean) => void>(), subscribed: 0, unsubscribed: 0 };
  const fetchStub = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? new Request(input, init) : new Request(String(input), init);
    let body: unknown = null;
    try {
      body = await request.clone().json();
    } catch {
      // No JSON body.
    }
    const call: Call = {
      method: request.method.toUpperCase(),
      path: new URL(request.url).pathname.replace(/^\/v\d+/, ''),
      headers: request.headers,
      body,
    };
    calls.push(call);
    return respond(call);
  };
  const client = new PollarClient({
    apiKey: API_KEY,
    storage,
    keyManager: new NobleKeyManager(storage, API_KEY),
    cosignKeyManager: new NobleKeyManager(storage, API_KEY, { namespace: 'cosign' }),
    logLevel: 'debug',
    logger: log.logger,
    fetch: fetchStub as typeof fetch,
    retry: { attempts: 1 },
    cosignManual: true,
    visibilityProvider: {
      isVisible: () => visibility.visible,
      onChange: (cb) => {
        visibility.subscribed++;
        visibility.listeners.add(cb);
        return () => {
          visibility.unsubscribed++;
          visibility.listeners.delete(cb);
        };
      },
    },
    ...options.config,
  });
  return {
    client,
    storage,
    log,
    calls,
    visibility,
    paths: () => calls.map((c) => `${c.method} ${c.path}`),
  };
}

/** Lets the promise chains a call started run to their next real wait. */
export async function settle(turns = 20): Promise<void> {
  for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve));
}

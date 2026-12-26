// The browser key manager, over a small IndexedDB stand-in: a read that fails
// gives a key for this page load and leaves the stored pair where it is.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebCryptoKeyManager } from '../src/keys/web-crypto';

type Handlers = { onsuccess: (() => void) | null; onerror: (() => void) | null; result?: unknown; error?: unknown };

function fakeIndexedDB() {
  const rows = new Map<string, unknown>();
  const state = { failGet: false, puts: 0 };
  const request = (run: () => unknown, tx?: { oncomplete: (() => void) | null }): Handlers => {
    const req: Handlers = { onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try {
        req.result = run();
        req.onsuccess?.();
        tx?.oncomplete?.();
      } catch (err) {
        req.error = err;
        req.onerror?.();
      }
    });
    return req;
  };
  const indexedDB = {
    open: () => {
      const open: Handlers & { onupgradeneeded: (() => void) | null } = {
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
      };
      queueMicrotask(() => {
        open.result = {
          objectStoreNames: { contains: () => true },
          close: () => {},
          transaction: () => {
            const tx = {
              oncomplete: null as (() => void) | null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                get: (key: string) =>
                  request(() => {
                    if (state.failGet) throw new Error('read failed');
                    return rows.get(key);
                  }),
                put: (value: unknown, key: string) =>
                  request(() => {
                    state.puts++;
                    rows.set(key, value);
                  }, tx),
                delete: (key: string) => request(() => rows.delete(key), tx),
              }),
            };
            return tx;
          },
        };
        open.onsuccess?.();
      });
      return open;
    },
  };
  return { indexedDB, rows, state };
}

test('a failed read of the stored pair does not write a new one over it', async () => {
  const idb = fakeIndexedDB();
  (globalThis as { indexedDB?: unknown }).indexedDB = idb.indexedDB;
  try {
    const first = new WebCryptoKeyManager('pub_testnet_probe');
    const original = await first.getThumbprint();
    assert.equal(idb.state.puts, 1);
    const [storedPair] = [...idb.rows.values()];

    idb.state.failGet = true;
    const unreadable = new WebCryptoKeyManager('pub_testnet_probe');
    assert.notEqual(await unreadable.getThumbprint(), original);
    assert.equal(idb.state.puts, 1, 'nothing was written');
    assert.equal([...idb.rows.values()][0], storedPair);

    idb.state.failGet = false;
    const later = new WebCryptoKeyManager('pub_testnet_probe');
    assert.equal(await later.getThumbprint(), original);
  } finally {
    delete (globalThis as { indexedDB?: unknown }).indexedDB;
  }
});

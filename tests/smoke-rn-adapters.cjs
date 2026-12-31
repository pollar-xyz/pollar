// The React Native storage and visibility adapters, as built: dist CJS and ESM,
// each loaded next to fake `expo-secure-store`, `react-native-keychain` and
// `react-native` packages. Metro must see plain static imports of those peers:
// an `import()` there was bundled apart with a second copy of React Native, and
// the app crashed with "new NativeEventEmitter() requires a non-null argument".
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DIST = path.resolve(__dirname, '../packages/core/dist');
const ADAPTERS = ['expo-secure-store', 'react-native-keychain', 'react-native-appstate', 'react-native-passkey'];
const PEERS = {
  'expo-secure-store': 'expo-secure-store',
  'react-native-keychain': 'react-native-keychain',
  'react-native-appstate': 'react-native',
  'react-native-passkey': 'react-native-passkey',
};

// Each fake is CommonJS with named exports, so `require`, `import * as` and `import()` all see them.
// Node evaluates a CommonJS file once for both formats, so the fakes read their state on each call.
const FAKES = {
  'expo-secure-store': `
    const calls = { push: (entry) => globalThis.__fakeCalls.push(entry) };
    const store = {
      has: (key) => globalThis.__secureStore.has(key),
      get: (key) => globalThis.__secureStore.get(key),
      set: (key, value) => globalThis.__secureStore.set(key, value),
      delete: (key) => globalThis.__secureStore.delete(key),
    };
    exports.WHEN_UNLOCKED_THIS_DEVICE_ONLY = 7;
    exports.getItemAsync = async (key) => { calls.push(['get', key]); return store.has(key) ? store.get(key) : null; };
    exports.setItemAsync = async (key, value, options) => { calls.push(['set', key, value, options]); store.set(key, value); };
    exports.deleteItemAsync = async (key) => { calls.push(['delete', key]); store.delete(key); };
  `,
  'react-native-keychain': `
    const calls = { push: (entry) => globalThis.__fakeCalls.push(entry) };
    const store = {
      get: (key) => globalThis.__keychain.get(key),
      set: (key, value) => globalThis.__keychain.set(key, value),
      delete: (key) => globalThis.__keychain.delete(key),
    };
    exports.ACCESSIBLE = { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AccessibleWhenUnlockedThisDeviceOnly' };
    exports.setGenericPassword = async (username, password, options) => {
      calls.push(['set', username, password, options]);
      store.set(options.service, { username, password, service: options.service });
      return { service: options.service };
    };
    exports.getGenericPassword = async (options) => { calls.push(['get', options]); return store.get(options.service) ?? false; };
    exports.resetGenericPassword = async (options) => { calls.push(['reset', options]); return store.delete(options.service); };
  `,
  'react-native-passkey': `
    exports.Passkey = {
      isSupported: () => globalThis.__passkey.supported,
      create: async (request) => { globalThis.__fakeCalls.push(['create', request]); return globalThis.__passkey.create(); },
      get: async (request) => { globalThis.__fakeCalls.push(['get', request]); return globalThis.__passkey.get(); },
    };
  `,
  'react-native': `
    const listeners = new Set();
    const AppState = {
      currentState: 'active',
      addEventListener(type, handler) {
        listeners.add(handler);
        return { remove: () => listeners.delete(handler) };
      },
    };
    globalThis.__appState = {
      AppState,
      listeners,
      emit(state) { AppState.currentState = state; for (const l of [...listeners]) l(state); },
    };
    exports.AppState = AppState;
  `,
};

/** A scratch dir holding the built adapters and, unless `without` names it, the fake peers. */
function sandbox(without) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pollar-rn-adapters-'));
  fs.mkdirSync(path.join(dir, 'adapters'));
  for (const name of ADAPTERS) {
    for (const ext of ['js', 'mjs']) {
      fs.copyFileSync(path.join(DIST, 'adapters', `${name}.${ext}`), path.join(dir, 'adapters', `${name}.${ext}`));
    }
  }
  for (const [pkg, source] of Object.entries(FAKES)) {
    if (pkg === without) continue;
    const root = path.join(dir, 'node_modules', pkg);
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: pkg, main: 'index.js' }));
    fs.writeFileSync(path.join(root, 'index.js'), source);
  }
  return dir;
}

async function load(dir, name, format) {
  const file = path.join(dir, 'adapters', `${name}.${format === 'esm' ? 'mjs' : 'js'}`);
  return format === 'esm' ? import(pathToFileURL(file).href) : require(file);
}

function reset() {
  globalThis.__fakeCalls = [];
  globalThis.__secureStore = new Map();
  globalThis.__keychain = new Map();
}

async function checkSecureStore(mod, label) {
  reset();
  const calls = globalThis.__fakeCalls;
  assert.equal(mod.sanitizeKey('pollar:abc:session'), 'pollar_abc_session', label);
  const storage = await mod.createSecureStoreAdapter();
  await storage.set('pollar:abc:session', 'value-1');
  assert.deepEqual(
    calls.at(-1),
    ['set', 'pollar_abc_session', 'value-1', { keychainAccessible: 7 }],
    `${label}: device-only by default`,
  );
  assert.equal(await storage.get('pollar:abc:session'), 'value-1', label);
  assert.equal(await storage.get('pollar:abc:missing'), null, label);
  await storage.remove('pollar:abc:session');
  assert.equal(await storage.get('pollar:abc:session'), null, label);
  await assert.rejects(storage.set('k', 'x'.repeat(mod.SECURE_STORE_MAX_VALUE_BYTES + 1)), /exceeds SecureStore limit/, label);
  const custom = await mod.createSecureStoreAdapter({ keychainAccessible: 3 });
  await custom.set('k', 'v');
  assert.deepEqual(calls.at(-1), ['set', 'k', 'v', { keychainAccessible: 3 }], `${label}: accessibility override`);
}

async function checkKeychain(mod, label) {
  reset();
  const calls = globalThis.__fakeCalls;
  const storage = await mod.createKeychainAdapter();
  await storage.set('pollar:abc:session', 'value-1');
  assert.deepEqual(
    calls.at(-1),
    [
      'set',
      'pollar:abc:session',
      'value-1',
      { service: 'pollar:abc:session', accessible: 'AccessibleWhenUnlockedThisDeviceOnly' },
    ],
    `${label}: one service per key, device-only by default`,
  );
  assert.equal(await storage.get('pollar:abc:session'), 'value-1', label);
  assert.equal(await storage.get('pollar:abc:missing'), null, label);
  await storage.remove('pollar:abc:session');
  assert.equal(await storage.get('pollar:abc:session'), null, label);
  await assert.rejects(storage.set('k', 'x'.repeat(mod.KEYCHAIN_MAX_VALUE_BYTES + 1)), /exceeds Keychain limit/, label);
  const custom = await mod.createKeychainAdapter({ accessible: 'AfterFirstUnlock' });
  await custom.set('k', 'v');
  assert.deepEqual(calls.at(-1), ['set', 'k', 'v', { service: 'k', accessible: 'AfterFirstUnlock' }], `${label}: override`);
}

async function checkAppState(mod, label) {
  const provider = await mod.createAppStateVisibilityProvider();
  const fake = globalThis.__appState;
  fake.emit('active');
  assert.equal(provider.isVisible(), true, label);
  const seen = [];
  const stop = provider.onChange((visible) => seen.push(visible));
  fake.emit('inactive');
  fake.emit('background');
  fake.emit('active');
  fake.emit('active');
  assert.deepEqual(seen, [false, true], `${label}: only real transitions, inactive counts as hidden`);
  assert.equal(provider.isVisible(), true, label);
  stop();
  assert.equal(fake.listeners.size, 0, `${label}: unsubscribe removes the listener`);
  fake.emit('background');
  assert.deepEqual(seen, [false, true], label);
}

async function checkPasskey(mod, label) {
  reset();
  const calls = globalThis.__fakeCalls;
  const created = { id: 'c1', response: { clientDataJSON: 'cd', attestationObject: 'ao' } };
  const got = { id: 'c1', response: { authenticatorData: 'ad', clientDataJSON: 'cd', signature: 'sg' } };
  globalThis.__passkey = { supported: true, create: () => created, get: () => got };
  const { passkey, recoveryPasskey } = mod.createNativePasskeys({ rpId: 'app.example' });

  assert.deepEqual(await passkey({ challenge: 'ch', mode: 'register' }), { kind: 'register', response: created }, label);
  const request = calls.at(-1)[1];
  assert.deepEqual([request.challenge, request.rp.id], ['ch', 'app.example'], label);
  assert.deepEqual(request.authenticatorSelection, { residentKey: 'required', userVerification: 'required' }, label);
  assert.deepEqual(await passkey({ challenge: 'ch', mode: 'login' }), { kind: 'login', response: got }, label);
  assert.deepEqual(calls.at(-1)[1], { challenge: 'ch', rpId: 'app.example', userVerification: 'required' }, label);

  const signed = await recoveryPasskey.get({ challenge: 'ch', allowCredentials: ['c1'], userVerification: 'required' });
  assert.deepEqual(signed, { credentialId: 'c1', authenticatorData: 'ad', clientDataJson: 'cd', signature: 'sg' }, label);
  assert.deepEqual(calls.at(-1)[1].allowCredentials, [{ id: 'c1', type: 'public-key' }], label);
  assert.equal(calls.at(-1)[1].userVerification, 'required', `${label}: a signature verifies the user`);
  await recoveryPasskey.get({ challenge: 'ch', allowCredentials: ['c1'] });
  assert.equal(calls.at(-1)[1].userVerification, 'preferred', `${label}: a recovery does not have to`);
  const registered = await recoveryPasskey.create({ challenge: 'ch', userName: 'me' });
  assert.deepEqual(registered.transports, [], `${label}: the library may not name the transports`);

  // The library rejects with a plain object; the SDK knows a closed prompt by its WebAuthn name.
  globalThis.__passkey.get = () => Promise.reject({ error: 'UserCancelled', message: 'closed' });
  await assert.rejects(passkey({ challenge: 'ch', mode: 'login' }), { name: 'NotAllowedError' }, label);
  for (const error of ['NoCredentials', 'TimedOut', 'Aborted']) {
    globalThis.__passkey.get = () => Promise.reject({ error, message: 'closed' });
    await assert.rejects(recoveryPasskey.get({ challenge: 'ch', allowCredentials: [] }), { name: 'NotAllowedError' }, label);
  }
  globalThis.__passkey.get = () => Promise.reject({ error: 'BadConfiguration', message: 'no assetlinks' });
  await assert.rejects(
    passkey({ challenge: 'ch', mode: 'login' }),
    { name: 'BadConfiguration', message: 'no assetlinks' },
    label,
  );

  globalThis.__passkey.supported = false;
  assert.deepEqual(mod.createNativePasskeys({ rpId: 'app.example' }), {}, `${label}: nothing to offer on an old device`);
}

const CHECKS = {
  'expo-secure-store': checkSecureStore,
  'react-native-keychain': checkKeychain,
  'react-native-appstate': checkAppState,
  'react-native-passkey': checkPasskey,
};

(async () => {
  // What Metro sees: every peer imported statically, nothing loaded through import().
  for (const name of ADAPTERS) {
    for (const ext of ['js', 'mjs']) {
      const code = fs.readFileSync(path.join(DIST, 'adapters', `${name}.${ext}`), 'utf8');
      assert.doesNotMatch(code, /\bimport\s*\(/, `${name}.${ext} loads nothing through import()`);
      const peer = PEERS[name];
      const statically = ext === 'js' ? /require\((['"])PEER\1\)/ : /\bfrom (['"])PEER\1/;
      assert.match(code, new RegExp(statically.source.replace('PEER', peer)), `${name}.${ext} imports ${peer} statically`);
    }
  }
  // Web and the main entries never reach the native peers.
  for (const entry of ['index.js', 'index.mjs', 'index.rn.js', 'index.rn.mjs']) {
    const code = fs.readFileSync(path.join(DIST, entry), 'utf8');
    for (const peer of ['expo-secure-store', 'react-native-keychain', 'react-native-passkey']) {
      assert.ok(!code.includes(`"${peer}"`) && !code.includes(`'${peer}'`), `${entry} does not import ${peer}`);
    }
  }

  const dir = sandbox();
  for (const format of ['cjs', 'esm']) {
    for (const name of ADAPTERS) await CHECKS[name](await load(dir, name, format), `${name} ${format}`);
  }

  // A missing peer fails naming it, when the adapter loads or when it is created.
  for (const name of ADAPTERS) {
    const peer = PEERS[name];
    const bare = sandbox(peer);
    for (const format of ['cjs', 'esm']) {
      await assert.rejects(
        (async () => {
          const mod = await load(bare, name, format);
          const create = mod.createSecureStoreAdapter ?? mod.createKeychainAdapter ?? mod.createAppStateVisibilityProvider;
          await create();
        })(),
        (error) => String(error && error.message).includes(peer),
        `${name} ${format} without ${peer}`,
      );
    }
  }

  console.log('RN adapters: static peer imports, CJS and ESM behave alike, a missing peer is named');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

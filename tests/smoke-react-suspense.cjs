// @pollar smoke test - `PollarProvider` builds one client when React discards a render.
//
// Run with `node tests/smoke-react-suspense.cjs` after `npm run build`. It runs
// its cases on React's development build, then starts itself again on the
// production build (`NODE_ENV=production`), where StrictMode renders once and
// only the discarded render is left to go wrong.
//
// The usage the README documents is an inline `client={{ apiKey }}`: a new
// object on every render. When a child suspends under a Suspense boundary that
// sits above the component rendering the provider, React throws the first render
// away and renders again from scratch, so the provider's `useState` initializer
// runs twice with two different config objects. No `act()` here: the production
// build has none.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://x.test/' });
for (const key of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node'])
  Object.defineProperty(globalThis, key, {
    value: key === 'window' ? dom.window : dom.window[key],
    configurable: true,
    writable: true,
  });

// The client attaches one `storage` listener and removes it on destroy: a live count is a count of live clients.
let storageListeners = 0;
const realAdd = dom.window.addEventListener.bind(dom.window);
const realRemove = dom.window.removeEventListener.bind(dom.window);
dom.window.addEventListener = (type, ...rest) => {
  if (type === 'storage') storageListeners++;
  return realAdd(type, ...rest);
};
dom.window.removeEventListener = (type, ...rest) => {
  if (type === 'storage') storageListeners--;
  return realRemove(type, ...rest);
};

let fetches = [];
globalThis.fetch = async (input) => {
  const url = typeof input === 'string' ? input : input.url;
  fetches.push(new URL(url).pathname.replace(/^\/v\d+/, ''));
  return new Response(JSON.stringify({ success: true, content: {} }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};

const React = require('react');
const { createRoot } = require('react-dom/client');
const { PollarProvider } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));
const h = React.createElement;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const production = process.env.NODE_ENV === 'production';

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) {
    pass++;
    console.log(`  OK    ${label}`);
  } else {
    fail++;
    console.log(`  FAIL  ${label}`, extra ?? '');
  }
}

function seedSession(apiKey) {
  const hash = createHash('sha256').update(apiKey).digest('hex').slice(0, 32);
  localStorage.setItem(
    `pollar:${hash}:session`,
    JSON.stringify({
      clientSessionId: 'cs_1',
      userId: 'user_1',
      status: 'READY',
      token: { accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: Math.floor(Date.now() / 1000) + 600 },
      user: { id: 'user_1', ready: true },
      wallet: { type: 'internal', address: 'GABC', provisioning: 'READY' },
    }),
  );
}

/** A child that suspends on its first render, as `React.lazy`, a data library or a router hook does. */
function suspendOnce() {
  let done = false;
  const pending = sleep(50).then(() => (done = true));
  return function Child() {
    if (!done) throw pending;
    return h('div', null, 'loaded');
  };
}

/** Renders `build(config)`, with a signed-in session in storage for each API key, and counts what it started. */
async function scenario(apiKeys, build) {
  for (const apiKey of apiKeys) seedSession(apiKey);
  fetches = [];
  const before = storageListeners;
  const seen = { constructed: 0, collisions: 0 };
  const logger = {
    debug() {},
    error() {},
    info: (message) => {
      if (String(message).includes('[PollarClient] Initialized')) seen.constructed++;
    },
    warn: (message) => {
      if (String(message).includes('Another PollarClient is already active')) seen.collisions++;
    },
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  root.render(build({ logLevel: 'debug', logger }));
  await sleep(400);
  const mounted = {
    ...seen,
    listeners: storageListeners - before,
    resumes: fetches.filter((p) => p === '/auth/session/resume').length,
    text: container.textContent,
  };
  root.unmount();
  await sleep(60);
  container.remove();
  return { ...mounted, leaked: storageListeners - before };
}

(async () => {
  console.log(`React ${React.version}, ${production ? 'production' : 'development'} build`);

  console.log('\n-- 1. A child suspends under a boundary above the provider: one client --');
  {
    const Child = suspendOnce();
    // The component that renders the provider is inside the boundary, with the README's inline config.
    const App = ({ shared }) => h(PollarProvider, { client: { apiKey: 'pub_testnet_suspense', ...shared } }, h(Child));
    const seen = await scenario(['pub_testnet_suspense'], (shared) =>
      h(React.Suspense, { fallback: h('i', null, '...') }, h(App, { shared })),
    );
    check('the tree rendered after the suspension', seen.text === 'loaded', seen.text);
    check('one client was built', seen.constructed === 1, `constructed=${seen.constructed}`);
    check('no "another client is already active" warning', seen.collisions === 0, `collisions=${seen.collisions}`);
    check('one session resume went out', seen.resumes === 1, `resumes=${seen.resumes}`);
    check('one storage listener while mounted', seen.listeners === 1, `listeners=${seen.listeners}`);
    check('none left after the unmount', seen.leaked === 0, `leaked=${seen.leaked}`);
  }

  console.log('\n-- 2. The same under StrictMode --');
  {
    const Child = suspendOnce();
    const App = ({ shared }) => h(PollarProvider, { client: { apiKey: 'pub_testnet_strict', ...shared } }, h(Child));
    const seen = await scenario(['pub_testnet_strict'], (shared) =>
      h(React.StrictMode, null, h(React.Suspense, { fallback: h('i', null, '...') }, h(App, { shared }))),
    );
    check('one client was built', seen.constructed === 1, `constructed=${seen.constructed}`);
    check('one storage listener while mounted', seen.listeners === 1, `listeners=${seen.listeners}`);
    check('none left after the unmount', seen.leaked === 0, `leaked=${seen.leaked}`);
  }

  console.log('\n-- 3. Two providers with different API keys: two clients --');
  {
    const seen = await scenario(['pub_testnet_one', 'pub_testnet_two'], (shared) =>
      h(
        'div',
        null,
        h(PollarProvider, { client: { apiKey: 'pub_testnet_one', ...shared } }, h('span', null, 'one')),
        h(PollarProvider, { client: { apiKey: 'pub_testnet_two', ...shared } }, h('span', null, 'two')),
      ),
    );
    check('two clients were built', seen.constructed === 2, `constructed=${seen.constructed}`);
    check('neither collides with the other', seen.collisions === 0, `collisions=${seen.collisions}`);
    check('each resumed its own session', seen.resumes === 2, `resumes=${seen.resumes}`);
    check('both are torn down', seen.leaked === 0, `leaked=${seen.leaked}`);
  }

  console.log('\n-- 4. The same key with a logger of its own each: two clients, not one shared --');
  {
    const own = () => ({ debug() {}, info() {}, warn() {}, error() {} });
    const seen = await scenario(['pub_testnet_loggers'], () =>
      h(
        'div',
        null,
        h(PollarProvider, { client: { apiKey: 'pub_testnet_loggers', logger: own() } }, h('span', null, 'a')),
        h(PollarProvider, { client: { apiKey: 'pub_testnet_loggers', logger: own() } }, h('span', null, 'b')),
      ),
    );
    check('a config with a different logger is a different client', seen.listeners === 2, `listeners=${seen.listeners}`);
    check('both are torn down', seen.leaked === 0, `leaked=${seen.leaked}`);
  }

  console.log('\n-- 5. A render that never commits: its client is destroyed, not left running --');
  {
    const before = storageListeners;
    const never = new Promise(() => {});
    const Stuck = () => {
      throw never;
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    root.render(
      h(
        React.Suspense,
        { fallback: h('i', null, '...') },
        h(() => h(PollarProvider, { client: { apiKey: 'pub_testnet_stuck', logLevel: 'silent' } }, h(Stuck))),
      ),
    );
    await sleep(200);
    check('the discarded render built a client', storageListeners - before === 1, `listeners=${storageListeners - before}`);
    await sleep(5_200);
    check('unclaimed, it is destroyed', storageListeners - before === 0, `listeners=${storageListeners - before}`);
    root.unmount();
    container.remove();
  }

  // The 5 s an unclaimed client waits are the provider's own `setTimeout`: the cases below shorten it, or hold it and
  // end it themselves.
  const realSetTimeout = globalThis.setTimeout;

  console.log('\n-- 6. A child suspended for longer than an unclaimed client waits: the next render builds its own --');
  {
    globalThis.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 5_000 ? 80 : ms, ...rest);
    try {
      let done = false;
      let release;
      const pending = new Promise((resolve) => (release = resolve)).then(() => (done = true));
      const Child = () => {
        if (!done) throw pending;
        return h('div', null, 'loaded');
      };
      const App = ({ shared }) => h(PollarProvider, { client: { apiKey: 'pub_testnet_slow', ...shared } }, h(Child));
      const before = storageListeners;
      const live = [];
      // The suspension ends only after the count is taken, well past the shortened wait.
      const sample = realSetTimeout(() => {
        live.push(storageListeners - before);
        release();
      }, 200);
      const seen = await scenario(['pub_testnet_slow'], (shared) =>
        h(React.Suspense, { fallback: h('i', null, '...') }, h(App, { shared })),
      );
      clearTimeout(sample);
      check('the tree rendered after the suspension', seen.text === 'loaded', seen.text);
      check('the first client was given up while the child was suspended', live[0] === 0, `listeners=${live[0]}`);
      check(
        'a second client was built for the render that committed',
        seen.constructed === 2,
        `constructed=${seen.constructed}`,
      );
      check('one client is live while mounted', seen.listeners === 1, `listeners=${seen.listeners}`);
      check('none left after the unmount', seen.leaked === 0, `leaked=${seen.leaked}`);
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
  }

  console.log('\n-- 7. A render that commits after its client was given up: the provider builds another --');
  {
    // The wait is held, and a layout effect of the child ends it: layout effects run in the commit, before the
    // provider's own effect claims the client. That is a commit landing after the 5 s, without waiting for them.
    const expiries = [];
    globalThis.setTimeout = (fn, ms, ...rest) => (ms === 5_000 ? expiries.push(fn) : realSetTimeout(fn, ms, ...rest));
    try {
      const { usePollar } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));
      const clients = [];
      let gaveUp = 0;
      const Child = () => {
        clients.push(usePollar().getClient());
        React.useLayoutEffect(() => {
          gaveUp += expiries.length;
          for (const expire of expiries.splice(0)) expire();
        }, []);
        return h('div', null, 'mounted');
      };
      const seen = await scenario(['pub_testnet_late'], (shared) =>
        h(PollarProvider, { client: { apiKey: 'pub_testnet_late', ...shared } }, h(Child)),
      );
      check('the client of the render was given up before the provider claimed it', gaveUp === 1, `gaveUp=${gaveUp}`);
      check('the provider built another', seen.constructed === 2, `constructed=${seen.constructed}`);
      check('and its children were handed that one', clients.at(-1) !== clients[0], `renders=${clients.length}`);
      check('one client is live while mounted, not the destroyed one', seen.listeners === 1, `listeners=${seen.listeners}`);
      check('the tree stayed mounted', seen.text === 'mounted', seen.text);
      check('none left after the unmount', seen.leaked === 0, `leaked=${seen.leaked}`);
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
  }

  console.log('\n-- 8. Two providers with the same config share one client, and it outlives the first to unmount --');
  {
    let setBoth;
    const Pair = ({ shared }) => {
      const [both, set] = React.useState(true);
      setBoth = set;
      return h(
        'div',
        null,
        h(PollarProvider, { client: { apiKey: 'pub_testnet_pair', ...shared } }, h('span', null, 'a')),
        both && h(PollarProvider, { client: { apiKey: 'pub_testnet_pair', ...shared } }, h('span', null, 'b')),
      );
    };
    const before = storageListeners;
    let afterOne = null;
    const sample = realSetTimeout(() => {
      setBoth(false);
      realSetTimeout(() => (afterOne = storageListeners - before), 100);
    }, 150);
    const seen = await scenario(['pub_testnet_pair'], (shared) => h(Pair, { shared }));
    clearTimeout(sample);
    check('one client for the two', seen.constructed === 1, `constructed=${seen.constructed}`);
    check('no "another client is already active" warning', seen.collisions === 0, `collisions=${seen.collisions}`);
    check('the client is still live after one of the two unmounted', afterOne === 1, `listeners=${afterOne}`);
    check('the provider left kept its tree', seen.text === 'a', seen.text);
    check('it is torn down with the last one', seen.leaked === 0, `leaked=${seen.leaked}`);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
  if (!production) {
    const again = spawnSync(process.execPath, [__filename], {
      stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'production' },
    });
    process.exit(again.status ?? 1);
  }
  process.exit(0);
})();

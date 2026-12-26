// @pollar smoke test — `PollarProvider` client lifecycle.
//
// Run with `node tests/smoke-react.cjs` after `npm run build`.
//
// `@pollar/react` is where the double-instance hazard originates. The provider
// builds the client in a `useState` initializer, and React StrictMode
// double-invokes that initializer in development: the extra client's
// constructor has already run - registering itself, attaching a cross-tab
// `storage` listener, starting a refresh loop - while React keeps only one, and
// the provider's cleanup only ever sees the one it kept. Two live clients on
// one API key share a session row and a DPoP keypair, which is the exact
// configuration every session-teardown bug in `@pollar/core` needed to bite.
//
// Rendered through jsdom + `react-dom/client`, NOT `react-test-renderer`: the
// test renderer does not enable StrictMode's double-render, so the block below
// would pass without the scenario ever happening. Verified: under jsdom the
// initializer and effects each run twice, as they do in a browser dev build.
// JSX is spelled out as `React.createElement` so this stays a plain .cjs script.

const path = require('node:path');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://x.test/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.navigator = dom.window.navigator;
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;

// Count live `storage` listeners: the client attaches one and must remove it on
// destroy, so a leaked listener means a client outlived its provider.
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

globalThis.fetch = async () => new Response(JSON.stringify({ success: true, content: {} }), { status: 200 });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const sdk = require(path.resolve(__dirname, '../packages/core/dist/index.js'));
const { PollarProvider, usePollar } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Counts the "another client is already active" warning — how a live duplicate
 *  announces itself without reaching into private state. */
function makeLogger() {
  const state = { collisions: 0 };
  const noop = () => {};
  return {
    state,
    logger: {
      debug: noop,
      info: noop,
      error: noop,
      warn: (msg) => {
        if (String(msg).includes('Another PollarClient is already active')) state.collisions++;
      },
    },
  };
}

const h = React.createElement;
/** Passed so the provider never fetches /applications/config. */
const APP_CONFIG = { branding: {}, features: {} };

function mount(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  return { root, container, element };
}
async function render(handle) {
  await act(async () => {
    handle.root.render(handle.element);
  });
  await sleep(20);
}
async function unmount(handle) {
  await act(async () => {
    handle.root.unmount();
  });
  // The provider defers `destroy()` to a macrotask so a StrictMode remount can
  // cancel it; wait past that.
  await sleep(30);
  handle.container.remove();
}

(async () => {
  console.log('── 0. StrictMode really double-invokes here (positive control) ─');
  {
    // Without this the blocks below could pass because the scenario never runs.
    let inits = 0;
    function Probe() {
      React.useState(() => (inits++, {}));
      return null;
    }
    const handle = mount(h(React.StrictMode, null, h(Probe)));
    await render(handle);
    check('the useState initializer runs twice under StrictMode', inits === 2, `inits=${inits}`);
    await unmount(handle);
  }

  console.log('\n── 1. StrictMode leaves exactly ONE live client ───────────────');
  {
    // Shaped like real usage: the config is an INLINE literal inside a
    // component StrictMode also double-renders, not an object hoisted out of
    // the render. Hoisting it would hand both passes the same object for a
    // reason the SDK does not control, and this would then pass without
    // exercising what consumers actually write.
    const { state, logger } = makeLogger();
    let appRenders = 0;
    function App() {
      appRenders++;
      return h(
        PollarProvider,
        { client: { apiKey: 'pk_react_strict', baseUrl: 'https://x.test', logger }, appConfig: APP_CONFIG },
        null,
      );
    }
    const handle = mount(h(React.StrictMode, null, h(App)));
    await render(handle);
    check('the surrounding component really double-rendered', appRenders === 2, `renders=${appRenders}`);
    check('  no orphaned second client under StrictMode', state.collisions === 0, `collisions=${state.collisions}`);
    await unmount(handle);

    // The orphan used to outlive the provider entirely: a later mount on the
    // same API key would collide with it.
    state.collisions = 0;
    const after = mount(
      h(
        PollarProvider,
        { client: { apiKey: 'pk_react_strict', baseUrl: 'https://x.test', logger }, appConfig: APP_CONFIG },
        null,
      ),
    );
    await render(after);
    check('  nothing from the StrictMode mount outlived it', state.collisions === 0, `collisions=${state.collisions}`);
    await unmount(after);
  }

  console.log('\n── 2. The provider tears down the client it built ────────────');
  {
    const { state, logger } = makeLogger();
    const cfg = { apiKey: 'pk_react_owned', baseUrl: 'https://x.test', logger };
    const first = mount(h(PollarProvider, { client: cfg, appConfig: APP_CONFIG }, null));
    await render(first);
    await unmount(first);
    // A client that outlived its provider would collide with the next mount.
    const second = mount(h(PollarProvider, { client: cfg, appConfig: APP_CONFIG }, null));
    await render(second);
    check('unmount destroys the provider-built client', state.collisions === 0, `collisions=${state.collisions}`);
    await unmount(second);
  }

  console.log('\n── 3. A consumer-passed client survives unmount ──────────────');
  {
    // The provider must not destroy a client it does not own: a module
    // singleton reused across route changes is the documented pattern, and
    // destroying it would silently stop its refresh loop.
    const { logger } = makeLogger();
    const client = new sdk.PollarClient({ apiKey: 'pk_react_passed', baseUrl: 'https://x.test', logger });
    await client.ready();
    const handle = mount(h(PollarProvider, { client, appConfig: APP_CONFIG }, null));
    await render(handle);
    await unmount(handle);
    let alive = false;
    try {
      await client.ready();
      alive = client.getAuthState().step === 'idle';
    } catch {
      alive = false;
    }
    check('a client passed in is left alive after unmount', alive);
    client.destroy();
  }

  console.log('\n── 4. Mount/unmount cycles leave no listeners behind ─────────');
  {
    const { logger } = makeLogger();
    const before = storageListeners;
    for (let i = 0; i < 5; i++) {
      const handle = mount(
        h(
          PollarProvider,
          { client: { apiKey: 'pk_react_cycles', baseUrl: 'https://x.test', logger }, appConfig: APP_CONFIG },
          null,
        ),
      );
      await render(handle);
      await unmount(handle);
    }
    check(
      '5 mount/unmount cycles leave no `storage` listeners',
      storageListeners === before,
      `now=${storageListeners}, was=${before}`,
    );
  }

  console.log('\n── 5. A client from a SECOND copy of core is recognised ──────');
  {
    // The failure this guards: a package that pulls its own @pollar/core (a
    // `dependencies` entry instead of a peer, an exact pin that disagrees, a
    // bundler that does not dedupe) hands the provider an instance built by a
    // DIFFERENT class object. `instanceof` answers false, the provider decides
    // it was given a config, and spreads a live client into
    // `new PollarClient({...})`. Loading the bundle a second time from a copied
    // path is exactly that situation - Node caches by resolved path, so this is
    // a genuinely separate module instance, not the same one twice.
    const fs = require('node:fs');
    // Copied NEXT TO the original, not into a temp dir: the bundle resolves its
    // own dependencies relative to its own path, so it has to sit inside the
    // workspace to find node_modules.
    const original = path.resolve(__dirname, '../packages/core/dist/index.js');
    const copied = path.resolve(__dirname, '../packages/core/dist/__second-copy-under-test.cjs');
    fs.copyFileSync(original, copied);
    let otherCore;
    try {
      otherCore = require(copied);
    } finally {
      // The module is loaded and cached; the file on disk is no longer needed.
      fs.rmSync(copied, { force: true });
    }

    check('the second copy really is a separate module', otherCore.PollarClient !== sdk.PollarClient);

    const { logger } = makeLogger();
    const foreign = new otherCore.PollarClient({ apiKey: 'pk_react_foreign', baseUrl: 'https://x.test', logger });
    await foreign.ready();
    check('  instanceof across copies is false (the trap)', !(foreign instanceof sdk.PollarClient));
    check('  isPollarClient sees through it', sdk.isPollarClient(foreign) === true);
    check('  and a plain config is still not a client', sdk.isPollarClient({ apiKey: 'x' }) === false);

    // The provider must treat it as a ready client: adopt it, and leave it
    // alive on unmount because it is not the provider's to destroy.
    // Measure by `storage` listeners, not by liveness or by log lines. When the
    // provider mistakes a client for a config it spreads it into
    // `new PollarClient({...})`; the spread carries `apiKey` so the original
    // stays alive (liveness passes either way), and it does NOT carry `logger`
    // so the new client logs to the console instead of our spy (a log counter
    // passes either way too). A new client always attaches its own cross-tab
    // listener to the one shared jsdom window, whichever copy of core built it.
    const listenersBefore = storageListeners;
    const handle = mount(h(PollarProvider, { client: foreign, appConfig: APP_CONFIG }, null));
    await render(handle);
    check(
      '  the provider adopts it, building nothing',
      storageListeners === listenersBefore,
      `listeners ${listenersBefore} -> ${storageListeners}`,
    );
    await unmount(handle);
    let alive = false;
    try {
      await foreign.ready();
      alive = foreign.getAuthState().step === 'idle';
    } catch {
      alive = false;
    }
    check("  and leaves it alive, since it is not the provider's to destroy", alive);
    foreign.destroy();
  }

  console.log('\n── 6. A provisioning wallet reaches the consumer when it lands ─');
  {
    // The regression this guards: `sessionsEqual` decides whether an auth-state
    // emission reaches React, and CREATING -> READY changes no other field on
    // the session. Leaving `provisioning` out of that comparison swallows the
    // one emission that says the wait is over, and every UI built on it stays
    // frozen on "preparing" forever.
    const apiKey = 'pk_react_provisioning';
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(apiKey));
    const apiKeyHash = Array.from(new Uint8Array(digest).slice(0, 16))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const address = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
    localStorage.setItem(
      `pollar:${apiKeyHash}:session`,
      JSON.stringify({
        clientSessionId: 'cs-prov',
        userId: 'u',
        status: 'CONSUMED',
        token: { accessToken: 'AT', refreshToken: 'RT', expiresAt: Math.floor(Date.now() / 1000) + 600 },
        user: { ready: true },
        wallet: { type: 'internal', address, provisioning: 'CREATING' },
      }),
    );

    const prevFetch = globalThis.fetch;
    let reported = 'CREATING';
    globalThis.fetch = async (req) => {
      const url = typeof req === 'string' ? req : req.url;
      if (url.includes('/wallet/state')) {
        return new Response(
          JSON.stringify({
            success: true,
            code: 'SDK_WALLET_STATE',
            content: { address, chain: 'STELLAR', provisioning: reported, existsOnStellar: reported === 'READY' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, content: {} }), { status: 200 });
    };

    const seen = [];
    function Consumer() {
      const { wallet } = usePollar();
      seen.push(wallet?.provisioning ?? null);
      return null;
    }
    const handle = mount(
      h(PollarProvider, { client: { apiKey, baseUrl: 'https://x.test' }, appConfig: APP_CONFIG }, h(Consumer)),
    );
    // Not the shared `render()`: its trailing settle sits outside act(), and
    // this is the only block whose provider has a session to restore, so the
    // restore + resume updates would land there and warn.
    await act(async () => {
      handle.root.render(handle.element);
    });
    await act(async () => {
      await sleep(50);
    });
    check('the consumer sees the wallet mid-provisioning', seen.includes('CREATING'), seen);

    // The account lands; the client's watch is what notices.
    reported = 'READY';
    const deadline = Date.now() + 6000;
    while (!seen.includes('READY') && Date.now() < deadline) {
      await act(async () => {
        await sleep(200);
      });
    }
    check('  and sees READY once it lands', seen.includes('READY'), seen);

    await unmount(handle);
    globalThis.fetch = prevFetch;
    localStorage.removeItem(`pollar:${apiKeyHash}:session`);
  }

  console.log('\n── 7. The not-ready banner follows the chain the button shows ─');
  {
    // The regression this guards: the wallet button renders the address of the
    // app's FIRST configured chain, but the readiness notice beside it is about
    // the STELLAR account. Pinning the notice to Stellar tells a Solana-first
    // app's user that "your wallet is still being prepared" next to a Solana
    // address that sends and receives perfectly well.
    const { walletNotReadyReason, WalletButton } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));
    const creating = { custody: 'internal', address: 'G...', provisioning: 'CREATING' };
    check('unit: STELLAR + CREATING has a reason', typeof walletNotReadyReason(creating, 'STELLAR') === 'string');
    check('unit: SOLANA has none', walletNotReadyReason(creating, 'SOLANA') === null);
    // `/config` decides the chain order and is still in flight on a cold start.
    // Guessing STELLAR there is the same wrong answer, just earlier.
    check('unit: an unknown chain has none', walletNotReadyReason(creating, null) === null);
    check('unit: a READY wallet has none', walletNotReadyReason({ ...creating, provisioning: 'READY' }, 'STELLAR') === null);
    // A wallet its app has not funded did not fail: signing in again is not what it waits for.
    const failed = { ...creating, provisioning: 'FAILED' };
    check('unit: a FAILED wallet offers to sign in again', /Sign in again/.test(walletNotReadyReason(failed, 'STELLAR')));
    const unfundedReason = walletNotReadyReason({ ...failed, unfunded: true }, 'STELLAR');
    check('unit: an unfunded wallet waits for the app', /waiting for the app to activate it/.test(unfundedReason));
    check('unit: and does not offer to sign in again', !/Sign in again/.test(unfundedReason));
    check(
      'unit: in the language asked',
      /esperando a que la app/.test(walletNotReadyReason({ ...failed, unfunded: true }, 'STELLAR', 'es')),
    );
    check(
      'unit: an unfunded wallet blocks nothing off Stellar',
      walletNotReadyReason({ ...failed, unfunded: true }, 'SOLANA') === null,
    );

    const STELLAR_ADDR = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
    const SOLANA_ADDR = '11111111111111111111111111111111';
    const NOTICE = '.pollar-wallet-dropdown-notice';

    // One mount per chain order, same session both times: only the app's
    // configured order differs, so the banner is the only thing that can move.
    async function bannerFor(chains, apiKey) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(apiKey));
      const apiKeyHash = Array.from(new Uint8Array(digest).slice(0, 16))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const wallets = [
        { type: 'internal', address: STELLAR_ADDR, chain: 'STELLAR', provisioning: 'CREATING' },
        { type: 'internal', address: SOLANA_ADDR, chain: 'SOLANA' },
      ];
      localStorage.setItem(
        `pollar:${apiKeyHash}:session`,
        JSON.stringify({
          clientSessionId: `cs-${chains[0]}`,
          userId: 'u',
          status: 'CONSUMED',
          token: { accessToken: 'AT', refreshToken: 'RT', expiresAt: Math.floor(Date.now() / 1000) + 600 },
          user: { ready: true },
          wallet: wallets[0],
          wallets,
        }),
      );
      const handle = mount(
        h(
          PollarProvider,
          {
            client: { apiKey, baseUrl: 'https://x.test' },
            // Passing appConfig makes configStatus 'ready' synchronously, so
            // useChains has the order on the first paint.
            appConfig: { branding: {}, features: {}, application: { chains } },
          },
          h(WalletButton),
        ),
      );
      await act(async () => {
        handle.root.render(handle.element);
      });
      await act(async () => {
        await sleep(50);
      });
      const btn = handle.container.querySelector('.pollar-wallet-btn');
      if (btn) {
        await act(async () => {
          btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
        });
      }
      const notice = handle.container.querySelector(NOTICE);
      const text = notice ? notice.textContent : null;
      await unmount(handle);
      localStorage.removeItem(`pollar:${apiKeyHash}:session`);
      return { text, hadButton: !!btn };
    }

    const prevFetch = globalThis.fetch;
    globalThis.fetch = async (req) => {
      const url = typeof req === 'string' ? req : req.url;
      if (url.includes('/wallet/state')) {
        return new Response(
          JSON.stringify({
            success: true,
            content: { address: STELLAR_ADDR, chain: 'STELLAR', provisioning: 'CREATING', existsOnStellar: false },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, content: {} }), { status: 200 });
    };

    const stellarFirst = await bannerFor(['STELLAR', 'SOLANA'], 'pk_react_chain_stellar');
    check('the dropdown really rendered (positive control)', stellarFirst.hadButton);
    check('Stellar-first: the dropdown warns about the account being created', !!stellarFirst.text, stellarFirst);

    const solanaFirst = await bannerFor(['SOLANA', 'STELLAR'], 'pk_react_chain_solana');
    check('Solana-first: the same session shows NO Stellar warning', solanaFirst.text === null, solanaFirst);

    globalThis.fetch = prevFetch;
  }

  console.log('\n── 8. A USER_CHOICE app lets the user pick the custody ───────');
  {
    const { WalletButtonTemplate } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));
    const picks = [];
    const noop = () => {};
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const props = {
      walletAddress: '',
      signedIn: true,
      open: true,
      custodyChoice: true,
      onCreateWallet: (custody) => picks.push(custody ?? 'none'),
      accentColor: '#000',
      wrapperRef: { current: null },
      onToggleOpen: noop,
      onCreateAccount: noop,
      onCopy: noop,
      onWalletBalance: noop,
      onTxHistory: noop,
      onSend: noop,
      onReceive: noop,
      onSessions: noop,
      onKyc: noop,
      onRamp: noop,
      onDistributionRules: noop,
      onLogout: noop,
      onLogin: noop,
    };
    await act(async () => root.render(React.createElement(WalletButtonTemplate, props)));
    const buttonNamed = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
    check(
      'both custodies are offered',
      !!buttonNamed('Create co-signed wallet') && !!buttonNamed('Create self-custody wallet'),
    );
    await act(async () => buttonNamed('Create co-signed wallet').click());
    check('co-signed is created at once with its custody', picks.join(',') === 'COSIGNED', picks);

    await act(async () => buttonNamed('Create self-custody wallet').click());
    check('self-custody first shows its risks', /nobody can recover the wallet/.test(container.textContent));
    const create = buttonNamed('Create self-custody wallet');
    check('it cannot be created before the risks are accepted', create.disabled === true);
    await act(async () => container.querySelector('input[type=checkbox]').click());
    check('accepting the risks enables it', buttonNamed('Create self-custody wallet').disabled === false);
    await act(async () => buttonNamed('Create self-custody wallet').click());
    check('self-custody is created with its custody', picks.join(',') === 'COSIGNED,SELF_CUSTODY', picks);

    await act(async () => root.render(React.createElement(WalletButtonTemplate, { ...props, custodyChoice: false })));
    await act(async () => buttonNamed('Create wallet').click());
    check('an app that fixes the custody names none', picks[picks.length - 1] === 'none', picks);
    await act(async () => root.unmount());
    container.remove();
  }

  console.log('\n-- 9. The recovery modal says why a wallet is locked and guards the export --');
  {
    const { RecoveryModalTemplate, ReceiveModalTemplate } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));
    const noop = () => {};
    const state = {
      required: true,
      configured: false,
      subOrgId: 'sub-1',
      endUserId: 'tk-user',
      walletId: 'w-1',
      authProxyConfigId: 'cfg',
      email: { address: 'user@x.test', verified: false },
      passkeys: [],
      devices: [{ apiKeyId: 'k0', name: 'phone', publicKey: '02' + 'ab'.repeat(32), createdAt: '' }],
    };
    const devices = {
      subOrgId: 'sub-1',
      endUserId: 'tk-user',
      custody: 'SELF_CUSTODY',
      quorumState: 'VERIFIED',
      devices: [
        {
          id: 'd0',
          publicKey: '02' + 'ab'.repeat(32),
          tkApiKeyId: 'k0',
          label: 'phone',
          enrolledVia: 'ONBOARDING',
          lastSeenAt: null,
          createdAt: '',
        },
      ],
      enrollments: [{ id: 'e1', publicKey: '03' + 'cd'.repeat(32), label: 'Laptop', expiresAt: '' }],
    };
    const exported = [];
    const base = {
      theme: 'light',
      accentColor: '#000',
      state,
      devices,
      thisDeviceKey: '02' + 'ab'.repeat(32),
      thisDeviceEnrolled: true,
      passkeyAvailable: true,
      view: 'overview',
      busy: null,
      error: null,
      notice: null,
      emailDraft: '',
      codeSent: false,
      phrase: null,
      onView: noop,
      onEmailDraft: noop,
      onAddPasskey: noop,
      onRemovePasskey: noop,
      onSendEmailCode: noop,
      onConfirmEmail: noop,
      onApproveDevice: noop,
      onRejectDevice: noop,
      onRequestEnrollment: noop,
      onRecoverWithPasskey: noop,
      onSendRecoveryCode: noop,
      onRecoverWithCode: noop,
      onExport: () => exported.push(1),
      onClose: noop,
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const render = (props) => act(async () => root.render(React.createElement(RecoveryModalTemplate, { ...base, ...props })));
    const text = () => container.textContent;
    const buttonNamed = (name) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === name);

    await render({});
    check(
      'a locked wallet says it is locked and why',
      /locked until you add a way to recover it/.test(text()) && /nobody can get them back/.test(text()),
    );
    check(
      'a device asking to join can be approved or rejected',
      !!buttonNamed('Approve') && !!buttonNamed('Reject') && /Laptop wants to join/.test(text()),
    );

    await render({ selfCustodyRisks: true });
    check(
      'a fixed self-custody app shows the risks before any setup',
      /only your device can sign/.test(text()) && !buttonNamed('Approve') && !buttonNamed('Add a passkey'),
    );
    await act(async () => buttonNamed('I understand and accept these risks').click());
    check('accepting the risks opens the recovery methods', !!buttonNamed('Add a passkey'));

    await render({
      thisDeviceEnrolled: false,
      state: {
        ...state,
        passkeys: [{ authenticatorId: 'p', credentialId: 'c', name: 'pk', createdAt: '' }],
        email: { address: 'user@x.test', verified: true },
      },
    });
    check(
      'a device outside the wallet is told so and offered every way back in',
      /isn.t part of your wallet yet/.test(text()) &&
        !!buttonNamed('Use a passkey') &&
        !!buttonNamed('Ask another device to add this one') &&
        /Email a code to user@x.test/.test(text()),
    );

    await render({ view: 'export' });
    check('the export stays off until the risk is acknowledged', buttonNamed('Show recovery phrase').disabled === true);
    await act(async () => container.querySelector('input[type=checkbox]').click());
    check('acknowledging the risk enables it', buttonNamed('Show recovery phrase').disabled === false);
    await act(async () => buttonNamed('Show recovery phrase').click());
    check('the export runs once asked', exported.length === 1);
    await render({ view: 'export', phrase: 'abandon abandon about' });
    check(
      'the phrase is shown with its warning',
      /abandon abandon about/.test(text()) && /controls every account/.test(text()),
    );

    await act(async () =>
      root.render(
        React.createElement(ReceiveModalTemplate, {
          theme: 'light',
          accentColor: '#000',
          walletAddress: 'GABC',
          selectedChain: 'STELLAR',
          copied: false,
          recoveryLocked: true,
          onSetupRecovery: noop,
          onCopy: noop,
          onClose: noop,
        }),
      ),
    );
    check(
      'a locked wallet does not show its address to receive',
      !text().includes('GABC') && /Set up a way to recover this wallet/.test(text()),
    );
    await act(async () => root.unmount());
    container.remove();
  }

  console.log('\n-- 10. A custodial wallet moves to the device only on purpose --');
  {
    const { CustodyMigrationModalTemplate } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));
    const moved = [];
    const base = {
      theme: 'light',
      accentColor: '#000',
      state: {
        required: true,
        toCustody: null,
        choice: true,
        wallets: [
          {
            chain: 'STELLAR',
            address: 'GABCDEFGH',
            required: true,
            status: 'NONE',
            addressChanges: false,
            newAddress: null,
            error: null,
          },
          {
            chain: 'SOLANA',
            address: 'So1anaABCDEF',
            required: true,
            status: 'NONE',
            addressChanges: true,
            newAddress: null,
            error: null,
          },
        ],
      },
      busy: false,
      error: null,
      blockedReasons: null,
      onMove: (custody) => moved.push(custody ?? 'app'),
      onLater: () => {},
      onLogout: () => {},
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const buttonNamed = (name) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
    await act(async () => root.render(React.createElement(CustodyMigrationModalTemplate, base)));
    check(
      'a wallet whose address changes says so before it moves',
      /Your Solana address changes/.test(container.textContent) && /Same address/.test(container.textContent),
    );
    check('with the choice left to the user, nothing moves before a pick', buttonNamed('Move my wallets').disabled === true);
    await act(async () => container.querySelectorAll('input[type=radio]')[1].click());
    check(
      'self-custody waits for the risks to be accepted',
      buttonNamed('Move my wallets').disabled === true && /only your device can sign/.test(container.textContent),
    );
    await act(async () => container.querySelector('input[type=checkbox]').click());
    await act(async () => buttonNamed('Move my wallets').click());
    check('the pick is what moves', moved[0] === 'SELF_CUSTODY');
    await act(async () =>
      root.render(React.createElement(CustodyMigrationModalTemplate, { ...base, blockedReasons: ['1 open ramp order(s)'] })),
    );
    check(
      'a blocked wallet names what holds it back and lets the user carry on',
      /1 open ramp order/.test(container.textContent) && !!buttonNamed('Continue for now'),
    );
    await act(async () => root.unmount());
    container.remove();
  }

  console.log(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});

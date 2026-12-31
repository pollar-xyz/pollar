// @pollar smoke test - a Pollar modal behaves as one for the keyboard.
//
// Run with `node tests/smoke-modal-keyboard.cjs` after `npm run build`.
//
// Every modal sits on `<PollarOverlay>`: focus moves into it and comes back to
// where it was, Tab stays inside, Escape closes it when the backdrop would, the
// page behind does not scroll, and with a prompt over a modal only the prompt
// answers. A modal that crashes is closed after the render, once.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://x.test/',
  pretendToBeVisual: true,
});
const { window } = dom;
globalThis.window = window;
for (const key of ['document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent']) {
  globalThis[key] = window[key];
}
globalThis.fetch = async () => new Response(JSON.stringify({ success: true, content: {} }), { status: 200 });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { PollarProvider, usePollar } = require(path.resolve(__dirname, '../packages/react/dist/index.js'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const h = React.createElement;
const noop = () => {};
const logger = { debug: noop, info: noop, warn: noop, error: noop };
/** A key pressed on whatever holds focus, as a browser sends it; true when something handled it. */
const press = async (key, init = {}) => {
  let handled = false;
  await act(async () => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(event);
    handled = event.defaultPrevented;
    await sleep(10);
  });
  return handled;
};
const overlays = () => [...document.querySelectorAll('.pollar-overlay')];

const page = {};
function Page() {
  Object.assign(page, usePollar());
  return h('button', { type: 'button', id: 'page-button' }, 'Open');
}

(async () => {
  // A signed-in user: the modals below belong to a session.
  const apiKey = 'pk_modal_keyboard';
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(apiKey));
  const apiKeyHash = Array.from(new Uint8Array(digest).slice(0, 16))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  localStorage.setItem(
    `pollar:${apiKeyHash}:session`,
    JSON.stringify({
      clientSessionId: 'cs-modal-keyboard',
      userId: 'u',
      status: 'CONSUMED',
      token: { accessToken: 'AT', refreshToken: 'RT', expiresAt: Math.floor(Date.now() / 1000) + 600 },
      user: { ready: true },
      wallet: { type: 'internal', address: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF', provisioning: 'READY' },
    }),
  );

  const root = createRoot(document.getElementById('root'));
  await act(async () => {
    root.render(
      h(
        PollarProvider,
        { client: { apiKey, baseUrl: 'https://x.test', logger }, appConfig: { branding: {}, features: {} } },
        h(Page),
      ),
    );
    await sleep(50);
  });

  // --- One modal: focus, Tab, scroll, Escape ---
  const pageButton = document.getElementById('page-button');
  pageButton.focus();
  document.body.style.overflow = 'scroll';
  await act(async () => {
    page.openWalletBalanceModal();
    await sleep(30);
  });
  assert.equal(overlays().length, 1, 'the modal is open');
  const overlay = overlays()[0];
  assert.ok(overlay.contains(document.activeElement), 'focus moved into the modal');
  assert.equal(document.body.style.overflow, 'hidden', 'the page behind does not scroll');

  const focusable = [...overlay.querySelectorAll('button:not([disabled]), a[href], input:not([disabled])')];
  assert.ok(focusable.length >= 2, 'the modal has controls to move between');
  const [first] = focusable;
  const last = focusable[focusable.length - 1];
  last.focus();
  assert.equal(await press('Tab'), true, 'Tab on the last control is taken');
  assert.equal(document.activeElement, first, 'and goes to the first one');
  assert.equal(await press('Tab', { shiftKey: true }), true, 'Shift+Tab on the first control is taken');
  assert.equal(document.activeElement, last, 'and goes to the last one');
  first.focus();
  assert.equal(await press('Tab'), false, 'Tab between two controls is left to the browser');

  assert.equal(await press('Escape'), true);
  assert.equal(overlays().length, 0, 'Escape closes the modal');
  assert.equal(document.body.style.overflow, 'scroll', 'the page gets its own scroll back, as it had it');
  assert.equal(document.activeElement, pageButton, 'focus is back where it was');
  document.body.style.overflow = '';

  // --- A prompt over a modal: only the prompt answers, and a prompt has no Escape ---
  await act(async () => {
    page.openWalletBalanceModal();
    await sleep(30);
  });
  let answer;
  await act(async () => {
    void page
      .getClient()
      ._askUser({ kind: 'sign', network: 'STELLAR', operation: 'payment' })
      .then((a) => (answer = a));
    await sleep(30);
  });
  assert.equal(overlays().length, 2, 'the signature prompt is over the modal');
  const prompt = overlays()[1];
  assert.ok(prompt.querySelector('.pollar-cosign-modal'), 'the top overlay is the prompt');
  assert.ok(prompt.contains(document.activeElement), 'focus is on the prompt');
  await press('Escape');
  assert.equal(overlays().length, 2, 'Escape answers no signature and closes nothing under the prompt');
  assert.equal(answer, undefined);
  assert.equal(document.body.style.overflow, 'hidden');

  // Its own close asks first, then declines.
  await act(async () => {
    prompt.querySelector('.pollar-modal-close').click();
    await sleep(10);
  });
  await act(async () => {
    prompt.querySelector('.pollar-cosign-text-btn').click();
    await sleep(30);
  });
  assert.equal(answer?.ok, false, 'the prompt was declined by its button');
  assert.equal(overlays().length, 1, 'the modal under it is still open');
  assert.equal(document.body.style.overflow, 'hidden', 'and still holds the scroll');
  assert.ok(overlays()[0].contains(document.activeElement), 'focus is back in it');
  await press('Escape');
  assert.equal(overlays().length, 0, 'now Escape closes it');
  assert.equal(document.body.style.overflow, '');

  await act(async () => root.unmount());

  // --- A modal that crashes is closed after the render, once ---
  function load(relativePath) {
    const filename = path.resolve(__dirname, '..', relativePath);
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const scope = { exports: {}, setTimeout, clearTimeout, console, __POLLAR_VERSION__: 'test' };
    scope.require = (id) => {
      // Only the boundary is exercised: React Native's own components are never rendered.
      if (id === 'react-native') return { StyleSheet: { create: (styles) => styles }, Platform: { OS: 'ios' } };
      if (!id.startsWith('.')) return require(id);
      if (id.endsWith('constants') || id.endsWith('language-context')) return {};
      const base = path.resolve(path.dirname(filename), id);
      return load(path.relative(path.resolve(__dirname, '..'), fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`));
    };
    vm.runInNewContext(output, scope);
    return scope.exports;
  }
  for (const pkg of ['react', 'react-native']) {
    const { ModalErrorBoundary, setModalErrorLogger } = load(`packages/${pkg}/src/components/commons.tsx`);
    setModalErrorLogger?.(logger);
    const complaints = [];
    const realError = console.error;
    console.error = (...args) => complaints.push(args.map(String).join(' '));
    let closes = 0;
    const Crash = () => {
      throw new Error('boom');
    };
    function Host() {
      const [open, setOpen] = React.useState(true);
      const close = () => {
        closes++;
        setOpen(false);
      };
      return open ? h(ModalErrorBoundary, { onClose: close }, h(Crash)) : h('p', { id: 'closed' }, 'closed');
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const crashRoot = createRoot(container);
    try {
      await act(async () => {
        crashRoot.render(h(Host));
        await sleep(10);
      });
    } finally {
      console.error = realError;
    }
    assert.equal(closes, 1, `${pkg}: the crashed modal is closed once`);
    assert.ok(container.querySelector('#closed'), `${pkg}: and the host renders on`);
    assert.ok(
      !complaints.some((line) => /Cannot update a component/.test(line)),
      `${pkg}: closing does not set state during a render`,
    );
    await act(async () => crashRoot.unmount());
    container.remove();
  }

  console.log(
    'Modal keyboard: focus in and back, Tab kept inside, scroll held and restored, Escape on the top modal only, never on a prompt, and a crashed modal closed once after the render passed',
  );
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

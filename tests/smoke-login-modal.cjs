// @pollar smoke test - the login modal of @pollar/react when sdk-api refuses an
// email code: the boxes are emptied and the reason reads in the modal's
// language, for a wrong code, an expired one and an address locked after too
// many wrong codes. A failure with no backend code reads in that language too.
//
// Run with `node tests/smoke-login-modal.cjs` after `npm run build`.
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<html><body></body></html>', { url: 'https://demo.test/' });
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'Element',
  'Node',
  'Event',
  'localStorage',
  'sessionStorage',
])
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// sdk-api's answers to the email login. `refusal` is what the next code check gets.
let refusal = null;
globalThis.fetch = async (request) => {
  const path = new URL(request.url).pathname;
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (path.endsWith('/auth/session')) return json({ success: true, content: { clientSessionId: 'cs_login_modal' } });
  if (path.endsWith('/auth/email')) return json({ success: true, content: {} });
  if (path.endsWith('/auth/email/verify-code')) {
    return json({ code: refusal, success: false }, refusal === 'EMAIL_CODE_LOCKED' ? 429 : 400);
  }
  if (path.endsWith('/auth/wallet/challenge')) return json({ code: 'INTERNAL_SERVER_ERROR', success: false }, 500);
  return json({ success: true, content: {} });
};

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { PollarClient } = require('../packages/core/dist/index.js');
const { PollarProvider, usePollar } = require('../packages/react/dist/index.js');
const h = React.createElement;

const TEXTS = {
  en: {
    INVALID_EMAIL_CODE: /That code isn't right/,
    EMAIL_CODE_EXPIRED: /This code expired/,
    EMAIL_CODE_LOCKED: /Too many wrong codes\. Wait 15 minutes/,
  },
  es: {
    INVALID_EMAIL_CODE: /Ese código no es correcto/,
    EMAIL_CODE_EXPIRED: /Este código venció/,
    EMAIL_CODE_LOCKED: /Demasiados códigos incorrectos\. Espera 15 minutos/,
  },
  pt: {
    INVALID_EMAIL_CODE: /Esse código não está certo/,
    EMAIL_CODE_EXPIRED: /Este código expirou/,
    EMAIL_CODE_LOCKED: /Muitos códigos incorretos\. Aguarde 15 minutos/,
  },
};

const settle = (ms = 30) => act(async () => new Promise((r) => setTimeout(r, ms)));
const boxes = () => [...document.querySelectorAll('.pollar-code-inputs input')];

/** Type into a controlled input the way a browser does: through the element's own setter, then an input event. */
async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

async function mounted(locale) {
  const client = new PollarClient({
    apiKey: `pub_testnet_login_modal_${locale}`,
    baseUrl: 'https://api.test',
    logLevel: 'silent',
    locale,
  });
  let ctx;
  const Host = () => {
    ctx = usePollar();
    return null;
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      h(
        PollarProvider,
        {
          client,
          appConfig: {
            application: { name: 'Fixture', network: 'testnet', chains: ['STELLAR'] },
            styles: { emailEnabled: true },
          },
        },
        h(Host),
      ),
    );
  });
  await settle();
  await act(async () => ctx.openLoginModal());
  await settle();
  return {
    client,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
      client.destroy();
    },
  };
}

(async () => {
  for (const locale of ['en', 'es', 'pt']) {
    const { client, unmount } = await mounted(locale);
    await act(async () => client.login({ provider: 'email', email: 'user@fixture.invalid' }));
    await settle(60);
    assert.equal(client.getAuthState().step, 'entering_code', locale);
    assert.equal(boxes().length, 6, 'the six code boxes are shown');

    for (const code of ['INVALID_EMAIL_CODE', 'EMAIL_CODE_EXPIRED', 'EMAIL_CODE_LOCKED']) {
      refusal = code;
      // Five digits stay in the boxes; the sixth submits the code.
      for (const [i, digit] of ['4', '8', '2', '9', '1'].entries()) await type(boxes()[i], digit);
      assert.equal(boxes()[4].value, '1', 'the boxes hold what was typed');
      await type(boxes()[5], '3');
      await settle(60);

      const state = client.getAuthState();
      assert.equal(state.step, 'error', `${locale} ${code}`);
      assert.equal(state.code, code);
      assert.equal(boxes().length, 6, `${locale} ${code}: the code boxes stay`);
      assert.deepEqual(
        boxes().map((box) => box.value),
        ['', '', '', '', '', ''],
        `${locale} ${code}: the refused code is cleared`,
      );
      assert.match(document.body.textContent, TEXTS[locale][code], `${locale} ${code}: the reason is shown`);
    }
    await unmount();
  }

  // A failure the backend gave no known code for: English keeps the flow's
  // message, the other languages get the text of the failure's kind.
  for (const [locale, text] of [
    ['en', /Failed to obtain a valid wallet challenge/],
    ['es', /No pudimos verificar la billetera/],
    ['pt', /Não conseguimos verificar a carteira/],
  ]) {
    const { client, unmount } = await mounted(locale);
    const adapter = {
      type: 'freighter',
      chain: 'STELLAR',
      meta: { label: 'Probe' },
      isAvailable: async () => true,
      connect: async () => ({ address: 'GBQ4ZKD7HMTNQOSWJRB7VP5PAKAQFGFUIGTDN2S4OOFE36QPLXZ2SRAN' }),
      signTransaction: async () => ({ signedTxXdr: '' }),
      disconnect: async () => {},
    };
    client._walletAdapters.set('freighter', adapter);
    await act(async () => client.login({ provider: 'freighter' }));
    await settle(80);
    assert.equal(client.getAuthState().errorCode, 'WALLET_AUTH_FAILED', locale);
    assert.match(document.body.textContent, text, `${locale}: a failure with no backend code`);
    await unmount();
  }

  console.log('Login modal: a refused email code clears the boxes and says why, in en, es and pt');
  process.exit(0);
})().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});

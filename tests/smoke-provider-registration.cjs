// The web provider registration modal against a mocked client: registering states the
// fields the consent screen listed, and a list that changed is shown again before a new consent.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.invalid/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
// Node 20, the floor CI runs on, has no global navigator; react-dom reads it on load.
globalThis.navigator = dom.window.navigator;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = require('react-dom/client');
const core = require('../packages/core/dist/index.js');

function load(relativePath, overrides = {}) {
  const filename = path.resolve(relativePath);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const scope = { exports: {}, setTimeout, clearTimeout, globalThis };
  scope.require = (id) => {
    if (id in overrides) return overrides[id];
    if (id.endsWith('.css')) return {};
    if (!id.startsWith('.')) return require(id);
    const base = path.resolve(path.dirname(filename), id);
    return load(fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`, overrides);
  };
  vm.runInNewContext(output, scope);
  return scope.exports;
}

let client;
const pollarContext = { getClient: () => client, styles: {} };
const { ProviderRegistrationModal } = load(
  'packages/react/src/components/provider-registration-modal/ProviderRegistrationModal.tsx',
  {
    '@pollar/core': core,
    '../../context': { usePollar: () => pollarContext },
    '../../language': { useModalLanguage: () => 'en' },
    '../commons': { PollarModalFooter: () => null },
    '../modal-theme': { modalChrome: () => ({}), buildModalCssVars: () => ({}) },
    '../ModalFrame': { ModalFrame: ({ children }) => children },
    '../StepBackButton': { StepBackButton: () => null },
    '../requirement-form-modal/RequirementFormModal': { RequirementFormModal: () => null },
  },
);

async function mount(props, mockClient) {
  client = mockClient;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await React.act(async () => root.render(React.createElement(ProviderRegistrationModal, { onClose() {}, ...props })));
  return { container, unmount: () => React.act(async () => root.unmount()) };
}

async function consentAndRegister(container) {
  const checkbox = container.querySelector('input[type="checkbox"]');
  if (!checkbox.checked) await React.act(async () => checkbox.click());
  await React.act(async () => {
    container.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
}

(async () => {
  // A route: the registration carries the list the user was shown.
  const sent = [];
  let registered = 0;
  let lists = [
    ['full_name', 'email'],
    ['full_name', 'email', 'phone'],
  ];
  let refuse = true;
  let view = await mount(
    { corridorId: 'corridor-a', onRegistered: () => registered++ },
    {
      getProviderRegistration: async () => ({ status: 'none', ready: true, fields: lists.shift() }),
      submitProviderRegistration: async (...args) => {
        sent.push(args);
        if (refuse) {
          refuse = false;
          throw new core.PollarApiError('KYC_REGISTRATION_CONSENT_INVALID', {
            code: 'KYC_REGISTRATION_CONSENT_INVALID',
            reason: 'fields_mismatch',
          });
        }
        return { status: 'registered' };
      },
    },
  );
  assert.equal(view.container.querySelectorAll('li').length, 2);
  await consentAndRegister(view.container);
  assert.deepEqual(sent[0], ['corridor-a', ['full_name', 'email']]);
  assert.equal(registered, 0);
  // The list changed under the user: the current one is on screen and the consent is asked again.
  assert.match(view.container.querySelector('[role="alert"]').textContent, /shares changed/);
  assert.equal(view.container.querySelectorAll('li').length, 3, 'the list is read again');
  assert.equal(
    view.container.querySelector('input[type="checkbox"]').checked,
    false,
    'the earlier consent does not carry over',
  );
  assert.equal(view.container.querySelector('button[type="submit"]').disabled, true);
  await consentAndRegister(view.container);
  assert.deepEqual(sent[1], ['corridor-a', ['full_name', 'email', 'phone']]);
  assert.equal(registered, 1);
  await view.unmount();

  // A card provider's registration takes no list.
  const cardCalls = [];
  view = await mount(
    { cardProviderId: 'card-a', onRegistered: () => registered++ },
    {
      getCardProviderRegistration: async () => ({ status: 'none', ready: true, fields: ['full_name'], termsUrl: null }),
      submitCardProviderRegistration: async (...args) => {
        cardCalls.push(args);
        return { status: 'registered' };
      },
    },
  );
  await consentAndRegister(view.container);
  assert.deepEqual(cardCalls, [['card-a']]);
  assert.equal(registered, 2);
  await view.unmount();

  console.log('provider registration modal: the shown fields are stated, a changed list is consented to again');
  dom.window.close();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

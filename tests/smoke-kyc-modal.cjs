const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(relativePath, overrides = {}) {
  const filename = path.resolve(relativePath);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  // tsup defines the version at build time; the footer reads it.
  const scope = { exports: {}, setTimeout, clearTimeout, globalThis, AbortController, __POLLAR_VERSION__: 'test' };
  // Read on use: jsdom is set up after the modules load.
  Object.defineProperty(scope, 'document', { get: () => globalThis.document });
  // Theme is a .ts utility rather than a React component.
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

const { KycModalTemplate } = load('packages/react/src/components/kyc-modal/KycModalTemplate.tsx');

// A reason that changes what the user should do gets its own text; any other keeps the code's.
{
  const { PollarApiError } = require('../packages/core/dist/index.js');
  for (const pkg of ['react', 'react-native']) {
    const { kycErrorMessage } = load(`packages/${pkg}/src/components/kyc-modal/kyc-messages.ts`);
    const credits = new PollarApiError('SDK_KYC_NOT_CONFIGURED', {
      code: 'SDK_KYC_NOT_CONFIGURED',
      reason: 'provider_credits_exhausted',
      providerId: 'didit',
    });
    assert.match(kycErrorMessage(credits, 'start', 'en'), /temporarily unavailable/, pkg);
    assert.match(kycErrorMessage(credits, 'start', 'es'), /temporalmente/, pkg);
    const disabled = new PollarApiError('SDK_KYC_NOT_CONFIGURED', { code: 'SDK_KYC_NOT_CONFIGURED', reason: 'kyc_disabled' });
    assert.match(kycErrorMessage(disabled, 'start', 'en'), /not available for this app yet/, pkg);

    // A refused start names what to change, in every language, on web and React Native alike.
    const refused = (reason) =>
      new PollarApiError('VALIDATION_ERROR', { code: 'VALIDATION_ERROR', success: false, ...(reason ? { reason } : {}) });
    for (const language of ['en', 'es', 'pt']) {
      const generic = kycErrorMessage(refused(), 'start', language);
      const texts = ['country_required', 'country_not_supported', 'level_not_supported'].map((reason) =>
        kycErrorMessage(refused(reason), 'start', language),
      );
      for (const text of texts) assert.notEqual(text, generic, `${pkg} ${language}: a reason gets its own text`);
      assert.equal(new Set(texts).size, texts.length, `${pkg} ${language}: each reason reads differently`);
      assert.equal(kycErrorMessage(refused('something_new'), 'start', language), generic, `${pkg} ${language}`);
    }
    assert.match(kycErrorMessage(refused('country_required'), 'start', 'es'), /país/, pkg);
    assert.match(kycErrorMessage(refused('country_not_supported'), 'start', 'pt'), /país/, pkg);
  }
}
const props = {
  theme: 'light',
  accentColor: '#0060b8',
  providers: [],
  selectedProvider: { id: 'didit-test', name: 'Didit', flow: 'iframe' },
  session: { kycUrl: 'https://verification.example/session' },
  kycStatus: 'pending',
  isLoading: false,
  onSelectProvider() {},
  onDoneVerifying() {},
  onStartAgain() {},
  onRefresh() {},
  onClose() {},
};
const render = (changes) => renderToStaticMarkup(React.createElement(KycModalTemplate, { ...props, ...changes }));
const verifying = render({ step: 'verifying' });
assert.match(verifying, /pollar-kyc-modal--verifying/);
assert.match(verifying, /Check status/);
assert.match(verifying, /Open in new tab/);
assert.match(verifying, /allow="camera; microphone"/);
assert.match(render({ step: 'done' }), /still being reviewed/);
assert.doesNotMatch(render({ step: 'done' }), /not approved/);
assert.match(render({ step: 'done', reviewReason: 'DUPLICATE_DOCUMENT' }), /already linked to another account/);
assert.match(render({ step: 'done', kycStatus: 'expired' }), /Start again/);
assert.doesNotMatch(render({ step: 'done', kycStatus: 'expired' }), /Check again/);
assert.match(render({ step: 'done', kycStatus: 'approved' }), /verified successfully/);
assert.match(render({ step: 'verifying', error: 'Try again shortly' }), /role="alert"/);
assert.doesNotMatch(
  render({ step: 'verifying', selectedProvider: { ...props.selectedProvider, flow: 'redirect' } }),
  /<iframe/,
);
// A session being opened: a spinner on its option, every option and the refresh disabled;
// an option named for the user opens without the list.
const opening = render({ step: 'select_provider', providers: [props.selectedProvider], startingProviderId: 'didit-test' });
assert.match(opening, /Opening…/);
assert.match(opening, /pollar-spinner-sm/);
assert.match(opening, /<button[^>]*class="pollar-kyc-provider-btn"[^>]*disabled=""/);
assert.match(opening, /aria-label="Refresh"[^>]*disabled=""|disabled=""[^>]*aria-label="Refresh"/);
const direct = render({
  step: 'select_provider',
  providers: [props.selectedProvider],
  startingProviderId: 'didit-test',
  directOpen: true,
});
assert.match(direct, /Opening Didit…/);
assert.doesNotMatch(direct, /pollar-kyc-provider-btn/);
// The country step: a picker of every country, and a Continue that waits for a choice.
const asking = render({ step: 'country', pickedCountry: '' });
assert.match(asking, /Choose your country/);
assert.match(asking, /depends on your country/);
assert.match(asking, /<button[^>]*class="pollar-btn-primary"[^>]*disabled=""[^>]*>Continue/);
assert.doesNotMatch(render({ step: 'country', pickedCountry: 'BO' }), /class="pollar-btn-primary"[^>]*disabled=""/);
assert.match(render({ step: 'country', pickedCountry: 'BO' }), /Bolivia/);
// An empty list names a country only when the list was asked for one.
assert.match(render({ step: 'select_provider' }), /No verification options are available\./);
assert.doesNotMatch(render({ step: 'select_provider' }), /your country/);
assert.match(render({ step: 'select_provider', forCountry: true }), /for your country/);
console.log('KYC modal: embed, redirect, pending, review, expired, approved, opening, country and retryable errors passed');

// Exercise the real modal's hooks against a mocked client; stub only the presentation.
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.invalid/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
// Node 20, the floor CI runs on, has no global navigator; react-dom reads it on load.
globalThis.navigator = dom.window.navigator;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = require('react-dom/client');
const core = require('../packages/core/dist/index.js');
let view;
let client;
const pollarContext = { getClient: () => client, styles: {} };
const { KycModal } = load('packages/react/src/components/kyc-modal/KycModal.tsx', {
  '@pollar/core': core,
  // The provider memoizes getClient; a fresh function per render would reload the list forever.
  '../../context': { usePollar: () => pollarContext },
  './context': { usePollar: () => pollarContext },
  './KycModalTemplate': {
    KycModalTemplate: (p) => {
      view = p;
      return null;
    },
  },
  '../modal-theme': { modalChrome: () => ({}) },
});
const option = { id: 'option-a', name: 'Didit', flow: 'iframe' }; // no `levels`: must not crash
const apiError = (code) => new core.PollarApiError(code, { code });

async function mount(extra, mockClient) {
  client = mockClient;
  const container = document.createElement('div');
  const root = createRoot(container);
  await React.act(async () => root.render(React.createElement(KycModal, { onClose() {}, country: 'BO', ...extra })));
  return () => React.act(async () => root.unmount());
}

(async () => {
  // The gate's option opens directly, with a stable idempotency key across retries.
  const starts = [];
  let failNext = 'SDK_KYC_PROVIDER_ERROR';
  let unmount = await mount(
    { providerId: 'option-a', corridorId: 'corridor-a' },
    {
      getKycProviders: async () => ({ providers: [option] }),
      resolveKyc: async (...args) => {
        starts.push(args);
        if (failNext) {
          const code = failNext;
          failNext = null;
          throw apiError(code);
        }
        return { alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' };
      },
    },
  );
  assert.equal(starts.length, 1);
  assert.equal(starts[0][0], 'option-a');
  assert.equal(starts[0][1], 'basic');
  assert.equal(starts[0][3], 'corridor-a');
  assert.match(view.error, /not responding/);
  assert.equal(view.step, 'select_provider');
  await React.act(async () => view.onSelectProvider(option));
  assert.equal(starts[1][4], starts[0][4]);
  assert.equal(view.step, 'verifying');
  await unmount();

  // An expired session drops the key so the next start opens a fresh one.
  starts.length = 0;
  failNext = 'SDK_KYC_SESSION_EXPIRED';
  unmount = await mount(
    { providerId: 'option-a' },
    {
      getKycProviders: async () => ({ providers: [option] }),
      resolveKyc: async (...args) => {
        starts.push(args);
        if (failNext) {
          const code = failNext;
          failNext = null;
          throw apiError(code);
        }
        return { alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' };
      },
    },
  );
  assert.match(view.error, /expired/);
  await React.act(async () => view.onSelectProvider(option));
  assert.notEqual(starts[1][4], starts[0][4]);
  await unmount();

  // The app named the user's country: the option starts with it.
  assert.equal(starts[0][2], 'BO');

  // No country named: an option opened by its id starts with none, so the backend takes the option's
  // own country, on the first open and on "Start again" alike. No country is assumed for the user.
  starts.length = 0;
  let pollSignal = null;
  unmount = await mount(
    { providerId: 'option-a', cardProviderId: 'card-a', country: undefined },
    {
      getKycProviders: async () => ({ providers: [option] }),
      resolveKyc: async (...args) => {
        starts.push(args);
        return { alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' };
      },
      getKycStatus: async () => ({ status: 'pending' }),
      pollKycDecision: (_id, opts) =>
        new Promise(() => {
          pollSignal = opts.signal;
        }),
    },
  );
  assert.equal(starts.length, 1);
  assert.equal(starts[0][2], undefined, 'no country is sent for an option the backend chose');
  await React.act(async () => view.onStartAgain());
  assert.equal(starts.length, 2);
  assert.equal(starts[1][2], undefined, '"Start again" sends none either');
  // "I'm done" reads the status until the decision; closing the modal ends those reads.
  await React.act(async () => void view.onDoneVerifying());
  assert.equal(pollSignal?.aborted, false);
  await unmount();
  assert.equal(pollSignal.aborted, true, 'the status reads stop with the modal');

  // Already approved on start counts as approved.
  let approved = 0;
  unmount = await mount(
    { providerId: 'option-a', onApproved: () => approved++ },
    {
      getKycProviders: async () => ({ providers: [option] }),
      resolveKyc: async () => {
        throw apiError('SDK_KYC_ALREADY_APPROVED');
      },
    },
  );
  assert.equal(view.step, 'done');
  assert.equal(view.kycStatus, 'approved');
  assert.equal(approved, 1);
  await unmount();

  // Not configured is said, not swallowed.
  unmount = await mount(
    {},
    {
      getKycProviders: async () => {
        throw apiError('SDK_KYC_NOT_CONFIGURED');
      },
    },
  );
  assert.match(view.error, /not available for this app/);
  await unmount();

  // Polling: manual review shows the review result; expired offers a fresh start.
  for (const [read, status, reason] of [
    [
      { status: 'pending', decisionStatus: 'manual_review', reviewReason: 'DUPLICATE_DOCUMENT' },
      'pending',
      'DUPLICATE_DOCUMENT',
    ],
    [{ status: 'none', decisionStatus: 'expired' }, 'expired', null],
    [{ status: 'rejected', decisionStatus: 'rejected' }, 'rejected', null],
  ]) {
    unmount = await mount(
      { providerId: 'option-a', corridorId: 'corridor-a' },
      {
        getKycProviders: async () => ({ providers: [option] }),
        resolveKyc: async () => ({ alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' }),
        pollKycDecision: async (_id, opts) => {
          assert.equal(opts.corridorId, 'corridor-a');
          return read;
        },
      },
    );
    await React.act(async () => view.onDoneVerifying());
    assert.equal(view.step, 'done');
    assert.equal(view.kycStatus, status);
    assert.equal(view.reviewReason, reason);
    await unmount();
  }

  // A transport failure while polling stays retryable.
  unmount = await mount(
    { providerId: 'option-a' },
    {
      getKycProviders: async () => ({ providers: [option] }),
      resolveKyc: async () => ({ alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' }),
      pollKycDecision: async () => {
        throw new TypeError('fetch failed');
      },
    },
  );
  await React.act(async () => view.onDoneVerifying());
  assert.equal(view.step, 'verifying');
  assert.match(view.error, /does not mean your verification was rejected/);
  await unmount();

  // A list that reloads while the session opens (StrictMode's second load, a refresh) keeps the spinner.
  let release;
  unmount = await mount(
    { providerId: 'option-a', corridorId: 'corridor-a' },
    {
      getKycProviders: async () => ({ providers: [option] }),
      resolveKyc: () =>
        new Promise((resolve) => {
          release = () => resolve({ alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' });
        }),
    },
  );
  assert.equal(view.startingProviderId, 'option-a');
  assert.equal(view.directOpen, true);
  await React.act(async () => view.onRefresh());
  assert.equal(view.isLoading, false);
  assert.equal(view.startingProviderId, 'option-a', 'the reload does not clear the open in flight');
  await React.act(async () => release());
  assert.equal(view.startingProviderId, null);
  assert.equal(view.step, 'verifying');
  await unmount();

  // No country from the app: the list is asked for none, and an option that serves several
  // countries asks the user for theirs instead of failing.
  starts.length = 0;
  const listed = [];
  const refusals = ['country_required', 'country_not_supported'];
  unmount = await mount(
    { country: undefined },
    {
      getKycProviders: async (...args) => {
        listed.push(args);
        return { providers: [option] };
      },
      resolveKyc: async (...args) => {
        starts.push(args);
        const reason = refusals.shift();
        if (reason) throw new core.PollarApiError('VALIDATION_ERROR', { code: 'VALIDATION_ERROR', reason });
        return { alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' };
      },
    },
  );
  assert.equal(listed[0][0], undefined, 'no country is assumed for the list');
  assert.equal(view.forCountry, false);
  await React.act(async () => view.onSelectProvider(option));
  assert.equal(starts[0][2], undefined);
  assert.equal(view.step, 'country');
  assert.equal(view.error, null, 'asking for the country is the next step, not an error');
  await React.act(async () => view.onConfirmCountry());
  assert.equal(starts.length, 1, 'nothing starts before a country is chosen');
  await React.act(async () => view.onPickCountry('BO'));
  await React.act(async () => view.onConfirmCountry());
  assert.equal(starts[1][2], 'BO');
  assert.notEqual(starts[1][4], starts[0][4], 'a start in another country is not a retry of the refused one');
  assert.equal(view.step, 'country', 'a country the option does not serve asks again');
  assert.match(view.error, /country you chose/);
  await React.act(async () => view.onPickCountry('MX'));
  await React.act(async () => view.onConfirmCountry());
  assert.equal(starts[2][2], 'MX');
  assert.equal(view.step, 'verifying');
  await React.act(async () => view.onStartAgain());
  assert.equal(starts[3][2], 'MX', '"Start again" keeps the country the user chose');
  await unmount();

  // The app's own country that the option does not serve is the app's to fix: no picker.
  unmount = await mount(
    {},
    {
      getKycProviders: async () => ({ providers: [option] }),
      resolveKyc: async () => {
        throw new core.PollarApiError('VALIDATION_ERROR', { code: 'VALIDATION_ERROR', reason: 'country_not_supported' });
      },
    },
  );
  assert.equal(view.forCountry, true);
  await React.act(async () => view.onSelectProvider(option));
  assert.equal(view.step, 'select_provider');
  assert.match(view.error, /not available in your country/);
  await unmount();

  console.log(
    'KYC modal: gate option opens directly, codes surface, keys reuse/rotate, a missing country is asked for, review and expiry settle, a reload keeps the open',
  );
  dom.window.close();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

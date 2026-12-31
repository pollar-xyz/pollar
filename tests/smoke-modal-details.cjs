// @pollar smoke test - the small things a web modal owes the person using it.
//
// Run with `node tests/smoke-modal-details.cjs` after `npm run build`.
//
// The built templates of `@pollar/react`, mounted in jsdom: a card says it is a
// dialog and what it is called, a sent transaction links to its explorer
// without unfolding the details, the swap shows no rate of an older quote
// while one loads and tells two assets with one code apart, the send asset
// list answers the arrow keys and Escape, the history with no network says
// there is nothing instead of "Click Refresh", and a failed Create account
// says so. From source: the sentence a failure is shown as, and the one parser
// the send form reads its amount with. From the bundle: the wallet button's
// rules keep their order.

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
for (const key of [
  'document',
  'navigator',
  'localStorage',
  'HTMLElement',
  'Element',
  'Node',
  'Event',
  'KeyboardEvent',
  'MouseEvent',
]) {
  globalThis[key] = window[key];
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const core = require(path.resolve(__dirname, '../packages/core/dist/index.js'));
const pollar = require(path.resolve(__dirname, '../packages/react/dist/index.js'));

const h = React.createElement;
const noop = () => {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) {
    console.log(`  OK    ${name}`);
    passed++;
  } else {
    console.log(`  FAIL  ${name}${detail === undefined ? '' : `\n        ${JSON.stringify(detail)}`}`);
    failed++;
  }
}

const rootNode = document.getElementById('root');
let root = null;
async function mount(element) {
  if (root) await act(async () => root.unmount());
  root = createRoot(rootNode);
  await act(async () => {
    root.render(element);
    await sleep(10);
  });
  return rootNode;
}
const press = async (key) => {
  let handled = false;
  await act(async () => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    handled = event.defaultPrevented;
    await sleep(10);
  });
  return handled;
};

/** A module of `@pollar/react` transpiled from source, for the helpers the package does not export. */
function fromSource(file) {
  const filename = path.resolve(__dirname, '..', file);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  // The test's own `Error`: the module's `instanceof` reads the errors made here.
  const scope = { exports: {}, Error, require: (id) => (id === '@pollar/core' ? core : require(id)) };
  vm.runInNewContext(output, scope);
  return scope.exports;
}

const USDC_A = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const USDC_B = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const chrome = { theme: 'light', accentColor: '#005DB4', language: 'en' };

(async () => {
  // --- Swap: the rate of a quote that is being replaced, and two assets with one code ---
  const sell = { code: 'XLM', available: '10', enabledInApp: true };
  const buyA = { code: 'USDC', issuer: USDC_A, enabledInApp: true };
  const buyB = { code: 'USDC', issuer: USDC_B, enabledInApp: false };
  const swap = (overrides) =>
    h(pollar.SwapModalTemplate, {
      ...chrome,
      step: 'form',
      txTitle: 'Swap',
      sellOptions: [sell],
      buyOptions: [buyA, buyB],
      selectedSell: sell,
      selectedBuy: buyB,
      amount: '2',
      chains: ['STELLAR'],
      chain: 'STELLAR',
      provider: 'auto',
      providers: ['auto'],
      quote: { provider: 'p', amountOut: '1', minReceived: '0.99', priceImpactPct: null },
      quoteLoading: false,
      quoteError: '',
      formError: '',
      isLoadingData: false,
      smartUnsupported: false,
      configLoading: false,
      swapUnavailable: false,
      buyNeedsTrustline: false,
      transaction: { step: 'idle' },
      showXdr: false,
      explorerUrl: null,
      showBack: false,
      isInProgress: false,
      onClose: noop,
      onBack: noop,
      onRefresh: noop,
      onSelectSell: noop,
      onSelectBuy: noop,
      onAddCustomToken: () => null,
      onReverse: noop,
      onMax: noop,
      onAmountChange: noop,
      onChainChange: noop,
      onProviderChange: noop,
      onSwap: noop,
      onToggleXdr: noop,
      onRetry: noop,
      onDone: noop,
      ...overrides,
    });
  let view = await mount(swap({}));
  check('a quote shows its rate', /1 XLM ≈ 0\.5 USDC/.test(view.textContent), view.textContent);
  check(
    'the swap card is a dialog named by its title',
    view.querySelector('.pollar-swap-modal').getAttribute('role') === 'dialog' &&
      view.querySelector('.pollar-swap-modal').getAttribute('aria-modal') === 'true' &&
      !!view.querySelector('.pollar-swap-modal').getAttribute('aria-label'),
  );
  check(
    'two assets with one code are told apart by their issuer',
    view.textContent.includes(`USDC · ${USDC_B.slice(0, 4)}...${USDC_B.slice(-4)}`),
    view.textContent,
  );
  view = await mount(swap({ quoteLoading: true }));
  check('while a quote loads, the rate of the one before it is not shown', !/≈/.test(view.textContent), view.textContent);
  view = await mount(swap({ buyOptions: [buyA], selectedBuy: buyA }));
  check('an asset alone under its code shows the code only', !view.textContent.includes('USDC · '), view.textContent);
  view = await mount(swap({ inline: true }));
  check(
    'in the page the card is a region, not a dialog',
    view.querySelector('.pollar-swap-modal').getAttribute('role') === 'region' &&
      !view.querySelector('.pollar-swap-modal').hasAttribute('aria-modal'),
  );

  // --- Send: the asset list for the keyboard ---
  const xlm = { type: 'native', code: 'XLM', balance: '5', available: '4', chain: 'STELLAR', enabledInApp: true };
  const usdc = {
    type: 'credit_alphanum4',
    code: 'USDC',
    issuer: USDC_A,
    balance: '7',
    available: '7',
    chain: 'STELLAR',
    enabledInApp: true,
  };
  const eurc = { ...usdc, code: 'EURC', issuer: USDC_B };
  const picked = [];
  const sendForm = (assets) =>
    h(pollar.SendModalTemplate, {
      ...chrome,
      step: 'form',
      txTitle: 'Send',
      assets,
      selectedAsset: usdc,
      selectedChain: 'STELLAR',
      canSendOnChain: true,
      amount: '1abc',
      destination: 'GDEST',
      formError: '',
      isLoadingBalance: false,
      transaction: { step: 'idle' },
      showXdr: false,
      explorerUrl: null,
      showBack: false,
      isInProgress: false,
      onClose: noop,
      onBack: noop,
      onRefresh: noop,
      onSelectAsset: (asset) => picked.push(asset.code),
      onAmountChange: noop,
      onMax: noop,
      onPaste: noop,
      onDestinationChange: noop,
      onSubmit: noop,
      onSignAndSend: noop,
      onToggleXdr: noop,
      onRetry: noop,
      onDone: noop,
    });
  view = await mount(sendForm([xlm, usdc, eurc]));
  check(
    'an amount that is not a number leaves Send disabled',
    [...view.querySelectorAll('button.pollar-btn-primary')].every((b) => b.disabled),
  );
  const trigger = view.querySelector('.pollar-send-asset-selector');
  trigger.focus();
  await press('ArrowDown');
  const options = () => [...view.querySelectorAll('[role="option"]')];
  check('ArrowDown opens the list', options().length === 3);
  check('with the focus on the asset in use', document.activeElement === options()[1], document.activeElement?.textContent);
  await press('ArrowDown');
  check('ArrowDown moves to the next asset', document.activeElement === options()[2]);
  await press('ArrowDown');
  check('and stops at the last one', document.activeElement === options()[2]);
  await press('Home');
  check('Home goes to the first', document.activeElement === options()[0]);
  await press('End');
  check('End goes to the last', document.activeElement === options()[2]);
  await press('ArrowUp');
  check('ArrowUp moves back', document.activeElement === options()[1]);
  const handled = await press('Escape');
  check('Escape closes the list', options().length === 0);
  check('and is taken, so the modal around it stays open', handled === true);
  check('the focus is back on the field', document.activeElement === view.querySelector('.pollar-send-asset-selector'));
  check('a code no other asset has shows alone', trigger.querySelector('strong').textContent === 'USDC');

  // --- Assets that share a code are told apart by their issuer, in the field and in the list ---
  view = await mount(sendForm([xlm, usdc, { ...usdc, issuer: USDC_B, balance: '3', available: '3' }]));
  const cropped = (issuer) => `USDC · ${issuer.slice(0, 4)}...${issuer.slice(-4)}`;
  const field = view.querySelector('.pollar-send-asset-selector');
  check('the asset in use shows its issuer', field.querySelector('strong').textContent === cropped(USDC_A));
  field.focus();
  await press('ArrowDown');
  check(
    'and so does each asset of the list with that code',
    JSON.stringify(options().map((o) => o.querySelector('strong').textContent)) ===
      JSON.stringify(['XLM', cropped(USDC_A), cropped(USDC_B)]),
    options()
      .map((o) => o.textContent)
      .join(' | '),
  );
  await press('ArrowDown');
  check('the arrow keys still move through it', document.activeElement === options()[2]);
  await press('Escape');

  // --- A sent transaction: the explorer one click away ---
  const explorerUrl = 'https://stellar.expert/explorer/testnet/tx/abc';
  const status = (showXdr) =>
    h(pollar.TxStatusView, {
      transaction: { step: 'success', hash: 'abc' },
      showXdr,
      explorerUrl,
      onSignAndSend: noop,
      onToggleXdr: noop,
      onDone: noop,
      language: 'en',
    });
  view = await mount(status(false));
  const links = () => [...view.querySelectorAll(`a[href="${explorerUrl}"]`)];
  check('a sent transaction links to its explorer with the details folded', links().length === 1, view.innerHTML);
  check('the link opens in a new tab, without the opener', links()[0]?.getAttribute('rel') === 'noopener noreferrer');
  view = await mount(
    h(pollar.TxStatusView, {
      transaction: { step: 'error', details: 'nope' },
      showXdr: false,
      explorerUrl,
      onSignAndSend: noop,
      onToggleXdr: noop,
      onDone: noop,
      language: 'en',
    }),
  );
  check('a failed one links nowhere', links().length === 0);

  // --- History with no network to read ---
  const history = (overrides) =>
    h(pollar.TxHistoryModalTemplate, {
      ...chrome,
      txHistory: { step: 'idle' },
      offset: 0,
      chains: [],
      selectedChain: null,
      walletAddress: '',
      onSelectChain: noop,
      onRefresh: noop,
      onPrev: noop,
      onNext: noop,
      onClose: noop,
      ...overrides,
    });
  view = await mount(history({ chainsStatus: 'ready' }));
  check('with no network the history says there is nothing', /No transactions yet/.test(view.textContent), view.textContent);
  check('and does not ask for a Refresh that loads nothing', !/Click Refresh/.test(view.textContent));
  view = await mount(history({ chainsStatus: 'loading' }));
  check("while the app's networks load it says so", /Loading/.test(view.textContent), view.textContent);
  view = await mount(history({ chains: ['STELLAR'], selectedChain: 'STELLAR' }));
  check('with a network, an unread history still offers the Refresh', /Click Refresh/.test(view.textContent));
  check('the history card is a dialog', view.querySelector('.pollar-hist-modal').getAttribute('role') === 'dialog');

  // --- Create account that failed ---
  const button = (overrides) =>
    h(pollar.WalletButtonTemplate, {
      ...chrome,
      walletAddress: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      open: true,
      copied: false,
      wrapperRef: { current: null },
      isInProgress: false,
      showCreateAccount: true,
      creatingAccount: false,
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
      ...overrides,
    });
  view = await mount(button({ createAccountError: 'Could not create the account. Try again.' }));
  check('a failed Create account says so in the menu', /Could not create the account/.test(view.textContent));
  check('and the item stays, to try again', /Create account/.test(view.textContent));
  view = await mount(button({}));
  check('with no failure there is no notice', !view.querySelector('.pollar-wallet-dropdown-notice'));
  await act(async () => root.unmount());

  // --- The app's KYC while it reads which step comes first ---
  // Nothing answers the read of the steps in this harness: it stays pending for the whole check.
  const logger = { debug: noop, info: noop, warn: noop, error: noop };
  const kycRoot = createRoot(rootNode);
  await act(async () => {
    kycRoot.render(
      h(
        pollar.PollarProvider,
        {
          client: { apiKey: 'pk_modal_details', baseUrl: 'https://x.test', logger },
          appConfig: { branding: {}, features: {} },
        },
        h(pollar.KycFlow, {}),
      ),
    );
    await sleep(60);
  });
  check(
    'the KYC flow shows its card with a spinner while it reads the steps, not an empty page',
    !!rootNode.querySelector('.pollar-kyc-modal .pollar-spinner'),
    rootNode.innerHTML.slice(0, 300),
  );
  check('in the page it is a region', rootNode.querySelector('.pollar-kyc-modal')?.getAttribute('role') === 'region');
  await act(async () => kycRoot.unmount());

  // --- The app's KYC when its steps cannot be read: never the list of options in their place ---
  {
    const kycWith = async (requirements) => {
      const client = new core.PollarClient({ apiKey: 'pk_modal_details_kyc', baseUrl: 'https://x.test', logger });
      const seen = { reads: 0, lists: 0 };
      client.getAppRequirements = async () => {
        seen.reads++;
        return requirements();
      };
      client.getKycProviders = async () => {
        seen.lists++;
        return { providers: [{ id: 'option-1', name: 'Option One', flow: 'redirect' }] };
      };
      const flowRoot = createRoot(rootNode);
      await act(async () => {
        flowRoot.render(h(pollar.PollarProvider, { client, appConfig: { branding: {}, features: {} } }, h(pollar.KycFlow, {})));
        await sleep(60);
      });
      const close = async () => {
        await act(async () => flowRoot.unmount());
        client.destroy();
      };
      return { seen, close };
    };
    const text = () => rootNode.querySelector('.pollar-kyc-modal')?.textContent ?? '';

    let outcome = () => {
      throw new core.PollarApiError('SDK_KYC_NOT_CONFIGURED', { code: 'SDK_KYC_NOT_CONFIGURED', httpStatus: 422 });
    };
    let flow = await kycWith(() => outcome());
    check(
      'steps that point at an option that cannot serve say verification is not available',
      /not available right now/.test(text()),
      text(),
    );
    check('and the options are not listed in their place', flow.seen.lists === 0 && !/Option One/.test(text()));
    await flow.close();

    outcome = () => {
      throw new core.PollarApiError('INTERNAL_SERVER_ERROR', { httpStatus: 500 });
    };
    flow = await kycWith(() => outcome());
    check('a failed read of the steps is a load error', /Could not load your verification/.test(text()), text());
    check('with no options listed either', flow.seen.lists === 0 && !/Option One/.test(text()));
    outcome = () => ({ steps: [], next: null, completed: 0, total: 0 });
    await act(async () => {
      rootNode.querySelector('.pollar-kyc-modal button[aria-label="Refresh"]').click();
      await sleep(60);
    });
    check('its refresh reads the steps again', flow.seen.reads === 2, `reads=${flow.seen.reads}`);
    check('and an app with no steps lists its options', flow.seen.lists > 0 && /Option One/.test(text()), text());
    await flow.close();
  }

  // --- The sentence a failure is shown as ---
  const { failureText, thrownText } = fromSource('packages/react/src/lib/error-text.ts');
  const generic = core.transactionErrorMessage(null, null, 'en');
  check(
    'a code the catalog knows reads as its sentence',
    failureText({ code: 'TX_INSUFFICIENT_BALANCE' }, 'en', 'fallback') ===
      core.transactionErrorMessage('TX_INSUFFICIENT_BALANCE', null, 'en') &&
      core.transactionErrorMessage('TX_INSUFFICIENT_BALANCE', null, 'en') !== generic,
  );
  check(
    'a bare code it does not know reads as the fallback',
    failureText({ code: 'SDK_NEVER_HEARD_OF' }, 'en', 'fallback') === 'fallback',
  );
  check(
    'details that are a sentence are shown',
    failureText({ details: 'The pool is empty.' }, 'en', 'fallback') === 'The pool is empty.',
  );
  check(
    'an API error is read by its code and details, never by its message',
    thrownText(new core.PollarApiError('SDK_NEVER_HEARD_OF'), 'en', 'fallback') === 'fallback' &&
      thrownText(new core.PollarApiError('SDK_NEVER_HEARD_OF', { details: 'Try later.' }), 'en', 'fallback') === 'Try later.',
  );
  check(
    'any other error shows its own sentence',
    thrownText(new Error('Select both assets.'), 'en', 'x') === 'Select both assets.',
  );
  check('and something that is no error, the fallback', thrownText('boom', 'es', 'No se pudo.') === 'No se pudo.');

  // --- One reading of a typed amount ---
  const { parseSendAmount } = fromSource('packages/react/src/components/send-modal/send-amount.ts');
  check('a number is read', parseSendAmount('1.5') === 1.5);
  check(
    'text, an empty field and a number with a tail are not one',
    ['', '  ', 'abc', '1abc', null, undefined].every((value) => Number.isNaN(parseSendAmount(value))),
  );

  // --- The wallet button's rules, in the one stylesheet the package ships ---
  const css = fs.readFileSync(path.resolve(__dirname, '../packages/react/dist/index.css'), 'utf8');
  const at = (selector) => css.indexOf(`\n${selector} {`);
  const base = at('.pollar-wallet-btn');
  const wrapped = at('.pollar-wallet-wrapper > .pollar-wallet-btn');
  check('the button has its base rule once', base !== -1 && css.indexOf('\n.pollar-wallet-btn {', base + 1) === -1);
  check("before the wrapper's rule, which sets its look over it", base < wrapped, { base, wrapped });
  check(
    'and its hover before the wrapper hover of equal weight',
    at('.pollar-wallet-btn:hover:not(:disabled)') < at('.pollar-wallet-wrapper > .pollar-wallet-btn:hover'),
  );

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

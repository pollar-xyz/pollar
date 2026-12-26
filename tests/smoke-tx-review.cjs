// The transaction review, web and React Native: a token's logo follows its
// issuer, mint or contract and never its code, the destination of a send is
// in sight whole, and a message or a recovery phrase export is reviewed for
// what it is. The model is run from source; the components are mounted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } = require('@stellar/stellar-sdk');

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.invalid/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.navigator = dom.window.navigator;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const core = require('../packages/core/dist/index.js');

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  OK    ${name}`);
    passed++;
  } catch (err) {
    console.log(`  FAIL  ${name}\n        ${err.message}`);
    failed++;
  }
}

const passthrough = ({ children }) => React.createElement(React.Fragment, null, children);
const reactNative = {
  View: passthrough,
  ScrollView: passthrough,
  Text: passthrough,
  TouchableOpacity: (props) => React.createElement('button', { disabled: props.disabled }, props.children),
  Pressable: (props) => React.createElement('button', { disabled: props.disabled }, props.children),
  Image: (props) => React.createElement('img', { src: props.source.uri }),
  ActivityIndicator: () => null,
  Modal: passthrough,
  Linking: { openURL: () => Promise.resolve() },
  Platform: { OS: 'ios', select: (options) => options.ios ?? options.default },
  StyleSheet: { create: (s) => s, absoluteFillObject: {}, hairlineWidth: 1 },
};
const reactNativeSvg = { __esModule: true, default: passthrough, Circle: () => null, Path: () => null, Rect: () => null };

function loader(mocks) {
  const cache = new Map();
  return function load(file) {
    if (cache.has(file)) return cache.get(file);
    const filename = path.resolve(__dirname, '..', file);
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const scope = { exports: {}, setTimeout, clearTimeout, globalThis, document };
    cache.set(file, scope.exports);
    scope.require = (id) => {
      if (id in mocks) return mocks[id];
      if (id.endsWith('.css')) return {};
      if (id === '@pollar/core') return core;
      if (id.startsWith('.')) {
        const base = path.join(path.dirname(file), id);
        return load(fs.existsSync(path.resolve(__dirname, '..', `${base}.tsx`)) ? `${base}.tsx` : `${base}.ts`);
      }
      return require(id);
    };
    vm.runInNewContext(output, scope);
    return scope.exports;
  };
}

async function mount(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await React.act(async () => root.render(element));
  return {
    text: () => container.textContent,
    logos: () => [...container.querySelectorAll('img')].map((img) => img.getAttribute('src')),
    unmount: async () => {
      await React.act(async () => root.unmount());
      container.remove();
    },
  };
}

const USDC_ISSUER = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const FAKE_ISSUER = Keypair.random().publicKey();
const SENDER = Keypair.random().publicKey();
const DESTINATION = Keypair.random().publicKey();
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const FAKE_MINT = 'FakeMint1111111111111111111111111111111111';
const USDC_LOGO = 'https://www.pollar.xyz/tokens/usdc.png';

function builtPayment(asset, lines) {
  const unsignedXdr = new TransactionBuilder(new Account(SENDER, '1'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: DESTINATION, asset, amount: '5' }))
    .setTimeout(300)
    .build()
    .toXDR();
  return { unsignedXdr, summary: { title: 'Payment', network: 'testnet', fee: '0.00001 XLM', lines } };
}
const paymentLines = [`From: ${SENDER}`, `To: ${DESTINATION}`, 'Amount: 5 USDC'];

for (const pkg of ['react', 'react-native']) {
  console.log(`\n── ${pkg}: which token gets a known logo ────────────────────`);
  const load = loader({});
  const model = load(`packages/${pkg}/src/components/tx-review/tx-review-model.ts`);
  const { tokenLogoOf } = load(`packages/${pkg}/src/constants.ts`);
  const { TX_REVIEW_COPY } = load(`packages/${pkg}/src/components/tx-review/tx-review-copy.ts`);
  const en = TX_REVIEW_COPY.en;
  const logoOf = (party) => tokenLogoOf(party?.chain, party?.assetId);
  const request = (chain, operation, details) =>
    model.reviewFromRequest({ chain, operation, details, signWith: SENDER, fallbackTitle: 'Transaction' }, en);

  check('a code alone is no identity', () => {
    assert.equal(tokenLogoOf('STELLAR', undefined), undefined);
    assert.equal(tokenLogoOf(undefined, USDC_ISSUER), undefined);
    assert.equal(tokenLogoOf('SOLANA', USDC_ISSUER), undefined, 'an issuer of another chain');
  });

  check("the SDK's own Stellar payment: the issuer picks the logo", () => {
    const asset = (issuer) => ({ type: 'credit_alphanum4', code: 'USDC', issuer });
    const real = request('STELLAR', 'payment', { destination: DESTINATION, amount: '5', asset: asset(USDC_ISSUER) });
    assert.equal(real.title, 'Send 5 USDC');
    assert.equal(real.from.assetId, USDC_ISSUER);
    assert.equal(logoOf(real.from), USDC_LOGO);
    const fake = request('STELLAR', 'payment', { destination: DESTINATION, amount: '5', asset: asset(FAKE_ISSUER) });
    assert.equal(fake.from.asset, 'USDC');
    assert.equal(logoOf(fake.from), undefined, 'a look-alike USDC draws no USDC logo');
    assert.ok(
      fake.rows.some((row) => row.value === `USDC:${FAKE_ISSUER}`),
      'and its issuer is in the details',
    );
    const native = request('STELLAR', 'payment', { destination: DESTINATION, amount: '5', asset: { type: 'native' } });
    assert.equal(native.from.asset, 'XLM');
    assert.equal(logoOf(native.from), 'https://www.pollar.xyz/tokens/xlm.png');
  });

  check('a co-sign request names its asset as CODE:ISSUER', () => {
    const details = (issuer) => ({ destination: DESTINATION, amount: '5', asset: `USDC:${issuer}` });
    assert.equal(logoOf(request('STELLAR', 'payment', details(USDC_ISSUER)).from), USDC_LOGO);
    assert.equal(logoOf(request('STELLAR', 'payment', details(FAKE_ISSUER)).from), undefined);
  });

  check('an auth entry is known by the asset its contract belongs to', () => {
    const known = request('STELLAR', 'transfer', {
      destination: DESTINATION,
      amount: '0.05',
      asset: 'USDC',
      assetKey: `USDC:${USDC_ISSUER}`,
    });
    assert.equal(logoOf(known.from), USDC_LOGO);
    const unknown = request('STELLAR', 'transfer', {
      destination: DESTINATION,
      asset: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',
      amountBaseUnits: '500000',
    });
    assert.equal(logoOf(unknown.from), undefined);
    assert.equal(unknown.from.amount, undefined, 'no decimal amount is made up');
    const units = unknown.rows.find((row) => row.label === en.rows.amountBaseUnits);
    assert.equal(units?.value, '500000');
  });

  check('a Solana or Polygon transfer: the mint or the contract picks the logo', () => {
    const solana = (mint) =>
      request('SOLANA', 'transfer', { destination: 'Dest', amount: '1500000', decimals: 6, symbol: 'USDC', mint });
    assert.equal(logoOf(solana(USDC_MINT).from), USDC_LOGO);
    assert.equal(solana(FAKE_MINT).from.asset, 'USDC');
    assert.equal(logoOf(solana(FAKE_MINT).from), undefined);
    const sol = request('SOLANA', 'transfer', { destination: 'Dest', amount: '5', decimals: 9, symbol: 'SOL', mint: null });
    assert.equal(logoOf(sol.from), 'https://www.pollar.xyz/tokens/sol.png');
    const polygon = request('POLYGON', 'transfer', {
      destination: '0x4444444444444444444444444444444444444444',
      amount: '1500000',
      decimals: 6,
      symbol: 'USDC',
      token: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
    });
    assert.equal(logoOf(polygon.from), USDC_LOGO, 'whatever the case of the address');
  });

  check('a swap: each side by its mint, and the far side of a cross-chain one by nothing', () => {
    const swap = (extra = {}) =>
      request('SOLANA', 'swap', {
        inputMint: USDC_MINT,
        outputMint: FAKE_MINT,
        inAmount: '1000000',
        minOut: '5',
        inputSymbol: 'USDC',
        inputDecimals: 6,
        outputSymbol: 'USDT',
        outputDecimals: 6,
        ...extra,
      });
    assert.equal(logoOf(swap().from), USDC_LOGO);
    assert.equal(swap().to.asset, 'USDT');
    assert.equal(logoOf(swap().to), undefined, 'the mint is not the USDT one');
    assert.equal(swap({ destinationChain: 'POLYGON' }).to.assetId, undefined);
  });

  check('a Stellar path payment: both sides drawn, in decimal amounts, each by its issuer', () => {
    const SELF = 'GBQ4ZKD7HMTNQOSWJRB7VP5PAKAQFGFUIGTDN2S4OOFE36QPLXZ2SRAN';
    const usdc = { type: 'credit_alphanum4', code: 'USDC', issuer: USDC_ISSUER };
    const swap = model.reviewFromRequest(
      {
        chain: 'STELLAR',
        network: 'testnet',
        operation: 'path_payment_strict_send',
        details: {
          destination: SELF,
          sendAsset: { type: 'native' },
          sendAmount: '1',
          destAsset: usdc,
          destMin: '0.0995',
          path: [],
        },
        signWith: SELF,
        fallbackTitle: 'path payment strict send',
      },
      en,
    );
    assert.equal(swap.kind, 'swap');
    assert.equal(swap.title, 'Swap XLM for USDC');
    assert.deepEqual([swap.from.asset, swap.from.amount, swap.from.assetId], ['XLM', '1', 'native']);
    assert.deepEqual([swap.to.asset, swap.to.amount, swap.to.minimum, swap.to.self], ['USDC', '0.0995', true, true]);
    assert.equal(logoOf(swap.to), USDC_LOGO);
    assert.equal(swap.rows.find((row) => row.label === en.rows.amount)?.value, '1 XLM');
    assert.equal(swap.rows.find((row) => row.label === en.rows.receiveMin)?.value, '0.0995 USDC');
    assert.equal(swap.rows.find((row) => row.label === 'USDC')?.value, `USDC:${USDC_ISSUER}`, 'the issuer in the details');
    assert.equal(
      swap.rows.find((row) => row.label === en.rows.to),
      undefined,
      'a swap to the wallet itself names no recipient',
    );

    const toOther = request('STELLAR', 'path_payment_strict_send', {
      destination: DESTINATION,
      sendAsset: usdc,
      sendAmount: '5',
      destAsset: { type: 'native' },
      destMin: '40',
    });
    assert.equal(toOther.to.address, DESTINATION, 'another account receives: it is named');
    assert.notEqual(toOther.to.self, true);

    const strictReceive = request('STELLAR', 'path_payment_strict_receive', {
      sendAsset: { type: 'native' },
      sendMax: '12',
      destAsset: usdc,
      destAmount: '1',
    });
    assert.deepEqual([strictReceive.from.amount, strictReceive.from.maximum], ['12', true]);
    assert.deepEqual([strictReceive.to.amount, strictReceive.to.minimum], ['1', undefined]);
    assert.equal(strictReceive.rows.find((row) => row.label === en.rows.sendMax)?.value, '12 XLM');
    assert.equal(strictReceive.rows.find((row) => row.label === en.rows.amount && row.value === '1 USDC')?.value, '1 USDC');

    const unread = request('STELLAR', 'path_payment_strict_send', { sendAmount: '1', destMin: '2' });
    assert.equal(unread.kind, 'other', 'no assets named: nothing is made up');
  });

  check('a transaction the client built: the asset is read from the envelope, not from its summary', () => {
    const real = model.reviewFromBuild(builtPayment(new Asset('USDC', USDC_ISSUER), paymentLines), en, 'Transaction');
    assert.equal(real.kind, 'send');
    assert.equal(logoOf(real.from), USDC_LOGO);
    const fake = model.reviewFromBuild(builtPayment(new Asset('USDC', FAKE_ISSUER), paymentLines), en, 'Transaction');
    assert.equal(fake.from.asset, 'USDC');
    assert.equal(logoOf(fake.from), undefined);
    // The summary says USDC and the envelope pays XLM: the summary's code gets no identity.
    const mismatch = model.reviewFromBuild(builtPayment(Asset.native(), paymentLines), en, 'Transaction');
    assert.equal(mismatch.from.assetId, undefined);
    const smart = model.reviewFromBuild({ summary: builtPayment(Asset.native(), paymentLines).summary }, en, 'Transaction');
    assert.equal(smart.from.assetId, undefined, 'no envelope, no identity');
  });

  check("a ramp step's flow: what leaves the wallet is the token the request names", () => {
    const flow = {
      kind: 'bridge',
      from: { chain: 'SOLANA', asset: 'USDC', amount: '5' },
      to: { chain: 'POLYGON', asset: 'USDC', amount: '5' },
    };
    const known = request('SOLANA', 'cctp_burn', { flow, mint: USDC_MINT });
    assert.equal(logoOf(known.from), USDC_LOGO);
    assert.equal(logoOf(known.to), undefined, 'the other chain has no identity here');
    assert.equal(logoOf(request('SOLANA', 'cctp_burn', { flow }).from), undefined);
    assert.equal(logoOf(request('SOLANA', 'cctp_burn', { flow, mint: FAKE_MINT }).from), undefined);
  });

  check('the memo of a payment is in the details, with its kind when it is not text', () => {
    const payment = (memo) =>
      request('STELLAR', 'payment', { destination: DESTINATION, amount: '5', asset: { type: 'native' }, memo });
    const memoRow = (review) => review.rows.find((row) => row.label === en.rows.memo)?.value;
    assert.equal(memoRow(payment({ type: 'id', value: '4242' })), '4242 (id)');
    assert.equal(memoRow(payment({ type: 'text', value: 'rent' })), 'rent');
    assert.equal(memoRow(payment(undefined)), undefined);
  });

  check('a message and a recovery phrase export are reviewed for what they are', () => {
    const { confirmationReview } = load(`packages/${pkg}/src/components/confirm-modal/confirmation-review.ts`);
    const message = confirmationReview(
      { kind: 'sign_message', network: 'STELLAR', operation: 'sign_message', message: 'hi\nthere' },
      'en',
    );
    assert.equal(message.title, 'Sign a message');
    assert.equal(message.message, 'hi\nthere');
    assert.equal(message.from, undefined);
    const phrase = confirmationReview({ kind: 'export_wallet', network: 'STELLAR', operation: 'export_wallet' }, 'es');
    assert.equal(phrase.title, 'Mostrar la frase de recuperación');
    assert.match(phrase.lead, /frase de recuperación/);
  });
}

(async () => {
  const payment = (issuer) => ({
    id: 'c-1',
    kind: 'build_sign_submit',
    network: 'STELLAR',
    operation: 'payment',
    details: { destination: DESTINATION, amount: '5', asset: { type: 'credit_alphanum4', code: 'USDC', issuer } },
    confirm: () => undefined,
    reject: () => undefined,
  });
  const message = {
    id: 'c-2',
    kind: 'sign_message',
    network: 'STELLAR',
    operation: 'sign_message',
    message: 'I own this account',
    confirm: () => undefined,
    reject: () => undefined,
  };

  console.log('\n── web ConfirmModal ──────────────────────────────────────');
  {
    const context = { getClient: () => ({ onAuthStateChange: () => () => undefined }), styles: {}, network: 'testnet' };
    const load = loader({
      '../../context': { usePollar: () => context },
      '../../language': { useModalLanguage: () => 'en' },
      '../commons': { CopyButton: () => null, PollarModalFooter: () => null },
      '../PollarOverlay': { PollarOverlay: passthrough },
    });
    const { ConfirmModal } = load('packages/react/src/components/confirm-modal/ConfirmModal.tsx');

    const real = await mount(React.createElement(ConfirmModal, { confirmation: payment(USDC_ISSUER) }));
    check('the destination is in sight whole, before any details are opened', () =>
      assert.ok(real.text().includes(DESTINATION)),
    );
    check("Circle's USDC draws its logo, in the flow and by the title", () =>
      assert.equal(real.logos().filter((src) => src === USDC_LOGO).length, 2),
    );
    await real.unmount();

    const fake = await mount(React.createElement(ConfirmModal, { confirmation: payment(FAKE_ISSUER) }));
    check('a USDC from another issuer draws none', () => assert.ok(!fake.logos().includes(USDC_LOGO)));
    check('and still reads as what it calls itself', () => assert.match(fake.text(), /Send 5 USDC/));
    await fake.unmount();

    const signing = await mount(React.createElement(ConfirmModal, { confirmation: message }));
    check('a message is shown whole before it is signed', () => {
      assert.match(signing.text(), /Sign a message/);
      assert.ok(signing.text().includes('I own this account'));
    });
    await signing.unmount();
  }

  console.log('\n── React Native ConfirmModal ─────────────────────────────');
  {
    const context = {
      getClient: () => ({ onAuthStateChange: () => () => undefined }),
      styles: {},
      network: 'testnet',
      copyText: async () => undefined,
    };
    const load = loader({
      'react-native': reactNative,
      'react-native-svg': reactNativeSvg,
      '../../context': { usePollar: () => context },
      '../../language': { useModalLanguage: () => 'en' },
      '../commons': { PollarModalFooter: () => null, PollarOverlay: passthrough },
    });
    const { ConfirmModal } = load('packages/react-native/src/components/confirm-modal/ConfirmModal.tsx');

    const real = await mount(React.createElement(ConfirmModal, { confirmation: payment(USDC_ISSUER) }));
    check('the destination is in sight whole, before any details are opened', () =>
      assert.ok(real.text().includes(DESTINATION)),
    );
    check("Circle's USDC draws its logo", () => assert.ok(real.logos().includes(USDC_LOGO)));
    await real.unmount();

    const fake = await mount(React.createElement(ConfirmModal, { confirmation: payment(FAKE_ISSUER) }));
    check('a USDC from another issuer draws none', () => assert.ok(!fake.logos().includes(USDC_LOGO)));
    await fake.unmount();

    const signing = await mount(React.createElement(ConfirmModal, { confirmation: message }));
    check('a message is shown whole before it is signed', () => assert.ok(signing.text().includes('I own this account')));
    await signing.unmount();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
  console.log('Transaction review: token logos by identity, whole destinations, messages and exports, passed.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

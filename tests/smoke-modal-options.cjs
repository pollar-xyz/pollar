// @pollar smoke test - the options the open*Modal actions take in @pollar/react:
// each modal opens on them, an option the app or wallet cannot use falls back to
// the modal's default, opening on none after some leaves nothing behind, and
// onSuccess / onFunded hear the outcome once.
//
// Run with `node tests/smoke-modal-options.cjs` after `npm run build`.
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
globalThis.fetch = async () => new Response(JSON.stringify({ success: true, content: {} }));
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { PollarClient } = require('../packages/core/dist/index.js');
const { PollarProvider, usePollar } = require('../packages/react/dist/index.js');
const h = React.createElement;

const STELLAR = 'GBQ4ZKD7HMTNQOSWJRB7VP5PAKAQFGFUIGTDN2S4OOFE36QPLXZ2SRAN';
const SOLANA = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const USDC_ISSUER = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const balances = [
  { chain: 'STELLAR', type: 'native', code: 'XLM', balance: '100', available: '98', enabledInApp: true },
  {
    chain: 'STELLAR',
    type: 'credit_alphanum4',
    code: 'USDC',
    issuer: USDC_ISSUER,
    balance: '50',
    available: '50',
    enabledInApp: true,
  },
  { chain: 'SOLANA', type: 'native', code: 'SOL', balance: '2', available: '2', decimals: 9, enabledInApp: true },
];

function fixture(overrides = {}) {
  const client = new PollarClient({ apiKey: 'pub_mainnet_fixture', baseUrl: 'https://api.test', logLevel: 'silent' });
  const wallets = [
    { address: STELLAR, chain: 'STELLAR', custody: 'embedded' },
    { address: SOLANA, chain: 'SOLANA', custody: 'embedded' },
  ];
  let pushTx = () => {};
  const calls = [];
  client.getNetworkState = () => ({ step: 'connected', network: 'mainnet' });
  client.onNetworkStateChange = (cb) => {
    cb(client.getNetworkState());
    return () => {};
  };
  client.getWallet = () => wallets[0];
  client.getWallets = () => wallets;
  client.cosign.recovery.status = async () => ({ required: false, configured: false });
  client.onWalletBalanceStateChange = (cb) => {
    cb({ step: 'loaded', data: { balances } });
    return () => {};
  };
  client.onTransactionStateChange = (cb) => {
    pushTx = cb;
    cb({ step: 'idle' });
    return () => {};
  };
  Object.assign(client, {
    refreshWalletBalance: async () => {},
    refreshAssets: async () => {},
    resetTransactionState: () => {},
    fetchTxHistory: async (params) => {
      calls.push(['fetchTxHistory', params]);
    },
    sendPayment: async (params) => {
      calls.push(['sendPayment', params]);
      pushTx({ step: 'success', hash: 'hash-1' });
      pushTx({ step: 'success', hash: 'hash-1' });
      return { status: 'success', hash: 'hash-1' };
    },
    getEarnProviders: async () => ['defindex', 'blend'],
    getEarnOpportunities: async (provider) =>
      provider === 'blend'
        ? [
            { id: 'pool-a', name: 'Pool A', asset: { code: 'USDC', issuer: USDC_ISSUER }, apy: 5 },
            { id: 'pool-b', name: 'Pool B', asset: { code: 'USDC', issuer: USDC_ISSUER }, apy: 5 },
          ]
        : [{ id: 'vault-1', name: 'Vault 1', asset: { code: 'USDC', issuer: USDC_ISSUER }, apy: 5 }],
    getEarnPosition: async () => null,
    ...overrides,
  });
  return { client, calls };
}

async function mount(client) {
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
            application: { name: 'Fixture', network: 'mainnet', chains: ['STELLAR', 'SOLANA'] },
            styles: {},
          },
        },
        h(Host),
      ),
    );
  });
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));
  const open = async (name, options) => {
    await act(async () => (options === undefined ? ctx[name]() : ctx[name](options)));
    await settle();
  };
  const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
  const click = async (element) => {
    assert.ok(element, 'missing element');
    await act(async () => element.click());
    await settle();
  };
  const unmount = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { open, button, click, settle, unmount };
}

const value = (selector) => document.querySelector(selector)?.value;
const assetShown = () => document.querySelector('.pollar-send-asset-selector')?.textContent ?? '';

(async () => {
  // --- Send: prefilled, an unknown asset falls back, onSuccess once ---
  {
    const { client, calls } = fixture();
    const ui = await mount(client);
    await ui.open('openSendModal', {
      asset: 'usdc',
      destination: ' GDESTINATION ',
      amount: '5',
      memo: 'inv-1',
      memoType: 'text',
    });
    assert.match(assetShown(), /USDC/, 'the asset option');
    assert.equal(value('#pollar-send-amount'), '5');
    assert.equal(document.querySelector('.pollar-send-destination-input').value, 'GDESTINATION');
    assert.equal(value('#pollar-send-memo'), 'inv-1');

    await ui.open('openSendModal', { asset: 'DOGE', amount: 'ten' });
    assert.match(assetShown(), /XLM/, 'an asset the wallet does not hold falls back to the first');
    assert.equal(value('#pollar-send-amount'), '', 'an amount that is not a decimal is left out');

    await ui.open('openSendModal');
    assert.match(assetShown(), /XLM/);
    assert.equal(document.querySelector('.pollar-send-destination-input').value, '', 'no options: nothing from before');

    const sent = [];
    await ui.open('openSendModal', {
      chain: 'SOLANA',
      destination: SOLANA,
      amount: '1',
      onSuccess: (result) => sent.push(result),
    });
    assert.match(assetShown(), /SOL/, 'the chain option');
    await ui.click(ui.button('Continue'));
    assert.deepEqual(calls.at(-1), ['sendPayment', { chain: 'SOLANA', destination: SOLANA, amount: '1000000000' }]);
    assert.deepEqual(sent, [{ hash: 'hash-1' }], 'onSuccess once per hash');
    await ui.unmount();
    client.destroy();
  }

  // --- Earn: provider, opportunity, tab and amount; an unknown provider falls back ---
  {
    const { client } = fixture();
    const ui = await mount(client);
    await ui.open('openEarnModal', { provider: 'blend', opportunityId: 'pool-b', tab: 'withdraw', amount: '12.5' });
    assert.equal(document.querySelector('[data-active="true"]').textContent.trim(), 'Withdraw');
    assert.equal(value('#pollar-earn-amount'), '12.5');
    assert.match(document.body.textContent, /Pool B/);

    await ui.open('openEarnModal', { provider: 'aave', opportunityId: 'nope' });
    assert.equal(document.querySelector('[data-active="true"]').textContent.trim(), 'Deposit');
    assert.match(document.body.textContent, /Vault 1/, 'an unknown provider and opportunity fall back to the first');
    await ui.unmount();
    client.destroy();
  }

  // --- Receive and history: the chain option; one the app does not offer falls back ---
  {
    const { client, calls } = fixture();
    const ui = await mount(client);
    await ui.open('openReceiveModal', { chain: 'SOLANA' });
    assert.match(document.body.textContent, new RegExp(SOLANA.slice(0, 6)));
    await ui.open('openReceiveModal', { chain: 'POLYGON' });
    assert.match(document.body.textContent, new RegExp(STELLAR.slice(0, 6)), 'a chain the app lacks falls back');

    await ui.open('openTxHistoryModal', { chain: 'SOLANA' });
    assert.equal(calls.filter(([name]) => name === 'fetchTxHistory').at(-1)[1].chain, 'SOLANA');
    await ui.open('openTxHistoryModal');
    assert.equal(calls.filter(([name]) => name === 'fetchTxHistory').at(-1)[1].chain, 'STELLAR', 'no options: default');
    await ui.unmount();
    client.destroy();
  }

  // --- Swap: the sell and buy assets, a buy token that loads late, and the amount ---
  {
    let releaseCatalog;
    const catalog = new Promise((r) => (releaseCatalog = r));
    const quotes = [];
    const { client } = fixture({
      getSwapConfig: async () => ['soroswap'],
      getSolanaSwapConfig: async () => [],
      getSwapTokens: () => catalog,
      getSwapQuote: async (params) => {
        quotes.push(params);
        return [];
      },
    });
    client.onEnabledAssetsStateChange = (cb) => {
      cb({ step: 'loaded', data: { assets: balances.filter((b) => b.chain === 'STELLAR') } });
      return () => {};
    };
    const ui = await mount(client);
    await ui.open('openSwapModal', { sell: 'usdc', buy: 'AQUA', amount: '10' });
    await act(async () => releaseCatalog([{ code: 'AQUA', issuer: USDC_ISSUER.replace('GA5Z', 'GBNZ') }]));
    await act(async () => new Promise((r) => setTimeout(r, 500)));
    const last = quotes.at(-1);
    assert.equal(last.sellAsset.code, 'USDC', 'the sell option');
    assert.equal(last.buyAsset.code, 'AQUA', 'the buy option, once the catalog that has it loads');
    assert.equal(last.amount, '10');
    await ui.unmount();
    client.destroy();
  }

  // --- A Stellar swap: the confirmation and the outcome draw what is sold and the least that arrives ---
  {
    const usdc = { type: 'credit_alphanum4', code: 'USDC', issuer: USDC_ISSUER };
    // A contract call: its own details name a contract and a method, and neither side of the swap.
    const quote = {
      provider: 'aquarius',
      sellAsset: { type: 'native' },
      buyAsset: usdc,
      amountIn: '1',
      amountOut: '0.1',
      minReceived: '0.0995',
      priceImpactPct: '0.00',
      route: { hops: ['XLM', 'USDC'] },
      build: { operation: 'invoke_contract', params: { contractId: 'CROUTER', method: 'swap', args: [] } },
    };
    let pushConfirmations = () => {};
    let pushTx = () => {};
    const ask = (request) =>
      new Promise((resolve) => {
        const confirm = () => {
          pushConfirmations([]);
          resolve();
        };
        pushConfirmations([{ id: request.operation, kind: 'build_sign_submit', network: 'STELLAR', ...request, confirm }]);
      });
    const { client } = fixture({
      getSwapConfig: async () => ['aquarius'],
      getSolanaSwapOptions: async () => ({ venues: [], destinationChains: [] }),
      getSwapTokens: async () => [],
      getSwapQuote: async () => [quote],
      // What core's swap does for a custodial wallet: the trustline asks first, then the build.
      swap: async (accepted) => {
        await ask({ operation: 'change_trust', details: { asset: usdc } });
        await ask({ operation: accepted.build.operation, details: accepted.build.params });
        pushTx({ step: 'success', hash: 'hash-swap' });
        return { status: 'success', hash: 'hash-swap' };
      },
    });
    client.onConfirmationRequest = (cb) => {
      pushConfirmations = cb;
      cb([]);
      return () => {};
    };
    const subscribeTx = client.onTransactionStateChange;
    client.onTransactionStateChange = (cb) => {
      pushTx = cb;
      return subscribeTx(cb);
    };
    client.onEnabledAssetsStateChange = (cb) => {
      cb({ step: 'loaded', data: { assets: balances.filter((b) => b.chain === 'STELLAR') } });
      return () => {};
    };
    const ui = await mount(client);
    await ui.open('openSwapModal', { sell: 'XLM', buy: 'USDC', amount: '1' });
    await act(async () => new Promise((r) => setTimeout(r, 500)));
    await ui.click(document.querySelector('.pollar-modal-actions .pollar-btn-primary'));
    const review = () => document.querySelector('.pollar-tx-review')?.textContent ?? '';
    const title = () => document.querySelector('.pollar-swap-modal .pollar-modal-title')?.textContent ?? '';
    assert.match(title(), /USDC/, 'the trustline asks first, as itself');
    assert.doesNotMatch(review(), /0\.0995/, 'and is not drawn as the swap');
    await ui.click(ui.button('Confirm'));
    assert.equal(title(), 'Swap XLM for USDC', 'the confirmation names both assets');
    assert.match(review(), /1\s*XLM/, 'what is sold');
    assert.match(review(), /at least\s*0\.0995\s*USDC/, 'the least that arrives');
    await ui.click(ui.button('Confirm'));
    assert.equal(title(), 'Swap XLM for USDC', 'the outcome keeps the title');
    assert.match(review(), /1\s*XLM/);
    assert.match(review(), /0\.0995\s*USDC/, 'and both sides');
    await ui.click(ui.button('Show details'));
    assert.match(review(), /Aquarius/, 'the venue in the details');
    assert.match(review(), /hash-swap/, 'with the hash');
    await ui.unmount();
    client.destroy();
  }

  // --- Earn on Solana: the network option, APY after fees, an action the opportunity does not take ---
  {
    const withdrawals = [];
    const { client } = fixture({
      getSolanaEarnProviders: async () => ['aggregator'],
      getSolanaEarnOpportunities: async () => [
        {
          chain: 'SOLANA',
          provider: 'aggregator',
          id: 'opp-1',
          name: 'USDC vault',
          kind: 'vault',
          asset: { code: 'USDC', address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
          apy: 3.96,
          actions: ['withdraw'],
          paused: true,
          metadata: { protocol: null },
        },
      ],
      getSolanaEarnPosition: async () => ({
        chain: 'SOLANA',
        provider: 'aggregator',
        opportunityId: 'opp-1',
        address: SOLANA,
        balance: '10',
        principal: '9.5',
        profit: '0.5',
        withdrawUnit: 'asset',
        withdrawable: '10',
        apy: 3.9,
        stale: false,
      }),
      earnSolanaWithdraw: async (params) => {
        withdrawals.push(params);
        return { status: 'success', hash: 'sig-earn' };
      },
    });
    const ui = await mount(client);
    await ui.open('openEarnModal', { chain: 'SOLANA', tab: 'deposit' });
    assert.ok(document.querySelector('.pollar-network-pill'), 'a network selector when both chains offer Earn');
    assert.match(document.body.textContent, /APY after fees/);
    assert.match(document.body.textContent, /3\.90%/, 'the position APY, after fees');
    assert.match(document.body.textContent, /Earned after fees/);
    assert.match(document.body.textContent, /does not take deposits right now/);
    await ui.open('openEarnModal', { chain: 'SOLANA', tab: 'withdraw', amount: '1' });
    await ui.click(document.querySelector('.pollar-modal-actions .pollar-btn-primary'));
    assert.deepEqual(withdrawals, [{ opportunity: 'opp-1', amount: '1' }], 'a Solana withdrawal by opportunity and amount');
    await ui.unmount();
    client.destroy();
  }

  // --- Swap toward Polygon: the destination option, the fees, the delivery ---
  {
    const USDT_POLYGON = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
    const quotes = [];
    const swaps = [];
    let pushTx = () => {};
    const { client } = fixture({
      getSwapConfig: async () => [],
      getSwapTokens: async () => [],
      getSolanaSwapOptions: async () => ({ venues: ['jupiter', 'multichain'], destinationChains: ['POLYGON'] }),
      getSolanaSwapQuote: async (params) => {
        quotes.push(params);
        return [
          {
            chain: 'SOLANA',
            provider: 'multichain',
            inputMint: params.inputMint,
            outputMint: params.outputMint,
            inAmount: params.amount,
            outAmount: '149000000',
            minOut: '148000000',
            priceImpactPct: null,
            route: { hops: [] },
            destinationChain: 'POLYGON',
            outputSymbol: 'USDT',
            outputDecimals: 6,
            feeBreakdown: {
              charges: [{ kind: 'routing', amount: '5000', amountUsd: null, asset: 'input', symbol: 'USDC', decimals: 6 }],
              totalFeesUsd: 0.01,
              bridgeAndSlippageUsd: null,
            },
            expiresAt: new Date(Date.now() + 120_000).toISOString(),
          },
        ];
      },
      swapSolana: async (quote, opts) => {
        swaps.push(opts);
        pushTx({ step: 'success', hash: 'sig-swap' });
        return { status: 'success', hash: 'sig-swap' };
      },
      getSwapStatus: async (key) => ({
        idempotencyKey: key,
        status: 'CONFIRMED',
        phase: 'CONFIRMED',
        txHash: 'sig-swap',
        settlement: {
          status: 'COMPLETED',
          destinationChain: 'POLYGON',
          destinationAddress: '0xAae901C9cC8A88611C041BB4C1EEE81a895CB943',
          destinationToken: USDT_POLYGON,
          destinationTxHash: '0xabc',
          feeBreakdown: null,
          resolvedAt: null,
        },
      }),
    });
    client.onTransactionStateChange = (cb) => {
      pushTx = cb;
      cb({ step: 'idle' });
      return () => {};
    };
    client.onEnabledAssetsStateChange = (cb) => {
      cb({
        step: 'loaded',
        data: {
          assets: [{ chain: 'POLYGON', type: 'token', code: 'USDT', issuer: USDT_POLYGON, decimals: 6, enabledInApp: true }],
        },
      });
      return () => {};
    };
    const ui = await mount(client);
    await ui.open('openSwapModal', { chain: 'SOLANA', destinationChain: 'POLYGON', sell: 'SOL', buy: 'USDT', amount: '1' });
    await act(async () => new Promise((r) => setTimeout(r, 500)));
    assert.ok(
      document.querySelector('.pollar-select-trigger[aria-label="Receive on"][data-value="POLYGON"]'),
      'a Receive on selector',
    );
    const last = quotes.at(-1);
    assert.equal(last.destinationChain, 'POLYGON', 'quoted toward Polygon');
    assert.equal(last.outputMint, USDT_POLYGON, 'the ERC-20 address as the output');
    // The route's fees are details: they show once the details open.
    assert.doesNotMatch(document.body.textContent, /Routing fee/, 'the fees wait behind Show details');
    await ui.click(ui.button('Show details'));
    assert.match(document.body.textContent, /Routing fee/);
    assert.match(document.body.textContent, /Cross-chain route/);
    await ui.click(document.querySelector('.pollar-modal-actions .pollar-btn-primary'));
    await act(async () => new Promise((r) => setTimeout(r, 100)));
    assert.ok(swaps[0]?.idempotencyKey, 'the swap carries the key its status is read by');
    assert.match(document.body.textContent, /Delivered to your Polygon wallet/);
    await ui.unmount();
    client.destroy();
  }

  // --- Card: the funding panel, its amount, and onFunded ---
  {
    const funding = {
      id: 'f1',
      status: 'PENDING',
      amount: '20',
      chain: 'STELLAR',
      route: 'CCTP',
      createdAt: '2026-10-31T00:00:00Z',
    };
    const fundings = [];
    const { client } = fixture({
      getCardProviders: async () => [
        {
          id: 'coral',
          name: 'Card',
          fundingAssets: ['USDC'],
          supports: { freeze: false, terminate: false, physical: false, revealSecrets: false },
        },
      ],
      getCardHolder: async () => ({ kycStatus: 'APPROVED' }),
      getCardRequirements: async () => ({ steps: [], next: null }),
      getCards: async () => [{ id: 'card-1', last4: '4242', status: 'ACTIVE', type: 'VIRTUAL' }],
      getCardBalance: async () => ({ available: '0', currency: 'USD' }),
      getCardTransactions: async () => ({ transactions: [] }),
      listCardFundings: async () => [],
      getCardFundingRoutes: async () => [{ source: 'STELLAR', deposit: 'POLYGON', route: 'CCTP', wallet: 'GTEST' }],
      fundCard: async (params) => {
        fundings.push(params);
        return { status: 'sent', funding };
      },
    });
    const ui = await mount(client);
    const funded = [];
    await ui.open('openCardModal', { panel: 'fund', amount: '20', onFunded: (f) => funded.push(f.id) });
    assert.equal(value('#pollar-card-fund-amount'), '20', 'the funding panel opens with the amount');
    await ui.click(ui.button('Fund from my wallet'));
    assert.equal(fundings[0].amount, '20');
    assert.deepEqual(funded, ['f1']);

    await ui.open('openCardModal');
    assert.equal(document.querySelector('#pollar-card-fund-amount'), null, 'no options: the card screen');
    await ui.unmount();
    client.destroy();
  }

  // --- Card: "I am done" on an approval ends on the card, not on a spinner; the terms name no link the provider lacks ---
  {
    let holder = { kycStatus: 'NEEDS_ACTION', verificationLink: 'https://verify.example/x' };
    const reads = [];
    const provider = {
      id: 'issuer',
      name: 'Card',
      available: true,
      fundingAssets: ['USDC'],
      supports: { freeze: false, terminate: false, physical: false, revealSecrets: false },
    };
    const { client } = fixture({
      getCardProviders: async () => [provider],
      getCardHolder: async () => holder,
      getCardRequirements: async () => ({ steps: [], next: null, completed: 0, total: 0 }),
      getCards: async () => {
        reads.push('cards');
        return [{ id: 'card-1', last4: '4242', status: 'ACTIVE', type: 'VIRTUAL', nickname: 'Travel' }];
      },
      getCardBalance: async () => ({ available: '0', currency: 'USD' }),
      getCardTransactions: async () => ({ transactions: [] }),
      listCardFundings: async () => [],
      getCardOccupations: async () => [],
    });
    const ui = await mount(client);
    await ui.open('openCardModal');
    assert.ok(ui.button('I am done'), 'the verification is pending');
    assert.equal(reads.length, 0);
    holder = { kycStatus: 'APPROVED' };
    await ui.click(ui.button('I am done'));
    assert.deepEqual(reads, ['cards'], 'the approval reads the card');
    assert.equal(document.querySelector('.pollar-card-modal .pollar-loading-block'), null, 'no spinner is left');
    assert.match(document.querySelector('.pollar-card-modal').textContent, /Travel/);
    await ui.unmount();
    client.destroy();

    // The provider's own form: its terms are named, and linked only when the provider has a page for them.
    for (const termsUrl of [undefined, 'https://issuer.example/terms']) {
      const second = fixture({
        getCardProviders: async () => [{ ...provider, ...(termsUrl ? { termsUrl } : {}) }],
        getCardHolder: async () => ({ kycStatus: 'NOT_STARTED' }),
        getCardRequirements: async () => ({ steps: [], next: null, completed: 0, total: 0 }),
        getCardOccupations: async () => [],
        getUserProfile: () => null,
      });
      const form = await mount(second.client);
      await form.open('openCardModal');
      const terms = document.querySelector('.pollar-card-terms');
      assert.ok(terms, "the provider's form shows its terms");
      assert.doesNotMatch(terms.textContent, /demo/i, 'no demo wording');
      assert.match(terms.textContent, /Card terms of service\.$/);
      assert.equal(terms.querySelector('a')?.getAttribute('href') ?? null, termsUrl ?? null, 'a link only to a real page');
      await form.unmount();
      second.client.destroy();
    }
  }

  // --- Card: an issue that got no answer reads the cards before issuing is offered again ---
  {
    const cut = () => Object.assign(new Error('Request timed out after 30000ms'), { code: 'SDK_NETWORK_TIMEOUT' });
    let cards = [];
    let readFails = false;
    let issues = 0;
    let issued = false;
    const keys = [];
    const { client } = fixture({
      getCardProviders: async () => [{ id: 'issuer', name: 'Card', available: true, fundingAssets: ['USDC'], supports: {} }],
      getCardHolder: async () => ({ kycStatus: 'APPROVED' }),
      getCardRequirements: async () => ({ steps: [], next: null, completed: 0, total: 0 }),
      getCards: async () => {
        if (readFails) throw new TypeError('Failed to fetch');
        return cards;
      },
      getCardBalance: async () => ({ available: '0', currency: 'USD' }),
      getCardTransactions: async () => ({ transactions: [] }),
      listCardFundings: async () => [],
      issueCard: async (params) => {
        issues++;
        keys.push(params.idempotencyKey);
        if (issued) cards = [{ id: 'card-1', last4: '4242', status: 'ACTIVE', type: 'VIRTUAL', nickname: 'Travel' }];
        throw cut();
      },
    });
    const ui = await mount(client);
    await ui.open('openCardModal');
    const modal = () => document.querySelector('.pollar-card-modal');
    assert.ok(ui.button('Issue my card'));

    // The read after the cut fails too: nothing says whether a card exists, so issuing is not offered.
    readFails = true;
    await ui.click(ui.button('Issue my card'));
    assert.equal(ui.button('Issue my card') ?? null, null, 'no second issue while the cards are unread');
    assert.ok(ui.button('Check again'));
    assert.match(modal().textContent, /could not confirm whether your card was issued/);
    assert.equal(issues, 1);

    // A read that shows no card offers it again.
    readFails = false;
    await ui.click(ui.button('Check again'));
    assert.ok(ui.button('Issue my card'));

    // The cut request did issue the card: the read shows it and nothing is issued twice.
    issued = true;
    await ui.click(ui.button('Issue my card'));
    assert.equal(ui.button('Issue my card') ?? null, null);
    assert.match(modal().textContent, /Travel/);
    assert.equal(issues, 2);
    assert.match(keys[0], /^issue-/);
    assert.equal(keys[1], keys[0], 'the tap after no answer repeats the key of the first');
    await ui.unmount();
    client.destroy();
  }

  // --- Card: one key per card asked for, and an issue the server still holds unanswered ---
  {
    const cut = () => Object.assign(new Error('Request timed out after 30000ms'), { code: 'SDK_NETWORK_TIMEOUT' });
    const refused = (code, httpStatus) =>
      Object.assign(new Error(code), { name: 'PollarApiError', code, body: { code, httpStatus } });
    const card = { id: 'card-1', last4: '4242', status: 'ACTIVE', type: 'VIRTUAL', nickname: 'Travel' };
    let cards = [];
    let answer = () => {
      throw cut();
    };
    const keys = [];
    const { client } = fixture({
      getCardProviders: async () => [{ id: 'issuer', name: 'Card', available: true, fundingAssets: ['USDC'], supports: {} }],
      getCardHolder: async () => ({ kycStatus: 'APPROVED' }),
      getCardRequirements: async () => ({ steps: [], next: null, completed: 0, total: 0 }),
      getCards: async () => cards,
      getCardBalance: async () => ({ available: '0', currency: 'USD' }),
      getCardTransactions: async () => ({ transactions: [] }),
      listCardFundings: async () => [],
      issueCard: async (params) => {
        keys.push(params.idempotencyKey);
        return answer();
      },
    });
    // The 4 s between two sends of a key the server holds unanswered, run in 20 ms.
    const realSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 4000 ? 20 : ms, ...rest);
    const pause = (ms) => act(async () => new Promise((r) => realSetTimeout(r, ms)));
    try {
      const ui = await mount(client);
      await ui.open('openCardModal');
      const modal = () => document.querySelector('.pollar-card-modal');

      // No answer, twice: one key.
      await ui.click(ui.button('Issue my card'));
      await ui.click(ui.button('Issue my card'));
      assert.equal(keys.length, 2);
      assert.equal(keys[1], keys[0]);

      // A refusal says that key issued nothing: it still went with the key, and the next issue has its own.
      answer = () => {
        throw refused('SDK_CARDS_PROVIDER_REJECTED', 422);
      };
      await ui.click(ui.button('Issue my card'));
      assert.equal(keys[2], keys[0]);
      await ui.click(ui.button('Issue my card'));
      assert.notEqual(keys[3], keys[0]);

      // An issue that answered, with a read that does not show the card yet: the next one is a new card.
      answer = () => card;
      await ui.click(ui.button('Issue my card'));
      assert.notEqual(keys[4], keys[3], 'the refused issue before it gave up its key');
      await ui.click(ui.button('Issue my card'));
      assert.notEqual(keys[5], keys[4], 'a new key after a success');

      // The server holds the key with no card yet and never gets one: the key goes again a bounded number of
      // times, no failure shows meanwhile, and the next tap is a new issue.
      answer = () => {
        throw refused('SDK_CARDS_ISSUE_IN_PROGRESS', 409);
      };
      const before = keys.length;
      await ui.click(ui.button('Issue my card'));
      assert.match(ui.button('Issu').textContent, /Issuing/, 'still issuing while the key is sent again');
      assert.equal(modal().querySelector('.pollar-modal-error') ?? null, null, 'not a failure');
      await pause(400);
      assert.equal(keys.length, before + 6, 'the first send and five repeats, then no more');
      assert.equal(new Set(keys.slice(before)).size, 1, 'all with the one key');
      assert.match(modal().textContent, /could not confirm that your card was issued/);
      assert.doesNotMatch(modal().textContent, /SDK_CARDS_ISSUE_IN_PROGRESS/);
      await pause(200);
      assert.equal(keys.length, before + 6);

      // The next tap is a new key; the server holds that one too, and this time a read shows the card.
      let reads = 0;
      client.getCards = async () => (++reads >= 2 ? [card] : []);
      await ui.click(ui.button('Issue my card'));
      await pause(200);
      assert.notEqual(keys[before + 6], keys[before]);
      assert.match(modal().textContent, /Travel/);
      assert.equal(ui.button('Issue my card') ?? null, null);
      assert.equal(keys.length, before + 8, 'nothing is sent once a read shows the card');
      await ui.unmount();
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
    client.destroy();
  }

  // --- Custody migration: a move that got no answer, or that the server says already runs, is not offered again
  // while its state is read on an interval ---
  {
    const wallet = {
      chain: 'SOLANA',
      address: SOLANA,
      required: true,
      status: 'NONE',
      addressChanges: true,
      newAddress: null,
      error: null,
    };
    let state = { required: true, toCustody: 'COSIGNED', choice: false, wallets: [wallet] };
    const session = { clientSessionId: 's1', wallet: { address: STELLAR } };
    const { client } = fixture({
      getAuthState: () => ({ step: 'authenticated', session }),
      onAuthStateChange: (cb) => {
        cb({ step: 'authenticated', session });
        return () => {};
      },
    });
    // The provider opens wallet recovery after a move.
    client.cosign.recovery.status = async () => ({
      required: false,
      configured: true,
      email: { address: null, verified: false },
      passkeys: [],
      devices: [],
    });
    client.cosign.devices = async () => ({ devices: [], enrollments: [] });
    let reads = 0;
    client.cosign.custodyMigration = async () => {
      reads++;
      return state;
    };
    let moves = 0;
    let refusal = () => Object.assign(new Error('Request timed out after 90000ms'), { code: 'SDK_NETWORK_TIMEOUT' });
    client.cosign.migrateWallets = async () => {
      moves++;
      throw refusal();
    };
    // The 5 s between two reads of the state, run in 80 ms.
    const realSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 5000 ? 80 : ms, ...rest);
    const pause = (ms) => act(async () => new Promise((r) => realSetTimeout(r, ms)));
    try {
      const ui = await mount(client);
      await ui.settle();
      const modal = () => document.querySelector('.pollar-recovery-modal');
      const notice = () => modal().querySelector('.pollar-recovery-error').textContent;
      assert.ok(ui.button('Move my wallets'), 'the move is asked for');
      const before = reads;
      await ui.click(ui.button('Move my wallets'));
      assert.equal(reads, before + 1, 'the state is read again after the cut');
      assert.match(notice(), /Your funds may still be moving.*We are checking/);
      assert.doesNotMatch(modal().textContent, /timed out/);
      assert.equal(ui.button('Move my wallets') ?? null, null, 'the move is not offered while it may be running');
      assert.equal(ui.button('Moving your wallets').disabled, true);
      assert.equal(ui.button('Log out').disabled, false, 'the way out stays');
      await ui.click(ui.button('Moving your wallets'));
      assert.equal(moves, 1, 'a tap on the held button starts nothing');

      // Still running on the next reads, then failed: the move comes back with the server's reason.
      state = { ...state, wallets: [{ ...wallet, status: 'PENDING' }] };
      await pause(250);
      assert.ok(reads > before + 1, 'the state is read on an interval');
      assert.equal(ui.button('Move my wallets') ?? null, null);
      state = { ...state, wallets: [{ ...wallet, status: 'FAILED', error: 'The sponsor has no reserve.' }] };
      await pause(250);
      assert.equal(ui.button('Move my wallets').disabled, false);
      assert.match(notice(), /The last attempt did not finish: The sponsor has no reserve\. What did not move/);

      // The server refuses a second move of a wallet it is already moving: the same notice, never a failure.
      refusal = () =>
        Object.assign(new Error('SDK_CUSTODY_MIGRATION_IN_PROGRESS'), {
          name: 'PollarApiError',
          code: 'SDK_CUSTODY_MIGRATION_IN_PROGRESS',
          body: { message: 'This wallet is already moving.' },
        });
      state = { ...state, wallets: [{ ...wallet, status: 'PENDING' }] };
      await ui.click(ui.button('Move my wallets'));
      assert.equal(moves, 2);
      assert.match(notice(), /Your funds may still be moving.*We are checking/);
      assert.doesNotMatch(modal().textContent, /already moving/);
      assert.equal(ui.button('Move my wallets') ?? null, null);

      // The run the server was on finishes: a read says so and the modal closes, and the reads stop with it.
      state = { ...state, required: false, wallets: [{ ...wallet, required: false, status: 'DONE' }] };
      await pause(250);
      assert.equal(document.querySelector('.pollar-recovery-modal .pollar-recovery-error') ?? null, null);
      assert.equal(ui.button('Move my wallets') ?? null, null);
      assert.equal(moves, 2);

      // A modal closed while the state is still being read stops reading it.
      await ui.unmount();
      state = { required: true, toCustody: 'COSIGNED', choice: false, wallets: [wallet] };
      refusal = () => Object.assign(new Error('Request timed out after 90000ms'), { code: 'SDK_NETWORK_TIMEOUT' });
      const second = await mount(client);
      await second.settle();
      await second.click(second.button('Move my wallets'));
      await pause(250);
      await second.unmount();
      const atUnmount = reads;
      await pause(300);
      assert.equal(reads, atUnmount, 'no read after the modal is gone');
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
    client.destroy();
  }

  // --- Card: a failed read of the steps is a load error with a retry, never "no steps" ---
  {
    const provider = {
      id: 'issuer',
      name: 'Card',
      available: true,
      fundingAssets: ['USDC'],
      supports: { freeze: false, terminate: false, physical: false, revealSecrets: false },
    };
    const failure = (body) => Object.assign(new Error('failed'), { name: 'PollarApiError', code: body.code ?? 'failed', body });
    let outcome = () => {
      throw failure({ code: 'INTERNAL_SERVER_ERROR', httpStatus: 500 });
    };
    let reads = 0;
    const { client } = fixture({
      getCardProviders: async () => [provider],
      getCardHolder: async () => null,
      getCardRequirements: async () => {
        reads++;
        return outcome();
      },
      getCardOccupations: async () => [],
      getUserProfile: () => null,
    });
    const ui = await mount(client);
    await ui.open('openCardModal');
    const modal = () => document.querySelector('.pollar-card-modal');
    assert.ok(ui.button('Try again'), 'a failed read of the steps offers a retry');
    assert.ok(modal().querySelector('.pollar-modal-error'), 'and says the card could not load');
    assert.equal(modal().querySelector('.pollar-loading-block'), null, 'with no spinner beside the error');
    assert.equal(
      modal().querySelectorAll('.pollar-btn-primary').length,
      1,
      'the sign-up is not offered while the steps are unknown',
    );
    const next = { type: 'FORM', optionId: 'form-1', position: 1, completed: 0, total: 1 };
    const steps = [{ position: 1, type: 'FORM', optionIds: ['form-1'], completed: false }];
    outcome = () => ({ cardProviderId: 'issuer', steps, next, completed: 0, total: 1 });
    await ui.click(ui.button('Try again'));
    assert.equal(reads, 2, 'the retry reads the steps again');
    assert.equal(ui.button('Try again') ?? null, null);
    assert.match(modal().textContent, /0 of 1 step done/, 'the steps the read answered are shown');
    await ui.unmount();
    client.destroy();

    // A server without the steps route (a 404 that names no code) has no steps: the modal goes on.
    const old = fixture({
      getCardProviders: async () => [provider],
      getCardHolder: async () => null,
      getCardRequirements: async () => {
        throw failure({ httpStatus: 404 });
      },
      getCardOccupations: async () => [],
      getUserProfile: () => null,
    });
    const second = await mount(old.client);
    await second.open('openCardModal');
    assert.equal(second.button('Try again') ?? null, null, 'no route for the steps is not a failure');
    assert.equal(modal().querySelector('.pollar-modal-error'), null);
    assert.equal(modal().querySelector('.pollar-loading-block'), null);
    await second.unmount();
    old.client.destroy();
  }

  // --- Earn: a balance that could not be read blocks the deposit; one not read yet does not ---
  {
    const unreadable = balances.map((b) => (b.code === 'USDC' ? { ...b, balance: null, available: null } : b));
    const { client } = fixture();
    client.onWalletBalanceStateChange = (cb) => {
      cb({ step: 'loaded', data: { balances: unreadable } });
      return () => {};
    };
    const ui = await mount(client);
    await ui.open('openEarnModal', { provider: 'blend', opportunityId: 'pool-a', tab: 'deposit', amount: '5' });
    const submit = () => document.querySelector('.pollar-modal-actions .pollar-btn-primary');
    assert.equal(submit().disabled, true, 'a deposit against a balance nobody could read is blocked');
    assert.match(document.body.textContent, /Balance unavailable/);
    await ui.open('openEarnModal', { provider: 'blend', opportunityId: 'pool-a', tab: 'withdraw', amount: '5' });
    assert.doesNotMatch(document.body.textContent, /Balance unavailable/, 'a withdrawal does not read the wallet balance');
    await ui.unmount();
    client.destroy();

    const pending = fixture();
    pending.client.onWalletBalanceStateChange = (cb) => {
      cb({ step: 'loading' });
      return () => {};
    };
    const waiting = await mount(pending.client);
    await waiting.open('openEarnModal', { provider: 'blend', opportunityId: 'pool-a', tab: 'deposit', amount: '5' });
    assert.equal(submit().disabled, false, 'a balance not read yet blocks nothing');
    assert.doesNotMatch(document.body.textContent, /Balance unavailable/);
    await waiting.unmount();
    pending.client.destroy();
  }

  console.log(
    'Modal options: send (prefill, fallback, reset, onSuccess once), earn (provider, opportunity, tab, amount, fallback), receive and history (chain, fallback), swap (assets, late catalog, amount), a Stellar swap (both sides in the confirmation and the outcome), Solana earn (network, APY after fees, actions), swap toward Polygon (destination, fees, delivery), card (fund panel, onFunded, an approval that ends on the card, terms without a placeholder link, an issue with no answer, one key per card asked for, an issue the server holds unanswered, a failed read of the steps), a custody move with no answer or already running (held, read on an interval, failed, moved), earn against an unreadable balance passed.',
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

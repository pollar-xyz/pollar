// The two wallet adapters, from their built output.
//
// Stellar Wallets Kit adapter: the kit is replaced by a recorder, so the checks
// are about what the adapter asks of it (the network on every signature, whose
// address it reports, which modules a second call builds adapters for).
//
// Solana Wallet Standard adapter: fake wallets in the real Wallet Standard
// registry (which account a signature uses after the wallet switches, and the
// list handed out when a wallet registers late).
const assert = require('node:assert/strict');
const Module = require('node:module');

// The registry listens for wallets on `window`; the adapters only check that it exists.
globalThis.window = new EventTarget();

const TESTNET = 'Test SDF Network ; September 2015';
const PUBLIC = 'Public Global Stellar Network ; September 2015';

const kitCalls = [];
const kit = {
  selected: null,
  activeAddress: null,
  initParams: null,
};
class StellarWalletsKit {
  static init(params) {
    kit.initParams = params;
  }
  static get selectedModule() {
    if (!kit.selected) throw new Error('no module selected');
    return kit.initParams.modules.find((m) => m.productId === kit.selected);
  }
  static setWallet(id) {
    if (!kit.initParams.modules.some((m) => m.productId === id)) throw new Error(`unknown module ${id}`);
    kit.selected = id;
  }
  static async fetchAddress() {
    kit.activeAddress = `G_${kit.selected.toUpperCase()}`;
    return { address: kit.activeAddress };
  }
  static async getAddress() {
    return { address: kit.activeAddress };
  }
  static async signTransaction(xdr, opts) {
    kitCalls.push({ method: 'signTransaction', wallet: kit.selected, opts });
    return { signedTxXdr: `${xdr}:signed` };
  }
  static async signAuthEntry(entry, opts) {
    kitCalls.push({ method: 'signAuthEntry', wallet: kit.selected, opts });
    return { signedAuthEntry: `${entry}:signed` };
  }
  static async signMessage(message, opts) {
    kitCalls.push({ method: 'signMessage', wallet: kit.selected, opts });
    return { signedMessage: `${message}:signed`, signerAddress: kit.activeAddress };
  }
  static async disconnect() {}
  static async refreshSupportedWallets() {
    return kit.initParams.modules.map((m) => ({ id: m.productId, isAvailable: true }));
  }
}
const moduleClass = (id) =>
  class {
    productId = id;
    productName = id;
    productIcon = `https://icons.test/${id}.png`;
  };
const KIT = '@creit.tech/stellar-wallets-kit';
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === KIT) return { StellarWalletsKit, Networks: { TESTNET, PUBLIC } };
  if (request.startsWith(`${KIT}/modules/`)) {
    const id = request.slice(`${KIT}/modules/`.length);
    return new Proxy({}, { get: () => moduleClass(id) });
  }
  return load.call(this, request, ...rest);
};

const { stellarWalletsKitAdapters } = require('../packages/stellar-wallets-kit-adapter/dist/index.js');
const {
  SolanaWalletStandardAdapter,
  onSolanaWalletsChange,
  solanaWalletStandardAdapters,
} = require('../packages/solana-wallet-standard-adapter/dist/index.js');
const { getWallets } = require('@wallet-standard/app');

async function stellarWalletsKit() {
  const warnings = [];
  const logger = { ...console, warn: (...args) => warnings.push(args.join(' ')) };
  const adapters = stellarWalletsKitAdapters({ network: TESTNET, logger });
  assert.equal(adapters.length, 12, 'one adapter per default module');
  assert.equal(kit.initParams.modules.length, 12);
  assert.equal(kit.initParams.network, TESTNET);

  const xbull = adapters.find((a) => a.type === 'xbull');
  const lobstr = adapters.find((a) => a.type === 'lobstr');

  // Every signature names the network the kit was initialised with.
  await xbull.connect();
  await xbull.signTransaction('AAAA');
  await xbull.signAuthEntry('BBBB', { accountToSign: 'G_OTHER' });
  await xbull.signStellarMessage('hello');
  assert.deepEqual(
    kitCalls.map((c) => [c.method, c.wallet, c.opts.networkPassphrase, c.opts.address]),
    [
      ['signTransaction', 'xbull', TESTNET, undefined],
      ['signAuthEntry', 'xbull', TESTNET, 'G_OTHER'],
      ['signMessage', 'xbull', TESTNET, undefined],
    ],
  );
  await assert.rejects(xbull.signTransaction('AAAA', { networkPassphrase: PUBLIC }), /does not match the network/);

  // The kit keeps one active address. A wallet that never connected does not
  // report another wallet's.
  assert.equal(await xbull.getPublicKey(), 'G_XBULL');
  assert.equal(await lobstr.getPublicKey(), null, 'xBull is the selected module, so Lobstr has no address');
  await lobstr.connect();
  assert.equal(await lobstr.getPublicKey(), 'G_LOBSTR');
  assert.equal(await xbull.getPublicKey(), 'G_XBULL', 'the address it connected with');

  // A second call cannot change the modules the kit holds.
  const Extra = moduleClass('ledger');
  const second = stellarWalletsKitAdapters({ network: TESTNET, logger, modules: [new Extra()] });
  assert.equal(second.length, 12, 'adapters for the modules the kit was initialised with');
  assert.ok(!second.some((a) => a.type === 'ledger'));
  assert.equal(warnings.filter((w) => /another list of modules/.test(w)).length, 1);
  assert.equal(stellarWalletsKitAdapters({ network: TESTNET, logger }).length, 12);
  assert.equal(warnings.length, 1, 'the same call again warns about nothing');
}

/**
 * `signs` picks what the wallet can sign a login with: `'signIn'` (native Sign In With Solana), `'signMessage'`
 * or neither.
 */
function fakeSolanaWallet(name, addresses, signs = []) {
  const account = (address) => ({ address, publicKey: new Uint8Array(32), chains: ['solana:devnet'], features: [] });
  const wallet = {
    version: '1.0.0',
    name,
    icon: 'data:image/png;base64,AAAA',
    chains: ['solana:devnet'],
    accounts: [],
    signedWith: [],
    signIns: [],
    messages: [],
    switchTo(address) {
      wallet.accounts = [account(address)];
    },
    features: {
      'standard:connect': {
        version: '1.0.0',
        connect: async () => {
          wallet.accounts = addresses.map(account);
          return { accounts: wallet.accounts };
        },
      },
      'solana:signTransaction': {
        version: '1.0.0',
        signTransaction: async ({ account: signer, transaction }) => {
          wallet.signedWith.push(signer.address);
          return [{ signedTransaction: transaction }];
        },
      },
      ...(signs.includes('signIn') && {
        'solana:signIn': {
          version: '1.0.0',
          signIn: async (input) => {
            wallet.signIns.push(input);
            wallet.accounts = addresses.map(account);
            return [
              {
                account: wallet.accounts[0],
                signedMessage: new Uint8Array([1, 2, 3]),
                signature: new Uint8Array([4, 5, 6]),
                signatureType: 'ed25519',
              },
            ];
          },
        },
      }),
      ...(signs.includes('signMessage') && {
        'solana:signMessage': {
          version: '1.0.0',
          signMessage: async ({ account: signer, message }) => {
            wallet.messages.push({ address: signer.address, text: new TextDecoder().decode(message) });
            return [{ signedMessage: message, signature: new Uint8Array([7, 8, 9]) }];
          },
        },
      }),
    },
  };
  return wallet;
}

async function solanaWalletStandard() {
  const registry = getWallets();
  const phantom = fakeSolanaWallet('Phantom', ['SoL1']);
  registry.register(phantom);
  registry.register({ ...fakeSolanaWallet('EvmOnly', []), chains: ['eip155:1'] });

  const first = solanaWalletStandardAdapters();
  assert.deepEqual(
    first.map((a) => [a.type, a.chain, a.meta.group]),
    [['solana:Phantom', 'SOLANA', 'Solana Wallet']],
    'only wallets with a Solana chain',
  );

  // A wallet that registers after the list was built reaches the listener.
  const lists = [];
  const stop = onSolanaWalletsChange((adapters) => lists.push(adapters.map((a) => a.type)));
  registry.register({ ...fakeSolanaWallet('EvmLate', []), chains: ['eip155:1'] });
  assert.deepEqual(lists, [], 'a wallet of another chain changes nothing');
  const unregister = registry.register(fakeSolanaWallet('Solflare', ['SoL2']));
  assert.deepEqual(lists, [['solana:Phantom', 'solana:Solflare']]);
  unregister();
  assert.deepEqual(lists[1], ['solana:Phantom'], 'and so does one that goes away');
  stop();
  registry.register(fakeSolanaWallet('Backpack', ['SoL3']));
  assert.equal(lists.length, 2, 'nothing after the listener stopped');
  assert.deepEqual(onSolanaWalletsChange(() => {}, { wallets: ['Phantom'] })(), undefined);

  // The adapter signs with the account the wallet lists, not the one it connected with.
  const adapter = new SolanaWalletStandardAdapter(phantom, 'solana:Phantom', { label: 'Phantom' });
  assert.deepEqual(await adapter.connect(), { address: 'SoL1' });
  await adapter.signSolanaTransaction(new Uint8Array([1]));
  phantom.switchTo('SoL9');
  assert.equal(await adapter.getPublicKey(), 'SoL9');
  await adapter.signSolanaTransaction(new Uint8Array([1]));
  assert.deepEqual(phantom.signedWith, ['SoL1', 'SoL9']);
  // A wallet that lists nothing (locked) keeps the connected account.
  phantom.accounts = [];
  assert.equal(await adapter.getPublicKey(), 'SoL9');

  // Sign In With Solana, the input the server issues for a wallet login.
  const input = {
    domain: 'app.example',
    statement: 'Sign in to Example.',
    uri: 'https://app.example',
    version: '1',
    chainId: 'devnet',
    nonce: 'n0nce123',
    issuedAt: '2026-12-29T00:00:00.000Z',
    resources: ['https://app.example/terms'],
  };

  // A wallet with `solana:signIn` signs the input itself, and the bytes come back as plain arrays.
  const native = fakeSolanaWallet('Native', ['SoLnative'], ['signIn', 'signMessage']);
  const nativeAdapter = new SolanaWalletStandardAdapter(native, 'solana:Native', { label: 'Native' });
  assert.equal(nativeAdapter.supportsSignIn, true);
  const signedIn = await nativeAdapter.signIn(input);
  assert.deepEqual(native.signIns, [input], 'the wallet got the input as issued');
  assert.deepEqual(native.messages, [], 'and no message was signed beside it');
  assert.equal(signedIn.account.address, 'SoLnative');
  assert.deepEqual([...signedIn.signedMessage], [1, 2, 3]);
  assert.deepEqual([...signedIn.signature], [4, 5, 6]);
  assert.equal(signedIn.signatureType, 'ed25519');
  assert.equal(await nativeAdapter.getPublicKey(), 'SoLnative', 'the account that signed in is the connected one');

  // A wallet with only `solana:signMessage` signs the same sign-in as its message text, to the letter.
  const plain = fakeSolanaWallet('Plain', ['SoLplain'], ['signMessage']);
  const plainAdapter = new SolanaWalletStandardAdapter(plain, 'solana:Plain', { label: 'Plain' });
  assert.equal(plainAdapter.supportsSignIn, false);
  await plainAdapter.connect();
  const fallback = await plainAdapter.signIn(input);
  const text = [
    'app.example wants you to sign in with your Solana account:',
    'SoLplain',
    '',
    'Sign in to Example.',
    '',
    'URI: https://app.example',
    'Version: 1',
    'Chain ID: devnet',
    'Nonce: n0nce123',
    'Issued At: 2026-12-29T00:00:00.000Z',
    'Resources:',
    '- https://app.example/terms',
  ].join('\n');
  assert.deepEqual(plain.messages, [{ address: 'SoLplain', text }]);
  assert.equal(new TextDecoder().decode(fallback.signedMessage), text, 'the signed message is that text');
  assert.deepEqual([...fallback.signature], [7, 8, 9]);
  assert.equal(fallback.account.address, 'SoLplain');

  // A wallet with neither cannot sign a login: it throws, and says which feature is missing.
  const mute = fakeSolanaWallet('Mute', ['SoLmute']);
  const muteAdapter = new SolanaWalletStandardAdapter(mute, 'solana:Mute', { label: 'Mute' });
  await muteAdapter.connect();
  await assert.rejects(() => muteAdapter.signIn(input), /does not support solana:signMessage/);
}

(async () => {
  await stellarWalletsKit();
  await solanaWalletStandard();
  console.log(
    'wallet adapters: the kit adapter names the network and its own address; the Solana one follows the wallet and signs in natively, by message, or not at all.',
  );
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

// The on-chain readiness of the wallet, between a tab's own checks and the row
// another tab wrote. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Call, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { transactionErrorMessage } from '../src/lib/tx-error-messages';
import { walletNotReadyReason } from '../src/lib/wallet-not-ready';
import { isWalletNotReady, WALLET_FAILED_REASON } from '../src/types';

type Internals = {
  _session: { wallet: { provisioning?: string } } | null;
  _restoreSession: () => Promise<void>;
  _provisioningWatchGen: number | null;
  _provisioningTimer: unknown;
};

const wallet = (provisioning: string) => ({ type: 'internal', address: 'GABC', provisioning });

async function start(provisioning: string, respond: (call: Call) => Response | Promise<Response>) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ wallet: wallet(provisioning) })));
  const made = makeClient(respond, { storage });
  await made.client.ready();
  await settle();
  return made;
}

test('a check issued before another tab wrote READY does not walk the wallet back to CREATING', async () => {
  let answer: ((response: Response) => void) | null = null;
  const made = await start('CREATING', (call) => {
    if (call.path !== '/wallet/state') return json({ success: true, content: {} });
    return new Promise<Response>((resolve) => (answer = resolve));
  });
  const internals = made.client as unknown as Internals;
  const seen: string[] = [];
  made.client.onWalletStateChange((value) => seen.push(value));

  const check = made.client.refreshWalletState();
  await settle();
  // The other tab's check found the account, and its row reaches this one.
  made.storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ wallet: wallet('READY') })));
  await internals._restoreSession();
  assert.equal(internals._session?.wallet.provisioning, 'READY');

  answer!(json({ success: true, content: { provisioning: 'CREATING' } }));
  assert.equal(await check, 'READY', 'the caller is told what the wallet reports now');
  assert.equal(internals._session?.wallet.provisioning, 'READY');
  assert.deepEqual(seen, ['CREATING', 'READY']);
  made.client.destroy();
});

test('a FAILED wallet read back as CREATING is watched until it lands', async () => {
  let state = 'FAILED';
  const made = await start('FAILED', (call) =>
    call.path === '/wallet/state'
      ? json({ success: true, content: { provisioning: state } })
      : json({ success: true, content: {} }),
  );
  const internals = made.client as unknown as Internals;
  assert.equal(internals._provisioningWatchGen, null, 'nothing watches a FAILED wallet');

  // The server's resume put the creation back in its queue.
  state = 'CREATING';
  assert.equal(await made.client.refreshWalletState(), 'CREATING');

  assert.notEqual(internals._provisioningWatchGen, null, 'the watch is armed');
  assert.ok(internals._provisioningTimer, 'and its first check is scheduled');
  made.client.destroy();
});

test('a wallet that waits for its app to fund it is restored as such, and nothing polls for it', async () => {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ wallet: { ...wallet('FAILED'), unfunded: true } })));
  const made = makeClient(() => json({ success: true, content: {} }), { storage });
  await made.client.ready();
  await settle();
  const internals = made.client as unknown as Internals;
  assert.equal(made.client.getWallet()?.provisioning, 'FAILED');
  assert.equal(made.client.getWallet()?.unfunded, true);
  assert.equal(internals._provisioningWatchGen, null, 'no creation is in flight to watch');
  assert.equal(internals._provisioningTimer, null);
  made.client.destroy();
});

test('a stored wallet whose unfunded is not a boolean is not a session', async () => {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ wallet: { ...wallet('FAILED'), unfunded: 'yes' } })));
  const made = makeClient(() => json({ success: true, content: {} }), { storage });
  await made.client.ready();
  assert.equal(made.client.getWallet(), null);
  made.client.destroy();
});

test('the wallet state says a FAILED wallet only waits for funding, and READY clears it', async () => {
  let content: Record<string, unknown> = {};
  const made = await start('FAILED', (call) =>
    call.path === '/wallet/state' ? json({ success: true, content }) : json({ success: true, content: {} }),
  );
  const seen: string[] = [];
  made.client.onWalletStateChange((value) => seen.push(`${value}:${made.client.getWallet()?.unfunded ?? false}`));
  assert.equal(made.client.getWallet()?.unfunded, undefined, 'a server that never sends the flag leaves it out');

  content = { provisioning: 'FAILED', unfunded: true };
  assert.equal(await made.client.refreshWalletState(), 'FAILED');
  assert.equal(made.client.getWallet()?.unfunded, true);
  assert.equal(JSON.parse(made.storage.data.get(await sessionKey())!).wallet.unfunded, true, 'and it is persisted');
  assert.equal((made.client as unknown as Internals)._provisioningWatchGen, null, 'nothing polls for it');

  // The app funded it.
  content = { provisioning: 'READY' };
  assert.equal(await made.client.refreshWalletState(), 'READY');
  assert.equal(made.client.getWallet()?.unfunded, undefined);
  assert.equal('unfunded' in JSON.parse(made.storage.data.get(await sessionKey())!).wallet, false);
  assert.deepEqual(seen, ['FAILED:false', 'FAILED:true', 'READY:false']);
  made.client.destroy();
});

test('a transaction refused because the wallet is unfunded says so, and the session learns it', async () => {
  const made = await start('READY', (call) => {
    if (call.path === '/wallet/state') return json({ success: true, content: { provisioning: 'FAILED', unfunded: true } });
    if (call.path === '/tx/build')
      return json(
        {
          success: false,
          code: 'SDK_WALLET_NOT_READY',
          message: 'Your wallet is not active on the network yet: the app has not funded it.',
          provisioning: 'FAILED',
          reason: 'unfunded',
        },
        409,
      );
    return json({ success: true, content: {} });
  });
  const outcome = await made.client.buildTx('payment', {
    destination: 'GDEST',
    amount: '1',
    asset: { type: 'native' },
  } as never);
  assert.equal(outcome.status, 'error');
  assert.equal(outcome.status === 'error' && outcome.code, 'SDK_WALLET_NOT_READY');
  assert.equal(outcome.status === 'error' && outcome.details, 'unfunded');
  assert.equal(isWalletNotReady(outcome), true);
  await settle();
  assert.equal(made.client.getWallet()?.provisioning, 'FAILED');
  assert.equal(made.client.getWallet()?.unfunded, true);
  made.client.destroy();
});

test('an unfunded wallet reads as waiting for the app, in each language, and a wallet being created as before', () => {
  assert.match(transactionErrorMessage('SDK_WALLET_NOT_READY', 'unfunded', 'en'), /waiting for the app to activate it/);
  assert.match(transactionErrorMessage('SDK_WALLET_NOT_READY', 'unfunded', 'es'), /esperando a que la app la active/);
  assert.match(transactionErrorMessage('SDK_WALLET_NOT_READY', 'unfunded', 'pt'), /aguardando o app/);
  assert.match(transactionErrorMessage('SDK_WALLET_NOT_READY', null, 'en'), /still being set up/);
  assert.match(transactionErrorMessage('SDK_WALLET_NOT_READY', 'Your wallet is being created.', 'en'), /still being set up/);
});

test('a wallet created unfunded carries the flag from the answer that created it', async () => {
  const storage = memoryStorage();
  const none = { type: 'internal', provider: 'email', address: null, chain: 'STELLAR', provisioning: 'NONE' };
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow({ wallet: none, wallets: [] })));
  const created = {
    type: 'internal',
    provider: 'email',
    address: 'GNEW',
    chain: 'STELLAR',
    provisioning: 'FAILED',
    unfunded: true,
  };
  const made = makeClient(
    (call) =>
      call.path === '/wallet/provision'
        ? json({ success: true, content: { created: true, wallet: created, wallets: [created] } }, 201)
        : json({ success: true, content: {} }),
    { storage },
  );
  await made.client.ready();
  await settle();
  const info = await made.client.createWallet();
  assert.equal(info.address, 'GNEW');
  assert.equal(info.provisioning, 'FAILED');
  assert.equal(info.unfunded, true);
  assert.equal(made.client.getWallets()[0]?.unfunded, true);
  assert.equal((made.client as unknown as Internals)._provisioningWatchGen, null, 'nothing polls for it');
  made.client.destroy();
});

test('a transaction refused for a wallet whose creation failed says so, not "try again in a moment"', async () => {
  const made = await start('FAILED', (call) => {
    if (call.path === '/wallet/state') return json({ success: true, content: { provisioning: 'FAILED' } });
    if (!call.path.startsWith('/tx/')) return json({ success: true, content: {} });
    const message = 'Your wallet could not be created on the network. It is retried on your next sign-in.';
    return json({ success: false, code: 'SDK_WALLET_NOT_READY', message, provisioning: 'FAILED' }, 409);
  });
  const outcome = await made.client.buildTx('payment', {
    destination: 'GDEST',
    amount: '1',
    asset: { type: 'native' },
  } as never);
  assert.equal(outcome.status, 'error');
  assert.ok(isWalletNotReady(outcome));
  const failed = outcome as { code?: string; details?: string };
  assert.equal(failed.details, WALLET_FAILED_REASON);
  assert.match(transactionErrorMessage(failed.code, failed.details, 'en'), /could not be created.*Sign in again/);
  assert.match(transactionErrorMessage(failed.code, failed.details, 'es'), /No se pudo crear tu billetera/);
  assert.match(transactionErrorMessage(failed.code, failed.details, 'pt'), /Não foi possível criar sua carteira/);
  made.client.destroy();
});

test('a transaction refused for a wallet still being created keeps the sentence that says to wait', async () => {
  const made = await start('CREATING', (call) => {
    if (call.path === '/wallet/state') return json({ success: true, content: { provisioning: 'CREATING' } });
    if (!call.path.startsWith('/tx/')) return json({ success: true, content: {} });
    return json({ success: false, code: 'SDK_WALLET_NOT_READY', message: 'Still preparing.', provisioning: 'CREATING' }, 409);
  });
  const outcome = (await made.client.buildTx('payment', { destination: 'GDEST', amount: '1' } as never)) as {
    code?: string;
    details?: string;
  };
  assert.equal(
    transactionErrorMessage(outcome.code, outcome.details, 'en'),
    'Your wallet is still being set up. Try again in a moment.',
  );
  made.client.destroy();
});

test('walletNotReadyReason gates the Stellar wallet alone, with a sentence for each state', () => {
  const stellar = (provisioning: string, unfunded = false) =>
    ({ address: 'GABC', custody: 'internal', provisioning, ...(unfunded ? { unfunded } : {}) }) as never;
  assert.match(walletNotReadyReason(stellar('CREATING'), 'STELLAR') ?? '', /still being prepared/);
  assert.match(walletNotReadyReason(stellar('FAILED'), 'STELLAR') ?? '', /Sign in again/);
  assert.match(walletNotReadyReason(stellar('FAILED', true), 'STELLAR') ?? '', /waiting for the app/);
  assert.match(walletNotReadyReason(stellar('FAILED'), 'STELLAR', 'es') ?? '', /Inicia sesión de nuevo/);
  assert.equal(walletNotReadyReason(stellar('READY'), 'STELLAR'), null);
  assert.equal(walletNotReadyReason(stellar('CREATING'), 'SOLANA'), null);
  assert.equal(walletNotReadyReason(stellar('CREATING'), null), null);
});

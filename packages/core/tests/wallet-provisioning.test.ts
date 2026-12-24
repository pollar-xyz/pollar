// The on-chain readiness of the wallet, between a tab's own checks and the row
// another tab wrote. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Call, json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';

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

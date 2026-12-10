// @pollar smoke test: getWallets() lists the wallet the user signed in with and
// the rail wallets a ramp created (`rail: true`); hasWallet() ignores rail ones.
//
// Run with `node tests/smoke-rail-wallets.cjs` after the build. Mocks `fetch`,
// `window` and `localStorage`, so no network is needed.

const path = require('node:path');

globalThis.window = {
  location: { origin: 'https://x.test', href: 'https://x.test/' },
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.fetch = async () => new Response(JSON.stringify({ success: true, content: {} }), { status: 200 });

const sdk = require(path.resolve(__dirname, '../packages/core/dist/index.js'));

let pass = 0;
let fail = 0;
function check(label, ok, extra) {
  if (ok) {
    pass++;
    console.log(`  OK    ${label}`);
  } else {
    fail++;
    console.log(`  FAIL  ${label}`, extra ?? '');
  }
}

const STELLAR = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const POLYGON = '0x1111111111111111111111111111111111111111';

async function restore(apiKey, wallet, wallets) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(apiKey));
  const apiKeyHash = Array.from(new Uint8Array(digest).slice(0, 16))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const storage = sdk.createMemoryAdapter();
  await storage.set(
    `pollar:${apiKeyHash}:session`,
    JSON.stringify({
      clientSessionId: 'cs',
      userId: 'u',
      status: 'CONSUMED',
      token: { accessToken: 'AT', refreshToken: 'RT', expiresAt: Math.floor(Date.now() / 1000) + 600 },
      user: { ready: true },
      wallet,
      wallets,
    }),
  );
  const client = new sdk.PollarClient({ apiKey, storage, baseUrl: 'https://x.test' });
  await client.ready();
  return client;
}

(async () => {
  console.log('\n-- 1. External login on an app with no chains, plus a rail wallet --');
  const external = { type: 'external', provider: 'wallet', address: STELLAR, chain: 'STELLAR' };
  const client = await restore('pk_smoke_rail_1', external, [
    external,
    { type: 'internal', address: POLYGON, chain: 'POLYGON', rail: true },
  ]);
  const wallets = client.getWallets();
  check(
    'the login wallet is listed',
    wallets.some((w) => w.chain === 'STELLAR' && w.address === STELLAR && !w.rail),
    wallets,
  );
  check(
    'the rail wallet is listed with rail: true',
    wallets.some((w) => w.chain === 'POLYGON' && w.rail === true),
    wallets,
  );
  check('hasWallet() is true for the login wallet', client.hasWallet() === true);

  console.log('\n-- 2. A user whose only wallet is a rail wallet --');
  const railOnly = await restore(
    'pk_smoke_rail_2',
    { type: 'internal', provider: 'email', address: null, chain: 'STELLAR', provisioning: 'NONE' },
    [{ type: 'internal', address: POLYGON, chain: 'POLYGON', rail: true }],
  );
  check(
    'getWallets() still lists the rail wallet',
    railOnly.getWallets().length === 1 && railOnly.getWallets()[0].rail === true,
  );
  check('hasWallet() is false: a ramp created it, the app did not', railOnly.hasWallet() === false);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();

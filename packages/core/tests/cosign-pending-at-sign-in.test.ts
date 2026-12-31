// Signing in reads the pending co-sign requests whenever the user holds a
// platform wallet, the wallet they signed in with or one beside it: a user who
// brought their own Stellar wallet gets the request that adds a Solana account
// to their Turnkey wallet, and it would wait unseen until it expired.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PollarClient } from '../src/index';

type Probe = {
  _setAuthState: (next: unknown) => void;
  cosign: { pending: () => Promise<unknown[]> };
};

function signIn(session: unknown, config: Record<string, unknown> = {}): number {
  const c = new PollarClient({ apiKey: 'pub_mainnet_probe', ...config } as never) as unknown as Probe;
  let reads = 0;
  c.cosign.pending = async () => {
    reads++;
    return [];
  };
  c._setAuthState({ step: 'authenticated', session });
  return reads;
}

test('a Freighter sign-in with a Turnkey wallet beside it reads the pending requests', () => {
  const reads = signIn({
    wallet: { type: 'external', address: 'GOWNSTELLAR', chain: 'STELLAR' },
    wallets: [
      { type: 'external', address: 'GOWNSTELLAR', chain: 'STELLAR' },
      { type: 'internal', address: '0xTurnkeyPolygon', chain: 'POLYGON' },
    ],
  });
  assert.equal(reads, 1);
});

test('a Phantom sign-in, with no Stellar address of its own, reads them for its Turnkey Stellar wallet', () => {
  const reads = signIn({
    wallet: { type: 'external', address: null, chain: 'STELLAR' },
    wallets: [
      { type: 'external', address: 'SoLOwn1111111111111111111111111111111111111', chain: 'SOLANA' },
      { type: 'internal', address: 'GTURNKEYSTELLAR', chain: 'STELLAR' },
    ],
  });
  assert.equal(reads, 1);
});

test('a platform wallet sign-in reads them as before', () => {
  const reads = signIn({ wallet: { type: 'internal', address: 'GPLATFORM', chain: 'STELLAR' } });
  assert.equal(reads, 1);
});

test('a sign-in holding only wallets of its own reads nothing', () => {
  const reads = signIn({
    wallet: { type: 'external', address: 'GOWNSTELLAR', chain: 'STELLAR' },
    wallets: [{ type: 'external', address: 'GOWNSTELLAR', chain: 'STELLAR' }],
  });
  assert.equal(reads, 0);
});

test('cosignManual leaves the read to the app', () => {
  const reads = signIn(
    {
      wallet: { type: 'external', address: 'GOWNSTELLAR', chain: 'STELLAR' },
      wallets: [{ type: 'internal', address: '0xTurnkeyPolygon', chain: 'POLYGON' }],
    },
    { cosignManual: true },
  );
  assert.equal(reads, 0);
});

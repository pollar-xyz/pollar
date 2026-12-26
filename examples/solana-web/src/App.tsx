import { useEffect, useState } from 'react';
import { PollarProvider, usePollar, type PollarConfig } from '@pollar/react';
import { onSolanaWalletsChange, solanaWalletStandardAdapters } from '@pollar/solana-wallet-standard-adapter';

const POLLAR_API_KEY = import.meta.env.VITE_POLLAR_API_KEY as string | undefined;
const POLLAR_BASE_URL = import.meta.env.VITE_POLLAR_BASE_URL as string | undefined;
const POLLAR_NETWORK = (import.meta.env.VITE_POLLAR_NETWORK as 'testnet' | 'mainnet' | undefined) ?? 'testnet';

const appConfig: PollarConfig = {
  application: { name: 'Solana Wallet Standard Example', network: POLLAR_NETWORK, chains: ['SOLANA'] },
  styles: { theme: 'light', accentColor: '#7d00ff' },
};

const box: React.CSSProperties = {
  fontFamily: 'system-ui, sans-serif',
  maxWidth: 560,
  margin: '4rem auto',
  padding: '0 1rem',
  lineHeight: 1.5,
};
const btn: React.CSSProperties = {
  padding: '0.6rem 1.2rem',
  fontSize: '1rem',
  borderRadius: 8,
  border: '1px solid #7d00ff',
  background: '#7d00ff',
  color: '#fff',
  cursor: 'pointer',
};

function Home({ walletCount }: { walletCount: number }) {
  const { wallet, isAuthenticated, verified, openLoginModal, logout } = usePollar();

  return (
    <main style={box}>
      <h1>Pollar x Solana</h1>
      <p>Click log in, choose your Solana wallet, and approve the Sign In With Solana request.</p>
      {walletCount === 0 && (
        <p style={{ color: '#b45309' }}>No Solana wallet detected. Install Phantom, Solflare, or Backpack, then reload.</p>
      )}
      {isAuthenticated && wallet ? (
        <>
          <p>
            Connected wallet ({wallet.custody}
            {verified ? ', verified' : ', optimistic'}):
          </p>
          <pre style={{ background: '#f4f4f5', padding: '0.75rem', borderRadius: 8, overflowX: 'auto' }}>{wallet.address}</pre>
          <button style={btn} onClick={logout}>
            Log out
          </button>
        </>
      ) : (
        <button style={btn} onClick={openLoginModal} disabled={walletCount === 0}>
          Log in
        </button>
      )}
    </main>
  );
}

function Setup() {
  return (
    <main style={box}>
      <h1>Pollar x Solana — setup needed</h1>
      <p>
        Copy <code>.env.example</code> to <code>.env.local</code> and set <code>VITE_POLLAR_API_KEY</code> (an app with SOLANA
        enabled). Then restart <code>npm run dev</code>.
      </p>
    </main>
  );
}

const walletTypes = (adapters: { type: string }[]) => adapters.map((adapter) => adapter.type).join();

export function App() {
  // One adapter per Solana wallet in the Wallet Standard registry. An extension can
  // register after this bundle ran, and the client reads `walletAdapters` once, so
  // the provider mounts again (by `key`) with each new list.
  const [solanaAdapters, setSolanaAdapters] = useState(() => solanaWalletStandardAdapters());
  useEffect(() => {
    const stop = onSolanaWalletsChange(setSolanaAdapters);
    // A wallet that registered between the first render and this subscription is in
    // neither: the registry is read once more, and the list replaced only if it grew or shrank.
    const now = solanaWalletStandardAdapters();
    setSolanaAdapters((listed) => (walletTypes(listed) === walletTypes(now) ? listed : now));
    return stop;
  }, []);

  if (!POLLAR_API_KEY) {
    return <Setup />;
  }
  return (
    <PollarProvider
      key={solanaAdapters.map((adapter) => adapter.type).join()}
      client={{
        apiKey: POLLAR_API_KEY,
        walletAdapters: solanaAdapters,
        ...(POLLAR_BASE_URL ? { baseUrl: POLLAR_BASE_URL } : {}),
      }}
      appConfig={appConfig}
    >
      <Home walletCount={solanaAdapters.length} />
    </PollarProvider>
  );
}

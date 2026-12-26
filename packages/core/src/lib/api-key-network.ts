import type { StellarNetwork } from '../stellar/StellarClient';

/**
 * The network a publishable key names in its prefix (`pub_mainnet_...`, `pub_testnet_...`); null for a key without
 * one. The SDK API accepts no publishable key without one of the two.
 */
export function networkOfApiKey(apiKey: string): StellarNetwork | null {
  const match = /^pub_(mainnet|testnet)_/.exec(apiKey);
  return match ? (match[1] as StellarNetwork) : null;
}

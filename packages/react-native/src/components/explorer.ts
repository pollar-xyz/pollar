import { EVM_CHAIN_INFO, isEvmChain, type WalletChain } from '@pollar/core';

/** The explorer page of a transaction on its own chain; testnet is Solana devnet and each EVM chain's own. */
export function explorerTxUrl(chain: WalletChain | undefined, hash: string, network: string): string {
  const testnet = network === 'testnet';
  if (chain === 'SOLANA') return `https://explorer.solana.com/tx/${hash}${testnet ? '?cluster=devnet' : ''}`;
  if (isEvmChain(chain)) return `${EVM_CHAIN_INFO[chain].explorerUrl[testnet ? 'testnet' : 'mainnet']}/tx/${hash}`;
  // HashScan reads a transaction id in the mirror node's form: 0.0.N-seconds-nanos.
  if (chain === 'HEDERA') {
    return `https://hashscan.io/${testnet ? 'testnet' : 'mainnet'}/transaction/${hash.replace('@', '-').replace(/\.(\d+)$/, '-$1')}`;
  }
  return `https://stellar.expert/explorer/${testnet ? 'testnet' : 'public'}/tx/${hash}`;
}

/**
 * The chain a transaction hash belongs to, read from its shape: a Hedera id is
 * `0.0.N@seconds.nanos`, an EVM hash `0x` and 64 hex digits, a Solana signature
 * base58. Anything else reads as a Stellar hash. The EVM chains share one shape,
 * so theirs reads as Polygon: a caller that knows the chain passes it instead.
 */
export function chainOfTxHash(hash: string): WalletChain {
  if (/^\d+\.\d+\.\d+[@-]/.test(hash)) return 'HEDERA';
  if (/^0x[0-9a-f]{64}$/i.test(hash)) return 'POLYGON';
  if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(hash)) return 'SOLANA';
  return 'STELLAR';
}

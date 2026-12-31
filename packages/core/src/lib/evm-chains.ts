/**
 * The EVM chains a wallet can live on. A wallet the signing provider co-signs has
 * the same 0x address on every one of them, so an address alone never says the
 * chain: always read it next to the wallet's `chain`.
 */
export const EVM_CHAINS = ['POLYGON', 'ARBITRUM', 'BASE', 'ARC'] as const;
export type EvmChain = (typeof EVM_CHAINS)[number];

export interface EvmChainInfo {
  /** As the user reads it. */
  label: string;
  /** The gas token's code. 18 decimals on every chain, Arc's USDC included. */
  nativeSymbol: string;
  chainId: { mainnet: number; testnet: number };
  /** Base URL, no trailing slash. */
  explorerUrl: { mainnet: string; testnet: string };
  /** USDC's contract, lowercase. On Arc it is the native balance seen as an ERC-20 token. */
  usdc: { mainnet: string; testnet: string };
  /**
   * The most a request may burn in fees, `gas * maxFeePerGas`: the ceiling custody builds under. An honest request
   * never passes it, and it bounds a gas limit or a price set by whoever built the transaction, which would pass
   * every other check while the wallet pays for it. Raise the two together: a custody cap above this one makes the
   * device refuse what custody builds.
   */
  maxFeeWei: bigint;
  /** What a "send everything" leaves behind to pay its own fee, in wei. */
  sendReserveWei: bigint;
}

const MILLI = 1_000_000_000_000_000n;
const MICRO = 1_000_000_000_000n;

export const EVM_CHAIN_INFO: Readonly<Record<EvmChain, EvmChainInfo>> = {
  POLYGON: {
    label: 'Polygon',
    nativeSymbol: 'POL',
    chainId: { mainnet: 137, testnet: 80002 },
    explorerUrl: { mainnet: 'https://polygonscan.com', testnet: 'https://amoy.polygonscan.com' },
    usdc: {
      mainnet: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
      testnet: '0x41e94eb019c0762f9bfcf9fb1e58725bfb0e7582',
    },
    maxFeeWei: 500n * MILLI,
    sendReserveWei: 50n * MILLI,
  },
  ARBITRUM: {
    label: 'Arbitrum',
    nativeSymbol: 'ETH',
    chainId: { mainnet: 42161, testnet: 421614 },
    explorerUrl: { mainnet: 'https://arbiscan.io', testnet: 'https://sepolia.arbiscan.io' },
    usdc: {
      mainnet: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
      testnet: '0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d',
    },
    maxFeeWei: 2n * MILLI,
    sendReserveWei: 10n * MICRO,
  },
  BASE: {
    label: 'Base',
    nativeSymbol: 'ETH',
    chainId: { mainnet: 8453, testnet: 84532 },
    explorerUrl: { mainnet: 'https://basescan.org', testnet: 'https://sepolia.basescan.org' },
    usdc: {
      mainnet: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
      testnet: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
    },
    maxFeeWei: 2n * MILLI,
    sendReserveWei: 10n * MICRO,
  },
  ARC: {
    label: 'Arc',
    nativeSymbol: 'USDC',
    chainId: { mainnet: 5042, testnet: 5042002 },
    explorerUrl: { mainnet: 'https://explorer.arc.io', testnet: 'https://explorer.testnet.arc.io' },
    usdc: {
      mainnet: '0x3600000000000000000000000000000000000000',
      testnet: '0x3600000000000000000000000000000000000000',
    },
    maxFeeWei: 500n * MILLI,
    sendReserveWei: 10n * MILLI,
  },
};

export function isEvmChain(chain: string | null | undefined): chain is EvmChain {
  return (EVM_CHAINS as readonly string[]).includes(chain ?? '');
}

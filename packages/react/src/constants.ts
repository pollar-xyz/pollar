import { EVM_CHAIN_INFO, type EvmChain, isEvmChain, type WalletChain } from '@pollar/core';

export const LOGO_POLLAR_WORDMARK_ON_LIGHT = 'https://www.pollar.xyz/brandkit/pollar-logo-horizontal-on-light.png';
export const LOGO_POLLAR_WORDMARK_ON_DARK = 'https://www.pollar.xyz/brandkit/pollar-logo-horizontal-on-dark.png';
export const LOGO_POLLAR_MARK_ON_LIGHT = 'https://www.pollar.xyz/brandkit/pollar-mark-on-light.png';
export const LOGO_POLLAR_MARK_ON_DARK = 'https://www.pollar.xyz/brandkit/pollar-mark-on-dark.png';
export const LOGO_GITHUB = 'https://pollar.xyz/assets/GitHub_Invertocat_White.png';
export const LOGO_FREIGHTER = 'https://pollar.xyz/assets/logo_freighter.png';
export const LOGO_ALBEDO = 'https://pollar.xyz/assets/logo_albedo.svg';

/**
 * Chain logos the approval and transaction screens draw, served from the landing
 * site's `public/chains`. A chain without a file here shows its name only.
 */
export const CHAIN_LOGOS: Partial<Record<WalletChain, string>> = {
  STELLAR: 'https://www.pollar.xyz/chains/stellar.png',
  POLYGON: 'https://www.pollar.xyz/chains/polygon.png',
  SOLANA: 'https://www.pollar.xyz/chains/solana.png',
  ARBITRUM: 'https://www.pollar.xyz/chains/arbitrum.png',
  BASE: 'https://www.pollar.xyz/chains/base.png',
  ARC: 'https://www.pollar.xyz/chains/arc.png',
  HEDERA: 'https://www.pollar.xyz/chains/hedera.png',
};

/**
 * Asset logos by code, served from the landing site's `public/tokens`. Only the
 * codes listed here are requested; any other asset shows its initial instead,
 * so an asset without a file never costs a 404. Looked up by code only for an
 * asset one of the platform's own lists names (a ramp's assets, an Earn
 * opportunity, the bridge's USDC); a transaction's token goes through
 * {@link tokenLogoOf}.
 */
export const TOKEN_LOGOS: Record<string, string> = {
  USDC: 'https://www.pollar.xyz/tokens/usdc.png',
  USDT: 'https://www.pollar.xyz/tokens/usdt.png',
  EURC: 'https://www.pollar.xyz/tokens/eurc.png',
  XLM: 'https://www.pollar.xyz/tokens/xlm.png',
  SOL: 'https://www.pollar.xyz/tokens/sol.png',
  POL: 'https://www.pollar.xyz/tokens/pol.png',
  ETH: 'https://www.pollar.xyz/tokens/eth.png',
  PYUSD: 'https://www.pollar.xyz/tokens/pyusd.png',
  USDG: 'https://www.pollar.xyz/tokens/usdg.png',
};

/** The EVM chains' names, for the label maps of the chain pickers. */
export const EVM_LABELS: Record<EvmChain, string> = {
  POLYGON: EVM_CHAIN_INFO.POLYGON.label,
  ARBITRUM: EVM_CHAIN_INFO.ARBITRUM.label,
  BASE: EVM_CHAIN_INFO.BASE.label,
  ARC: EVM_CHAIN_INFO.ARC.label,
};

const evmTokens = (chain: EvmChain): Record<string, string> => {
  const { nativeSymbol, usdc } = EVM_CHAIN_INFO[chain];
  return { native: nativeSymbol, [usdc.mainnet]: 'USDC', [usdc.testnet]: 'USDC' };
};

/**
 * The tokens whose logo a transaction review draws, by chain and by the token's
 * identity there: `native`, a Stellar issuer, a Solana mint, an EVM contract in
 * lowercase. A code is no identity (anyone can issue a "USDC"), so a token that
 * is not listed here shows its initial. Mainnet and testnet ids both: a review
 * does not know which network it is on.
 */
const KNOWN_TOKENS: Record<string, Record<string, string>> = {
  STELLAR: {
    native: 'XLM',
    GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN: 'USDC',
    GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5: 'USDC',
  },
  SOLANA: {
    native: 'SOL',
    So11111111111111111111111111111111111111112: 'SOL',
    EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
    '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU': 'USDC',
    Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  },
  POLYGON: {
    native: 'POL',
    '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359': 'USDC',
    '0x41e94eb019c0762f9bfcf9fb1e58725bfb0e7582': 'USDC',
    '0xc2132d05d31c914a87c6611c10748aeb04b58e8f': 'USDT',
  },
  ARBITRUM: evmTokens('ARBITRUM'),
  BASE: evmTokens('BASE'),
  ARC: evmTokens('ARC'),
};

/** The code of the token with this identity on the chain, or none when it is not a known one. */
export function knownTokenCode(chain: string | undefined, assetId: string | undefined): string | undefined {
  if (!chain || !assetId) return undefined;
  return KNOWN_TOKENS[chain]?.[isEvmChain(chain) ? assetId.toLowerCase() : assetId];
}

/** The logo of the token a transaction names, or none when its identity on the chain is not a known one. */
export function tokenLogoOf(chain: string | undefined, assetId: string | undefined): string | undefined {
  const code = knownTokenCode(chain, assetId);
  return code ? TOKEN_LOGOS[code] : undefined;
}

import { walletNotReadyReason, type PollarLanguage, type WalletChain, type WalletInfo } from '@pollar/core';

/** {@link walletNotReadyReason} for the user's Stellar wallet among `wallets`, when `chain` is Stellar. */
export function stellarNotReadyReason(
  wallets: readonly WalletInfo[],
  chain: WalletChain | null | undefined,
  language: PollarLanguage,
): string | null {
  return walletNotReadyReason(
    wallets.find((w) => (w.chain ?? 'STELLAR') === 'STELLAR'),
    chain,
    language,
  );
}

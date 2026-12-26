import { transactionErrorMessage, type PollarLanguage, type WalletChain, type WalletInfo } from '@pollar/core';

/**
 * What to say on `chain` when the user's Stellar wallet waits for its app to
 * fund it: the sentence a transaction refused for that reason gets. Null for
 * any other wallet or chain, since only the Stellar account has to be on the
 * ledger before it can act.
 */
export function walletUnfundedReason(
  wallets: readonly WalletInfo[],
  chain: WalletChain | null | undefined,
  language: PollarLanguage,
): string | null {
  if (chain !== 'STELLAR') return null;
  const wallet = wallets.find((w) => (w.chain ?? 'STELLAR') === 'STELLAR');
  return wallet?.unfunded ? transactionErrorMessage('SDK_WALLET_NOT_READY', 'unfunded', language) : null;
}

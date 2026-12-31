import { WALLET_FAILED_REASON, WALLET_NOT_READY_CODE, WALLET_UNFUNDED_REASON } from '../types';
import type { WalletChain, WalletInfo } from '../types';
import type { PollarLanguage } from './language';
import { transactionErrorMessage } from './tx-error-messages';

const CREATING: Record<PollarLanguage, string> = {
  en: 'Your wallet is still being prepared on the network. This usually takes a few seconds.',
  es: 'Tu billetera todavía se está preparando en la red. Suele tardar unos segundos.',
  pt: 'Sua carteira ainda está sendo preparada na rede. Isso costuma levar alguns segundos.',
};

/**
 * The one place the widgets decide whether a wallet can act on-chain, and what
 * to say when it cannot.
 *
 * Only STELLAR is gated: `provisioning` describes the Stellar account, and a
 * Solana wallet has nothing to wait for. Only the ACCOUNT is described, never
 * trustlines - an asset the app enabled yesterday is not a reason to stop a
 * user from sending the one they already hold.
 *
 * A `null` chain is "not known yet" (the app's chain order comes from
 * `/config`, which is still in flight on a cold start) and reads as no reason
 * to block. Guessing STELLAR there would tell a Solana-first user their wallet
 * is being prepared, next to a Solana address that sends and receives fine.
 *
 * A wallet marked `unfunded` did not fail: its app funds its wallets itself and
 * has not funded this one. It reads as the sentence a transaction refused for
 * that reason gets, and signing in again is not offered.
 *
 * Returns null when the wallet is usable, so a caller reads it as "no reason to
 * block".
 */
export function walletNotReadyReason(
  wallet: WalletInfo | null | undefined,
  chain: WalletChain | null | undefined,
  language: PollarLanguage = 'en',
): string | null {
  if (chain !== 'STELLAR') return null;
  if (wallet?.provisioning === 'CREATING') return CREATING[language];
  if (wallet?.provisioning === 'FAILED') {
    const reason = wallet.unfunded ? WALLET_UNFUNDED_REASON : WALLET_FAILED_REASON;
    return transactionErrorMessage(WALLET_NOT_READY_CODE, reason, language);
  }
  return null;
}

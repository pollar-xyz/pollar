// Shared exports re-used by both entry points (`index.ts` for web, `index.rn.ts`
// for React Native). Platform-specific bits (registering the default
// `KeyManager` factory, exporting `NobleKeyManager`) live in those entry
// modules so bundlers can tree-shake unused code paths.

export { PollarClient, isPollarClient } from './client/client';
export * from './ramps/index';
export * from './bridge/index';
export { POLLAR_CORE_VERSION } from './version';
export { SOLANA_FEE_PAYER } from './lib/solana-program';
export { createLogger } from './lib/logger';
export { toBaseUnits, fromBaseUnits } from './lib/units';
export { hederaEvmAddress } from './lib/hedera';
export { EVM_CHAIN_INFO, EVM_CHAINS, isEvmChain } from './lib/evm-chains';
export type { EvmChain, EvmChainInfo } from './lib/evm-chains';
export { appUnavailableMessage, cosignRefusalMessage, transactionErrorMessage } from './lib/tx-error-messages';
export { walletNotReadyReason } from './lib/wallet-not-ready';
export { failureText, thrownText } from './lib/error-text';
export { CUSTODY_MIGRATION_IN_PROGRESS_CODE, watchCustodyMove } from './lib/custody-move-watch';
export type { CustodyMoveOutcome } from './lib/custody-move-watch';
export { authErrorMessage, authStateErrorMessage } from './client/auth/errorMessages';
export type { LogLevel, PollarLogger } from './lib/logger';
export { countryCodes, countryName, languageFromTag, localizedText, resolveLanguage } from './lib/language';
export type { PollarLanguage } from './lib/language';

// --- Storage ------------------------------------------------------------------
export type { Storage, OnStorageDegrade, StorageDegradeReason } from './storage/types';
export { defaultStorage } from './storage/autodetect';
export { createLocalStorageAdapter, createMemoryAdapter } from './storage/web';
export type { LocalStorageAdapterOptions } from './storage/web';

// --- KeyManager + DPoP --------------------------------------------------------
export type { KeyManager, KeyManagerOptions, PublicEcJwk } from './keys/types';
export { defaultKeyManager } from './keys/factory';
export { WebCryptoKeyManager } from './keys/web-crypto';
export { computeJwkThumbprint, canonicalEcJwk } from './keys/thumbprint';
export { buildProof, normalizeHtu } from './dpop';

// --- Co-signed wallets ---------------------------------------------------
export { CosignManager } from './cosign/manager';
export { compressedPublicKeyHex, rawSignatureToDer, encodeStamp } from './cosign/encoding';
export { stellarTransactionHashHex } from './cosign/stellar-hash';
export { recognizedSetupRequest, recognizedSignInRequest, stellarAccountBytes } from './cosign/recognize';
export type { SetupRecognition } from './cosign/recognize';
export { readStellarTransaction } from './cosign/stellar-transaction';
export type { StellarOperation, StellarTransactionRead } from './cosign/stellar-transaction';
export type { BuildProofArgs } from './dpop';

export { FreighterAdapter, AlbedoAdapter, WalletType, isInteractiveAuthAdapter } from './wallets';
export type {
  WalletAdapter,
  WalletAdapterMeta,
  WalletId,
  ConnectWalletResponse,
  SignTransactionOptions,
  SignTransactionResponse,
  SignAuthEntryOptions,
  SignAuthEntryResponse,
  SignMessageOptions,
  SignMessageResponse,
  SolanaSignInInput,
  SolanaSignInOutput,
  SolanaSignMessageResponse,
  AuthOption,
  InteractiveAuthAdapter,
  ProviderAuthState,
} from './wallets';
export type * from './types';
export {
  AUTH_ERROR_CODES,
  PollarFlowError,
  PollarNetworkError,
  isPollarNetworkError,
  PollarApiError,
  isPollarApiError,
  isTransientApiError,
  isTransientFailure,
} from './types';
export { RampChain } from './types';
export { startBackoffPoll } from './lib/backoff-poll';
export {
  WALLET_NOT_READY_CODE,
  CARD_ISSUE_IN_PROGRESS_CODE,
  WALLET_FAILED_REASON,
  WALLET_UNFUNDED_REASON,
  isWalletNotReady,
  WALLET_REQUIRED_CODE,
  isWalletRequired,
} from './types';
export { PollarApiClient } from './api/client';
export type { paths as pollarPaths } from './api/schema';
export { isValidSession } from './client/session';
export { StellarClient } from './stellar/StellarClient';
export { createAuthEntrySigner } from './stellar/auth-entry-signer';
export { completeAuthEntryStep, isAuthEntryAdapterStep } from './adapter-steps';
export type { StellarNetwork, StellarClientConfig, StellarBalance } from './stellar/StellarClient';

// --- KYC endpoints ------------------------------------------------------------
export {
  getKycStatus,
  getKycProviders,
  startKyc,
  resolveKyc,
  pollKycStatus,
  pollKycDecision,
  isKycSettled,
} from './api/endpoints/kyc';
export {
  getAppRequirements,
  getRequirementForm,
  submitRequirementForm,
  getRegistryCheck,
  submitRegistryCheck,
  getProviderRegistration,
  submitProviderRegistration,
} from './api/endpoints/requirements';

// --- Ramps endpoints ----------------------------------------------------------
export {
  getRampRoutes,
  quoteRamp,
  createRampOrder,
  getRampOrder,
  listRampOrders,
  submitRampLegSignature,
  pollRampOrder,
  isRampOrderSettled,
} from './api/endpoints/ramps';

// --- Distribution endpoints ---------------------------------------------------
export { listDistributionRules, claimDistributionRule } from './api/endpoints/distribution';

// --- Swap endpoints -----------------------------------------------------------
export { quoteSwap, getSwapConfig, getSwapTokens, getSwapStatus } from './api/endpoints/swap';

// --- Earn endpoints -----------------------------------------------------------
export {
  getEarnProviders,
  getEarnOpportunities,
  getEarnPosition,
  buildEarnTx,
  getChainEarnProviders,
  getChainEarnOpportunities,
  getChainEarnPosition,
} from './api/endpoints/earn';

export {
  describeRampAction,
  rampCountries,
  rampFieldError,
  rampFieldValid,
  rampLegNote,
  rampLegStatus,
  rampLegTimeLeft,
  rampPaymentTimeLeft,
  rampCountdown,
  rampNextApproval,
  rampStepStatusText,
  rampStepTitle,
  rampOrderReceive,
  rampOrderRequirement,
  rampOrderResolutionText,
  rampQuoteRate,
  rampFailureReason,
  rampFailureNeedsSupport,
  rampSupportCopy,
  rampSupportContact,
  rampOrderStopped,
  rampCanRequote,
  rampRequoteRequest,
  rampLegTitle,
  rampNoRouteText,
  rampQuoteFields,
  rampRailLabel,
  rampRequirementCopy,
  rampResolutionText,
  rampRouteRejectionText,
  rampTrustlineAsset,
  rampTrustlineErrorText,
  rampWalletStep,
} from './ramps/workflow';
export type { RampSigningHandler, RampWalletStep } from './ramps/workflow';
export { serverNow } from './lib/server-clock';
export { assertRampStellarSigner } from './ramps/stellar-signing';
// --- Cards endpoints ----------------------------------------------------------
export {
  getCardProviders,
  getCardHolder,
  createCardHolder,
  submitCardKyc,
  getCardOccupations,
  getCards,
  issueCard,
  getCardBalance,
  getCardTransactions,
  getCardDepositAddresses,
  getCardSecretsPublicKey,
  getCardSecrets,
  createCardFunding,
  submitCardFundingSignature,
  getCardFunding,
  listCardFundings,
  getCardRequirements,
  getCardProviderRegistration,
  submitCardProviderRegistration,
} from './api/endpoints/cards';
export type { EncryptedCardSecrets } from './api/endpoints/cards';
export { createCardSecretsSession, openCardSecrets } from './lib/card-secrets';
export type { CardSecretsSession, CardSecretsEngine } from './lib/card-secrets';

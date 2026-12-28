export { PollarProvider, usePollar } from './context';
export { createPollarAdapterHook } from './usePollarAdapter';
export type { LoginButtonProps, AuthModalProps, PollarStyles, PollarConfig } from './types';
// Re-export the custom-provider contracts so consumers can author providers
// (e.g. a Privy login provider) without importing from `@pollar/core` directly.
export type { PollarAuthProvider, AuthProviderContext } from '@pollar/core';
// The web WebAuthn implementations `PollarProvider` installs by default. Exported
// for consumers who build their own `PollarClient` and want the ceremony wired at
// construction, and for anyone wrapping it (logging, custom rpId).
export { browserPasskeyCeremony, browserPasskeySigner, browserRecoveryPasskey } from './lib/passkey-ceremony';
// Shared by the modals and exported so a custom template phrases the wait the
// same way the built-in ones do.
export { walletNotReadyReason } from './lib/wallet-provisioning';
export { WalletButton } from './components/wallet-button/WalletButton';
export { WalletButtonTemplate, type WalletButtonTemplateProps } from './components/wallet-button/WalletButtonTemplate';

// --- Network picker -----------------------------------------------------------
// Exported alongside the templates: every template that takes `chains` /
// `selectedChain` / `onSelectChain` needs these to build those props, so a
// consumer mounting a template itself would otherwise have to reimplement the
// `chain ?? 'STELLAR'` legacy fold by hand.
export { ChainSelect, resolveChain, chainsOf, addressForChain } from './components/ChainSelect';
export type { ChainSelectProps } from './components/ChainSelect';
// The chain order every built-in component reads, straight from the app's
// `/applications/config`. A consumer building its own wallet button or picker
// should use this rather than `chainsOf(wallets)` on its own, which cannot know
// the configured order.
export { useChains } from './useChains';
export { useCosign } from './useCosign';
export type { UseCosignResult } from './useCosign';
export type { UseChainsResult } from './useChains';

// --- Modals -------------------------------------------------------------------
export { KycModal } from './components/kyc-modal/KycModal';
export { KycFlow } from './components/kyc-modal/KycFlow';
export { LoginFlow } from './components/login-modal/LoginFlow';
export { RequirementFormModal } from './components/requirement-form-modal/RequirementFormModal';
export { RegistryCheckModal } from './components/registry-check-modal/RegistryCheckModal';
export { ProviderRegistrationModal } from './components/provider-registration-modal/ProviderRegistrationModal';
export { KycStatus } from './components/kyc-modal/KycStatus';
export { RampWidget } from './components/ramp-widget/RampWidget';
export type { RampModalOptions } from './components/ramp-widget/RampWidget';
export type { SendModalOptions } from './components/send-modal/SendModal';
export type { SwapModalOptions } from './components/swap-modal/SwapModal';
export type { EarnModalOptions, EarnNetwork } from './components/earn-modal/EarnModal';
export type { ReceiveModalOptions } from './components/receive-modal/ReceiveModal';
export type { TxHistoryModalOptions } from './components/tx-history-modal/TxHistoryModal';
export type { CardModalOptions } from './components/card-modal/CardModal';
export { RejectedRouteDisplay, RouteDisplay } from './components/ramp-widget/RouteDisplay';
export { WalletBalanceModal } from './components/wallet-balance-modal/WalletBalanceModal';
export { EnabledAssetsModal } from './components/enabled-assets-modal/EnabledAssetsModal';
export { SendModal } from './components/send-modal/SendModal';
export { SwapModal } from './components/swap-modal/SwapModal';
export { BridgeModal } from './components/bridge-modal/BridgeModal';
export type { BridgeModalOptions } from './components/bridge-modal/BridgeModal';
export { EarnModal } from './components/earn-modal/EarnModal';
export { CardModal } from './components/card-modal/CardModal';
export { ReceiveModal } from './components/receive-modal/ReceiveModal';
export { SessionsModal } from './components/sessions-modal/SessionsModal';
export { SignInMethodsModal } from './components/sign-in-methods-modal/SignInMethodsModal';
export { CosignModal } from './components/cosign-modal/CosignModal';
export { RecoveryModal } from './components/recovery-modal/RecoveryModal';
export { DistributionRulesModal } from './components/distribution-rules-modal/DistributionRulesModal';

// --- Modal theming ------------------------------------------------------------
// Exported alongside the templates: a consumer mounting a template itself needs
// these to reproduce the exact CSS custom properties the built-in modals set,
// and to forward the app's Branding overrides into them.
export { buildModalCssVars, modalChrome, readableTextOn } from './components/modal-theme';
export type { ModalStyleOverrides, ModalVariant, ModalChrome } from './components/modal-theme';

// --- Templates ----------------------------------------------------------------
export { LoginModalTemplate } from './components/login-modal/LoginModalTemplate';
export type { LoginModalTemplateProps } from './components/login-modal/LoginModalTemplate';
export { KycModalTemplate } from './components/kyc-modal/KycModalTemplate';
export type { KycStep, KycModalTemplateProps } from './components/kyc-modal/KycModalTemplate';
export { RampWidgetTemplate } from './components/ramp-widget/RampWidgetTemplate';
export type { RampStep, RampWidgetTemplateProps } from './components/ramp-widget/RampWidgetTemplate';
export { TransactionModalTemplate } from './components/transaction-modal/TransactionModalTemplate';
export type { TransactionModalTemplateProps } from './components/transaction-modal/TransactionModalTemplate';
export { TxStatusView } from './components/transaction-modal/TxStatusView';
export type { TxStatusViewProps } from './components/transaction-modal/TxStatusView';
export { TxHistoryModalTemplate } from './components/tx-history-modal/TxHistoryModalTemplate';
export type { TxHistoryModalTemplateProps } from './components/tx-history-modal/TxHistoryModalTemplate';
export { WalletBalanceModalTemplate } from './components/wallet-balance-modal/WalletBalanceModalTemplate';
export type { WalletBalanceModalTemplateProps } from './components/wallet-balance-modal/WalletBalanceModalTemplate';
export { EnabledAssetsModalTemplate } from './components/enabled-assets-modal/EnabledAssetsModalTemplate';
export type {
  AssetOutcome,
  EnabledAssetsModalTemplateProps,
  CustomTrustlineModalTemplateProps,
} from './components/enabled-assets-modal/EnabledAssetsModalTemplate';
export { SendModalTemplate } from './components/send-modal/SendModalTemplate';
export type { SendMemoType, SendModalTemplateProps } from './components/send-modal/SendModalTemplate';
export { SwapModalTemplate } from './components/swap-modal/SwapModalTemplate';
export type { SwapModalTemplateProps, SwapAssetOption } from './components/swap-modal/SwapModalTemplate';
export { BridgeModalTemplate } from './components/bridge-modal/BridgeModalTemplate';
export type { BridgeModalTemplateProps, BridgeModalStep } from './components/bridge-modal/BridgeModalTemplate';
export { ReceiveModalTemplate } from './components/receive-modal/ReceiveModalTemplate';
export type { ReceiveModalTemplateProps } from './components/receive-modal/ReceiveModalTemplate';
export { SessionsModalTemplate } from './components/sessions-modal/SessionsModalTemplate';
export { SignInMethodsModalTemplate } from './components/sign-in-methods-modal/SignInMethodsModalTemplate';
export { CosignModalTemplate } from './components/cosign-modal/CosignModalTemplate';
export type { CosignModalTemplateProps } from './components/cosign-modal/CosignModalTemplate';
export { CustodyMigrationModal } from './components/custody-migration-modal/CustodyMigrationModal';
export { CustodyMigrationModalTemplate } from './components/custody-migration-modal/CustodyMigrationModalTemplate';
export type { CustodyMigrationModalTemplateProps } from './components/custody-migration-modal/CustodyMigrationModalTemplate';
export { RecoveryModalTemplate } from './components/recovery-modal/RecoveryModalTemplate';
export type { RecoveryModalTemplateProps, RecoveryView } from './components/recovery-modal/RecoveryModalTemplate';
export type {
  SignInEmailStep,
  SignInMethodsModalTemplateProps,
} from './components/sign-in-methods-modal/SignInMethodsModalTemplate';
export type { SessionsModalTemplateProps, SessionsState } from './components/sessions-modal/SessionsModalTemplate';
export { DistributionRulesModalTemplate } from './components/distribution-rules-modal/DistributionRulesModalTemplate';
export type { DistributionRulesModalTemplateProps } from './components/distribution-rules-modal/DistributionRulesModalTemplate';

// --- Building blocks ----------------------------------------------------------
// What the built-in templates are made of, for a custom template that keeps their look: the
// amount input with its "Available" line, the balance it reads, the signature prompt, and the
// transaction review a co-sign or confirmation template draws.
export { AmountField } from './components/AmountField';
export type { AmountFieldProps } from './components/AmountField';
export { useWalletAvailable } from './useWalletAvailable';
export type { WalletAssetRef } from './useWalletAvailable';
export { ConfirmModal } from './components/confirm-modal/ConfirmModal';
export type { ConfirmModalProps } from './components/confirm-modal/ConfirmModal';
export { TxReview } from './components/tx-review/TxReview';
export type { TxReviewProps } from './components/tx-review/TxReview';
export type { TxReviewData, TxParty, TxDetailRow } from './components/tx-review/tx-review-model';

'use client';

import { type CosignCustody, isPollarApiError } from '@pollar/core';
import { useEffect, useRef, useState } from 'react';
import { writeClipboard } from '../../clipboard';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { failureText, thrownText } from '../../lib/error-text';
import { walletNotReadyReason } from '../../lib/wallet-provisioning';
import { useChains } from '../../useChains';
import { modalChrome } from '../modal-theme';
import { WalletButtonTemplate } from './WalletButtonTemplate';
import { WALLET_BUTTON_COPY } from './wallet-button-copy';
import './WalletButton.css';

export function WalletButton() {
  const {
    getClient,
    wallet,
    styles,
    openLoginModal,
    openTxHistoryModal,
    openWalletBalanceModal,
    openSendModal,
    openReceiveModal,
    openSessionsModal,
    openSignInMethodsModal,
    openKycModal,
    openRampModal,
    openDistributionRulesModal,
    tx: transaction,
    isAuthenticated,
    createWallet,
    appConfig,
    recovery,
    recoveryLocked,
    openRecoveryModal,
  } = usePollar();
  const language = useModalLanguage();
  const copy = WALLET_BUTTON_COPY[language];
  // The address shown (and copied) is the one on the app's FIRST configured
  // chain, not `wallet.address` - that field is the Stellar wallet by definition
  // in core, so showing it would say "Stellar" to an app whose users live on
  // Polygon. Falls back to it while `/config` loads and for a legacy session that
  // enumerates no wallets.
  const { primaryChain, primaryAddress } = useChains();
  const walletAddress = primaryAddress || (wallet?.address ?? '');
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(false);
  const [createAccountError, setCreateAccountError] = useState<string | null>(null);
  const [creatingWallet, setCreatingWallet] = useState(false);
  const [createWalletError, setCreateWalletError] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInProgress = transaction.step === 'building' || transaction.step === 'signing';
  // Offer on-chain account creation only for an EXTERNAL wallet Stellar doesn't
  // have yet, under IMMEDIATE funding. `existsOnStellar === false` (not just
  // falsy) so an unknown/legacy session doesn't wrongly show it. `created` hides
  // it optimistically after a successful create (the session's existsOnStellar
  // only refreshes on the next login/resume).
  const canCreateAccount =
    !created && wallet?.custody === 'external' && wallet.existsOnStellar === false && wallet.fundingMode === 'IMMEDIATE';
  // A platform-managed wallet whose account is still being created. Surfaced in
  // the dropdown rather than on the button: the address is real and copyable,
  // what is missing is the account behind it. `null` for an external wallet,
  // which the app never provisions (that one gets Create account above).
  //
  // Keyed to `primaryChain` - the chain whose address this button SHOWS - so a
  // Solana-first app does not caption a working Solana address with the wait on
  // its user's separate Stellar wallet.
  const notReadyReason = walletNotReadyReason(wallet, primaryChain, language);

  const { theme, accentColor, styleOverrides } = modalChrome(styles);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  async function handleCopy() {
    if (!walletAddress) return;
    try {
      await writeClipboard(walletAddress);
    } catch {
      // A refused write (no permission, an unfocused document) shows no tick.
      return;
    }
    setCopied(true);
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1500);
  }

  function handleLogout() {
    setOpen(false);
    getClient().logout();
  }

  async function handleCreateAccount() {
    if (creating) return;
    setCreating(true);
    setCreateAccountError(null);
    try {
      const res = await getClient().createAccount();
      if (res.status === 'success' || res.status === 'pending') {
        setCreated(true);
        setOpen(false);
        await getClient().refreshBalance();
      } else if (res.status === 'error') {
        // The item stays under the reason, so the user can try again.
        setCreateAccountError(failureText(res, language, copy.createAccountFailed));
      }
    } catch (err) {
      setCreateAccountError(thrownText(err, language, copy.createAccountFailed));
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateWallet(custody?: CosignCustody) {
    if (creatingWallet) return;
    setCreatingWallet(true);
    setCreateWalletError(null);
    try {
      await createWallet(custody ? { custody } : undefined);
      setOpen(false);
    } catch (err) {
      setCreateWalletError(
        isPollarApiError(err) && err.code === 'SDK_WALLET_PROVISIONING_DISABLED'
          ? copy.provisioningDisabled
          : copy.createWalletFailed,
      );
    } finally {
      setCreatingWallet(false);
    }
  }

  function handleWalletBalance() {
    setOpen(false);
    openWalletBalanceModal();
  }

  function handleTxHistory() {
    setOpen(false);
    openTxHistoryModal();
  }

  function handleSend() {
    setOpen(false);
    openSendModal();
  }

  function handleReceive() {
    setOpen(false);
    openReceiveModal();
  }

  function handleSessions() {
    setOpen(false);
    openSessionsModal();
  }

  function handleSignInMethods() {
    setOpen(false);
    openSignInMethodsModal();
  }

  function handleRecovery() {
    setOpen(false);
    openRecoveryModal();
  }

  function handleKyc() {
    setOpen(false);
    openKycModal();
  }

  function handleRamp() {
    setOpen(false);
    openRampModal();
  }

  function handleDistributionRules() {
    setOpen(false);
    openDistributionRulesModal();
  }

  return (
    <WalletButtonTemplate
      walletAddress={walletAddress ?? null}
      theme={theme}
      accentColor={accentColor}
      styleOverrides={styleOverrides}
      open={open}
      copied={copied}
      wrapperRef={wrapperRef}
      isInProgress={isInProgress}
      showCreateAccount={canCreateAccount}
      signedIn={isAuthenticated}
      creatingWallet={creatingWallet}
      createWalletError={createWalletError}
      custodyChoice={appConfig.application?.walletCustodyMode === 'USER_CHOICE'}
      {...(appConfig.application?.walletProvisioning === 'NONE' ? {} : { onCreateWallet: handleCreateWallet })}
      notReadyReason={notReadyReason}
      creatingAccount={creating}
      createAccountError={createAccountError}
      onToggleOpen={() => setOpen((v) => !v)}
      onCreateAccount={handleCreateAccount}
      onCopy={handleCopy}
      onWalletBalance={handleWalletBalance}
      onTxHistory={handleTxHistory}
      onSend={handleSend}
      onReceive={handleReceive}
      onSessions={handleSessions}
      // A user who brought their own wallet has that one way in.
      {...(styles.passkeyLogin && wallet?.custody !== 'external' ? { onSignInMethods: handleSignInMethods } : {})}
      recoveryLocked={recoveryLocked}
      // Only a co-signed or self-custody wallet has recovery methods to manage.
      {...(recovery?.required ? { onRecovery: handleRecovery } : {})}
      onKyc={handleKyc}
      onRamp={handleRamp}
      onDistributionRules={handleDistributionRules}
      onLogout={handleLogout}
      onLogin={openLoginModal}
      language={language}
    />
  );
}

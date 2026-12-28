'use client';

import { hederaEvmAddress, WalletChain } from '@pollar/core';
import { useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { walletNotReadyReason } from '../../lib/wallet-provisioning';
import { useChains } from '../../useChains';
import { oneOf } from '../../modal-options';
import { addressForChain } from '../ChainSelect';
import '../shared.css';
import './ReceiveModal.css';
import { ReceiveModalTemplate } from './ReceiveModalTemplate';
import { modalChrome } from '../modal-theme';
import { PollarOverlay } from '../PollarOverlay';

/** Where the receive modal opens: the network whose address it shows. A network the app does not offer is left out. */
export interface ReceiveModalOptions {
  chain?: WalletChain;
  /** Offer external funding instructions for a Polygon mainnet receive address. Off by default. */
  polygonFunding?: 'bitpont';
}

interface ReceiveModalProps {
  onClose: () => void;
  initial?: ReceiveModalOptions | undefined;
}

export function ReceiveModal({ onClose, initial }: ReceiveModalProps) {
  const { wallet, wallets, styles, verified, recovery, recoveryLocked, openRecoveryModal, network, appConfig } = usePollar();
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  const language = useModalLanguage();
  const [copied, setCopied] = useState(false);
  const [evmCopied, setEvmCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { chains, ready } = useChains();
  const [selectedChain, setSelectedChain] = useState<WalletChain | null>(null);
  // Default to the app's first configured network. Runs as an effect because
  // `wallets` is empty on the first render of a cold-start session.
  useEffect(() => {
    if (selectedChain === null && chains.length > 0) setSelectedChain(oneOf(chains, initial?.chain) ?? chains[0]!);
  }, [chains, selectedChain, initial?.chain]);

  const walletAddress = addressForChain(wallets, selectedChain);
  const evmAddress = selectedChain === 'HEDERA' && walletAddress ? hederaEvmAddress(walletAddress) : null;
  // The address is real, but until the account is on the ledger a payment to it
  // is rejected by the network. Handing someone a QR without saying so is the
  // one place this window can cost a user a failed transfer from a third party.
  const notReadyReason = walletNotReadyReason(wallet, selectedChain, language);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  function copyAndTick(text: string, setTick: (value: boolean) => void) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(false);
      setEvmCopied(false);
      setTick(true);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setTick(false);
      }, 2000);
    });
  }

  function handleCopy() {
    if (walletAddress) copyAndTick(walletAddress, setCopied);
  }

  function handleCopyEvm() {
    if (evmAddress) copyAndTick(evmAddress, setEvmCopied);
  }

  return (
    <PollarOverlay style={overlayStyle} onClick={onClose}>
      <ReceiveModalTemplate
        theme={theme}
        accentColor={accentColor}
        styleOverrides={styleOverrides}
        walletAddress={walletAddress}
        chains={chains}
        selectedChain={selectedChain}
        // The tick belongs to the address that was copied, so switching
        // networks clears it rather than vouching for the new address.
        onSelectChain={(chain) => {
          setCopied(false);
          setEvmCopied(false);
          setSelectedChain(chain);
        }}
        notReadyReason={notReadyReason}
        showPolygonFunding={
          initial?.polygonFunding === 'bitpont' &&
          ready &&
          verified &&
          recovery != null &&
          !recoveryLocked &&
          network === 'mainnet' &&
          appConfig.application.network === 'mainnet' &&
          appConfig.application.chains?.includes('POLYGON') === true &&
          chains.includes('POLYGON') &&
          selectedChain === 'POLYGON' &&
          /^0x[0-9a-f]{40}$/i.test(walletAddress) &&
          !/^0x0{40}$/i.test(walletAddress)
        }
        recoveryLocked={recoveryLocked}
        onSetupRecovery={() => {
          onClose();
          openRecoveryModal();
        }}
        copied={copied}
        onCopy={handleCopy}
        evmAddress={evmAddress}
        evmCopied={evmCopied}
        onCopyEvm={handleCopyEvm}
        onClose={onClose}
        language={language}
      />
    </PollarOverlay>
  );
}

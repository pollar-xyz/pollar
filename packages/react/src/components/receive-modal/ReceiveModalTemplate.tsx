'use client';

import { useInheritedLanguage } from '../../language-context';
import { PollarLanguage, WalletChain } from '@pollar/core';
import { useId, useState } from 'react';
import { QRCode } from '../../lib/qr-code';
import { NetworkPill } from '../ChainSelect';
import { PollarModalFooter } from '../commons';
import { PollarLogo } from '../PollarLogo';
import { buildModalCssVars, type ModalStyleOverrides } from '../modal-theme';
import { RECEIVE_COPY } from './receive-copy';

/** Network name as it reads in a sentence ("Share your Stellar address"). */
const CHAIN_NAME: Record<string, string> = {
  STELLAR: 'Stellar',
  POLYGON: 'Polygon',
  SOLANA: 'Solana',
  HEDERA: 'Hedera',
};

export interface ReceiveModalTemplateProps {
  theme: string;
  accentColor: string;
  /** Per-app modal chrome overrides (background, card + button radius). */
  styleOverrides?: ModalStyleOverrides;
  /** Address of the wallet on {@link selectedChain}. */
  walletAddress: string;
  /**
   * The networks the user holds an address on, in the app's configured order.
   * The picker renders only with two or more, so a single-chain app shows none.
   */
  chains?: WalletChain[];
  selectedChain: WalletChain | null;
  onSelectChain?: (chain: WalletChain) => void;
  copied: boolean;
  /**
   * Why the wallet cannot receive yet (its Stellar account is still being
   * created, or its creation failed), or null when it can.
   *
   * The address itself is valid either way - what is missing is the account
   * behind it, so a payment sent now is rejected by the network. Optional, so a
   * custom template that does not read it keeps compiling.
   */
  notReadyReason?: string | null;
  /**
   * The wallet has no way to be recovered without this device yet. The address
   * stays hidden until the user adds one, so nobody is handed an address whose
   * funds a lost phone would take with it. Optional for custom templates.
   */
  recoveryLocked?: boolean;
  showPolygonFunding?: boolean;
  onSetupRecovery?: () => void;
  onCopy: () => void;
  /**
   * The same account's EVM address, shown under the main one, for a chain whose
   * addresses EVM wallets cannot read (Hedera's `0.0.N`). Null or absent shows nothing.
   */
  evmAddress?: string | null;
  evmCopied?: boolean;
  onCopyEvm?: () => void;
  onClose: () => void;
  /** Language of the modal. Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
}

export function ReceiveModalTemplate({
  theme,
  accentColor,
  styleOverrides,
  walletAddress,
  chains,
  selectedChain,
  onSelectChain,
  copied,
  notReadyReason,
  recoveryLocked,
  showPolygonFunding,
  onSetupRecovery,
  onCopy,
  evmAddress,
  evmCopied = false,
  onCopyEvm,
  onClose,
  language: languageProp,
}: ReceiveModalTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides);
  const copy = RECEIVE_COPY[language];

  const chainName = selectedChain ? (CHAIN_NAME[selectedChain] ?? selectedChain) : copy.wallet;

  return (
    <div
      className="pollar-modal-card pollar-receive-modal"
      data-theme={theme}
      style={cssVars}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="pollar-modal-header">
        <div className="pollar-title-row">
          <h2 className="pollar-modal-title">{copy.title}</h2>
          {chains && onSelectChain && <NetworkPill value={selectedChain} options={chains} onChange={onSelectChain} />}
        </div>
        <div className="pollar-modal-header-actions">
          <button type="button" className="pollar-modal-close" onClick={onClose} aria-label={copy.close}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* QR code */}
      {recoveryLocked ? (
        <div className="pollar-receive-locked" role="alert">
          <p>{copy.locked}</p>
          {onSetupRecovery && (
            <button type="button" className="pollar-receive-copy-btn" onClick={onSetupRecovery}>
              {copy.setupRecovery}
            </button>
          )}
        </div>
      ) : walletAddress ? (
        <>
          <div className="pollar-receive-qr">
            <div className="pollar-receive-network-badge">
              <span className="pollar-receive-network-dot" aria-hidden />
              {copy.networkBadge.replace('{chain}', chainName)}
            </div>
            <div className="pollar-receive-qr-frame">
              <QRCode
                value={walletAddress}
                size={220}
                level="H"
                fgColor="#111827"
                bgColor="#ffffff"
                title={copy.qrTitle.replace('{chain}', chainName)}
              />
              <span className="pollar-receive-qr-mark" aria-hidden>
                <PollarLogo width="22" height="24" />
              </span>
            </div>
          </div>

          {notReadyReason && <div className="pollar-receive-notice">{notReadyReason}</div>}

          {/* Address + copy */}
          <div className="pollar-receive-address-actions">
            <div className="pollar-receive-address-row">
              <span className="pollar-receive-address">{walletAddress}</span>
            </div>
            <button type="button" className="pollar-receive-copy-btn" onClick={onCopy} aria-label={copy.copyAddress}>
              <CopyLabel copied={copied} copiedText={copy.copied} copyText={copy.copy} />
            </button>
          </div>
          {evmAddress && (
            <div className="pollar-receive-address-actions pollar-receive-evm">
              <div className="pollar-receive-address-row">
                <span className="pollar-receive-evm-label">{copy.evmLabel}</span>
                <span className="pollar-receive-address">{evmAddress}</span>
                <InfoTip label={copy.evmHintLabel} text={copy.evmHint} />
              </div>
              <button type="button" className="pollar-receive-copy-btn" onClick={onCopyEvm} aria-label={copy.copyEvmAddress}>
                <CopyLabel copied={evmCopied} copiedText={copy.copied} copyText={copy.copy} />
              </button>
            </div>
          )}
          <p className="pollar-receive-warning">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
              <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.25" />
              <path d="M7 6.25V9.25M7 4.5V4.75" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
            </svg>
            <span>{copy.onlySend.replace('{chain}', chainName)}</span>
          </p>
          {showPolygonFunding && selectedChain === 'POLYGON' && !notReadyReason && (
            <details className="pollar-receive-funding">
              <summary>{copy.fundingTitle}</summary>
              <p>{copy.fundingHint}</p>
              <a href="https://www.bitpont.com/swap/polygon/pol/usdc/#swap-workspace" target="_blank" rel="noopener noreferrer">
                {copy.swap}
              </a>
              <a
                href="https://www.bitpont.com/bridge/base/usdc/polygon/usdc/#bridgeTicket"
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.bridge}
              </a>
              <a
                href="https://www.bitpont.com/bridge/evm-56/usdc/polygon/usdc/#bridgeTicket"
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.bridgeBnb}
              </a>
              <a
                href="https://www.bitpont.com/bridge/optimism/usdc/polygon/usdc/#bridgeTicket"
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.bridgeOptimism}
              </a>
            </details>
          )}
        </>
      ) : (
        <div className="pollar-modal-empty">{copy.noWallet}</div>
      )}

      <PollarModalFooter />
    </div>
  );
}

function CopyLabel({ copied, copiedText, copyText }: { copied: boolean; copiedText: string; copyText: string }) {
  return copied ? (
    <>
      <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
        <circle cx="7" cy="7" r="7" fill="currentColor" />
        <path d="M3.5 7l2.5 2.5 4.5-5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {copiedText}
    </>
  ) : (
    <>
      <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
        <rect x="4" y="4" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M3 9H2a1 1 0 01-1-1V2a1 1 0 011-1h6a1 1 0 011 1v1"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      {copyText}
    </>
  );
}

/** An info mark whose text shows on hover or focus, and stays open after a click (touch screens have no hover). */
function InfoTip({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="pollar-tip" data-open={open}>
      <button
        type="button"
        className="pollar-tip-trigger"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
          <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.25" />
          <path d="M7 6.25V9.25M7 4.5V4.75" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>
      <span id={id} role="tooltip" className="pollar-tip-bubble">
        {text}
      </span>
    </span>
  );
}

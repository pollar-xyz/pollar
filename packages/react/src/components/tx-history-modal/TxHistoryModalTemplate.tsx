'use client';

import { useInheritedLanguage } from '../../language-context';
import { fromBaseUnits, PollarLanguage, TxHistoryRecord, TxHistoryState, WalletChain } from '@pollar/core';
import { type ReactNode } from 'react';
import { NetworkPill } from '../ChainSelect';
import { CopyButton, cropAddress, explorerTxUrl, PollarModalFooter } from '../commons';
import { buildModalCssVars, type ModalStyleOverrides } from '../modal-theme';
import { TxFeeBadge } from '../tx-review/TxReview';
import { TX_REVIEW_COPY } from '../tx-review/tx-review-copy';
import { TX_HISTORY_COPY } from './tx-history-copy';
import { dialogProps } from '../dialog-props';

type TxHistoryCopy = (typeof TX_HISTORY_COPY)['en'];

const PAGE_SIZE = 10;

export interface TxHistoryModalTemplateProps {
  theme: string;
  accentColor: string;
  /** Per-app modal chrome overrides (colors, card and button radius). */
  styleOverrides?: ModalStyleOverrides;
  txHistory: TxHistoryState;
  offset: number;
  /** Networks the user holds a wallet on; the first one is the default. */
  chains: WalletChain[];
  selectedChain: WalletChain | null;
  /** Where the read of the app's networks stands. With no network there is nothing to load, and Refresh has no effect. */
  chainsStatus?: 'loading' | 'ready' | 'error';
  /** Address of the wallet on {@link selectedChain}. */
  walletAddress: string;
  onSelectChain: (chain: WalletChain) => void;
  onRefresh: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  /** Language of the modal. Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
}

function StatusBadge({ status, copy }: { status: TxHistoryRecord['status']; copy: TxHistoryCopy }) {
  return (
    <span className="pollar-hist-item-badge" data-status={status}>
      {copy.status[status] ?? status}
    </span>
  );
}

function formatDate(iso: string, language: string): string {
  return new Date(iso).toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Shorten a long identifier (issuer, hash, address) to `head...tail`. */
function truncateMiddle(value: string, head = 4, tail = 4): string {
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/** The fee as the user reads it: a Solana fee arrives in lamports. */
function formatFee(fee: NonNullable<TxHistoryRecord['fee']>): string {
  if (fee.unit === 'lamports') {
    try {
      return `${fromBaseUnits(fee.amount, 9)} SOL`;
    } catch {
      // Not an integer amount: shown as it arrived.
    }
  }
  return `${fee.amount} ${fee.unit}`;
}

/** A base-unit `amount` with its `decimals` (and `symbol`, when present) as the user reads it; null otherwise. */
function formatAmount(details: TxHistoryRecord['details']): string | null {
  const { amount, decimals, symbol } = details ?? {};
  if (typeof amount !== 'string' || typeof decimals !== 'number') return null;
  try {
    const value = fromBaseUnits(amount, decimals);
    return typeof symbol === 'string' ? `${value} ${symbol}` : value;
  } catch {
    return null;
  }
}

/** A ramp row's fiat side (`70 BOB`); its amounts are decimal strings, not base units. */
function formatRampFiat(details: TxHistoryRecord['details']): string | null {
  const { fiatAmount, fiatCurrency } = details ?? {};
  return typeof fiatAmount === 'string' && typeof fiatCurrency === 'string' ? `${fiatAmount} ${fiatCurrency}` : null;
}

/** Whether the app paid a row's network fee, or null when that is not known. */
function appPaidFee(record: TxHistoryRecord): boolean | null {
  const value = record.sponsored ?? record.details?.sponsored;
  return typeof value === 'boolean' ? value : null;
}

/** A bridge row's direction (`Stellar -> Solana`). */
function formatBridgeRoute(details: TxHistoryRecord['details'], chains: Record<WalletChain, string>): string | null {
  const { fromChain, toChain } = details ?? {};
  if (typeof fromChain !== 'string' || typeof toChain !== 'string') return null;
  return `${chains[fromChain as WalletChain] ?? fromChain} → ${chains[toChain as WalletChain] ?? toChain}`;
}

// Stellar account (G) and contract (C) strkeys are 56 base32 chars.
const STELLAR_ADDRESS = /\b[GC][A-Z2-7]{55}\b/g;

/** Truncated address rendered as a copyable tag (issuer, wallet, contract...). */
function AddressChip({ value, label }: { value: string; label: string }) {
  return (
    <span className="pollar-hist-item-issuer">
      {truncateMiddle(value)}
      <CopyButton value={value} label={label} className="pollar-copy-btn-sm" />
    </span>
  );
}

/**
 * Renders a summary string, swapping every full Stellar address (G... account or
 * C... contract) for an {@link AddressChip}. Plain-text runs are kept as-is.
 */
function renderSummary(summary: string, copy: TxHistoryCopy): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  STELLAR_ADDRESS.lastIndex = 0;
  for (let m = STELLAR_ADDRESS.exec(summary); m !== null; m = STELLAR_ADDRESS.exec(summary)) {
    if (m.index > last) parts.push(<span key={key++}>{summary.slice(last, m.index)}</span>);
    const address = m[0];
    parts.push(
      <AddressChip
        key={key++}
        value={address}
        label={address[0] === 'C' ? copy.copyContractAddress : copy.copyWalletAddress}
      />,
    );
    last = m.index + address.length;
  }
  if (parts.length === 0) return <span className="pollar-hist-item-title">{summary}</span>;
  if (last < summary.length) parts.push(<span key={key}>{summary.slice(last)}</span>);
  return parts;
}

export function TxHistoryModalTemplate({
  theme,
  accentColor,
  styleOverrides,
  txHistory,
  offset,
  chains,
  chainsStatus,
  selectedChain,
  walletAddress,
  onSelectChain,
  onRefresh,
  onPrev,
  onNext,
  onClose,
  language: languageProp,
}: TxHistoryModalTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides);
  const copy = TX_HISTORY_COPY[language];
  const { chains: chainNames, rows: rowNames } = TX_REVIEW_COPY[language];

  const isLoading = txHistory.step === 'loading';
  const records = txHistory.step === 'loaded' ? txHistory.data.records : [];
  const total = txHistory.step === 'loaded' ? txHistory.data.total : 0;
  const hasPrev = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;
  const showPagination = txHistory.step === 'loaded' && total > PAGE_SIZE;

  return (
    <div
      className="pollar-modal-card pollar-hist-modal"
      {...dialogProps(copy.title)}
      data-theme={theme}
      style={cssVars}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="pollar-modal-header">
        <div className="pollar-title-row">
          <h2 className="pollar-modal-title">{copy.title}</h2>
          <NetworkPill value={selectedChain} options={chains} onChange={onSelectChain} disabled={isLoading} />
        </div>
        <div className="pollar-modal-header-actions">
          <button
            type="button"
            className="pollar-modal-close"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label={copy.refresh}
            title={copy.refresh}
          >
            <svg
              className={isLoading ? 'pollar-modal-refresh-icon pollar-spinning' : 'pollar-modal-refresh-icon'}
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden
            >
              <path
                d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2v3h-3"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button className="pollar-modal-close" onClick={onClose} aria-label={copy.close}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {walletAddress && (
        <div className="pollar-address-row">
          <span className="pollar-address">{cropAddress(walletAddress)}</span>
          <CopyButton value={walletAddress} label={copy.copyWalletAddress} />
        </div>
      )}

      <div className="pollar-hist-list">
        {txHistory.step === 'idle' && (
          <div className="pollar-modal-empty">
            {selectedChain
              ? copy.idle
              : chainsStatus === 'loading'
                ? copy.loading
                : chainsStatus === 'error'
                  ? copy.loadFailed
                  : copy.empty}
          </div>
        )}
        {isLoading && (
          <div className="pollar-loading-block">
            <div className="pollar-spinner" />
            <span>{copy.loading}</span>
          </div>
        )}
        {txHistory.step === 'error' && <div className="pollar-modal-empty">{txHistory.message}</div>}
        {txHistory.step === 'loaded' && records.length === 0 && <div className="pollar-modal-empty">{copy.empty}</div>}
        {records.map((record) => {
          const sponsored = appPaidFee(record);
          const hash = typeof record.hash === 'string' && record.hash.length > 0 ? record.hash : undefined;
          // Each row carries its own chain (a filtered view is still per-chain),
          // so the explorer link follows the row, not the picker.
          const explorerUrl = hash ? explorerTxUrl(record.chain, hash, record.network) : undefined;
          const asset = typeof record.details?.asset === 'string' ? record.details.asset : undefined;
          // `change_trust` summaries embed the asset as `CODE:ISSUER` - split so
          // the issuer can be truncated and copied on its own.
          const colon = asset ? asset.indexOf(':') : -1;
          const trustline =
            record.operation === 'change_trust' && asset && colon > 0
              ? {
                  prefix: record.summary.split(':')[0],
                  code: asset.slice(0, colon),
                  issuer: asset.slice(colon + 1),
                }
              : undefined;
          // `invoke_contract` summaries carry a server-truncated contract id, so
          // rebuild the chip from the full id in details instead.
          const contract =
            record.operation === 'invoke_contract' &&
            typeof record.details?.contractId === 'string' &&
            typeof record.details?.method === 'string'
              ? { method: record.details.method, contractId: record.details.contractId }
              : undefined;
          return (
            <div key={record.id} className="pollar-hist-item">
              <div className="pollar-hist-item-top">
                <span className="pollar-hist-item-summary">
                  {trustline ? (
                    <>
                      <span className="pollar-hist-item-title">
                        {trustline.prefix}: {trustline.code}
                      </span>
                      <AddressChip value={trustline.issuer} label={copy.copyIssuer} />
                    </>
                  ) : contract ? (
                    <>
                      <span className="pollar-hist-item-title">{copy.invoke.replace('{method}', contract.method)}</span>
                      <AddressChip value={contract.contractId} label={copy.copyContractAddress} />
                    </>
                  ) : (
                    renderSummary(record.summary, copy)
                  )}
                </span>
                <StatusBadge status={record.status} copy={copy} />
              </div>

              <span className="pollar-hist-item-meta">
                <span>{copy.operations[record.operation] ?? record.operation}</span>
                {record.kind === 'ramp' && formatRampFiat(record.details) && <span>· {formatRampFiat(record.details)}</span>}
                {record.kind === 'ramp' && record.resultCode === 'refunded' && <span>· {copy.refunded}</span>}
                {record.kind === 'bridge' && formatBridgeRoute(record.details, chainNames) && (
                  <span>· {formatBridgeRoute(record.details, chainNames)}</span>
                )}
                {record.kind !== 'ramp' && record.chain !== 'STELLAR' && formatAmount(record.details) && (
                  <span>· {formatAmount(record.details)}</span>
                )}
                {record.fee && <span>· {formatFee(record.fee)}</span>}
              </span>

              {record.memo && (
                <span className="pollar-hist-item-meta">
                  <span className="pollar-hist-item-memo">
                    {rowNames.memo}:{' '}
                    {record.memo.type === 'hash' || record.memo.type === 'return'
                      ? truncateMiddle(record.memo.value)
                      : record.memo.value}
                  </span>
                  <CopyButton value={record.memo.value} label={copy.copyMemo} className="pollar-copy-btn-sm" />
                </span>
              )}

              {sponsored !== null && <TxFeeBadge sponsored={sponsored} language={language} />}

              <div className="pollar-hist-item-footer">
                <span>{formatDate(record.createdAt, language)}</span>
                {hash && (
                  <>
                    <span className="pollar-hist-item-dot">·</span>
                    <span className="pollar-hist-item-hash">{truncateMiddle(hash, 6, 6)}</span>
                    <CopyButton value={hash} label={copy.copyTxHash} className="pollar-copy-btn-sm" />
                    <a
                      className="pollar-hist-item-explorer"
                      href={explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={copy.viewOnExplorer}
                    >
                      <svg width="12" height="12" viewBox="0 0 13 13" fill="none" aria-hidden>
                        <path
                          d="M5 2H2a1 1 0 00-1 1v8a1 1 0 001 1h8a1 1 0 001-1V8"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                        <path
                          d="M8 1h4m0 0v4m0-4L6 7"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </a>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showPagination && (
        <div className="pollar-hist-pagination">
          <span className="pollar-hist-pagination-info">
            {copy.range
              .replace('{from}', String(offset + 1))
              .replace('{to}', String(Math.min(offset + PAGE_SIZE, total)))
              .replace('{total}', String(total))}
          </span>
          <div className="pollar-hist-pagination-btns">
            <button className="pollar-hist-page-btn" onClick={onPrev} disabled={!hasPrev}>
              {copy.prev}
            </button>
            <button className="pollar-hist-page-btn" onClick={onNext} disabled={!hasNext}>
              {copy.next}
            </button>
          </div>
        </div>
      )}

      <PollarModalFooter />
    </div>
  );
}

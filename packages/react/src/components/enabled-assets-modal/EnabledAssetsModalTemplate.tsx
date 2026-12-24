'use client';

import { useInheritedLanguage } from '../../language-context';
import { EnabledAssetRecord, EnabledAssetsState, type PendingConfirmation, PollarLanguage, WalletChain } from '@pollar/core';
import { useState } from 'react';
import { NetworkPill, resolveChain } from '../ChainSelect';
import { BusyOverlay, CopyButton, cropAddress, PollarModalFooter, Toggle, useStickyData } from '../commons';
import { buildModalCssVars, type ModalStyleOverrides } from '../modal-theme';
import { ENABLED_ASSETS_COPY } from './enabled-assets-copy';
import { InlineConfirm } from '../confirm-modal/InlineConfirm';
import { OutcomeIcon } from '../signing-marks';
import { dialogProps } from '../dialog-props';

type EnabledAssetsCopy = (typeof ENABLED_ASSETS_COPY)['en'];

function assetKey(record: { code: string; issuer?: string }): string {
  return record.code + (record.issuer ?? '');
}

/** Row key. Chain-qualified: the same code+issuer can exist on two chains. */
function rowKey(record: EnabledAssetRecord): string {
  return (record.chain ?? '') + assetKey(record);
}

function AssetItem({
  record,
  busy,
  disabled,
  onToggle,
  copy,
}: {
  record: EnabledAssetRecord;
  busy: boolean;
  disabled: boolean;
  onToggle: (record: EnabledAssetRecord) => void;
  copy: EnabledAssetsCopy;
}) {
  // Absent means "not established": an unknown trustline must never render as
  // an on switch, which would read as already enabled.
  const established = record.trustlineEstablished ?? false;
  const isNative = record.type === 'native';
  // A trustline is a Stellar concept. On Polygon/Solana a token is simply held,
  // so those rows are informational: no label, no switch.
  const isStellar = resolveChain(record.chain) === 'STELLAR';

  return (
    <div className="pollar-asset-item">
      <div className="pollar-asset-info">
        <div className="pollar-asset-code-row">
          <span className="pollar-asset-code">{record.code}</span>
          {record.enabledInApp && <span className="pollar-asset-tag">{copy.appTag}</span>}
        </div>
        {record.name && <span className="pollar-asset-name">{record.name}</span>}
        {record.issuer && (
          <span className="pollar-issuer">
            <span className="pollar-issuer-addr">{cropAddress(record.issuer)}</span>
            <CopyButton value={record.issuer} label={copy.copyIssuer} className="pollar-copy-btn-sm" />
          </span>
        )}
        {isStellar && !isNative && record.enabledInApp && (
          <span className="pollar-asset-sponsor">{record.sponsored ? copy.reserveSponsored : copy.reserveSelfPaid}</span>
        )}
      </div>
      {isStellar && (
        <div className="pollar-asset-actions">
          <span className="pollar-asset-trustline-label">{copy.trustline}</span>
          {/* Native XLM needs no trustline - it is implicit and can't be removed,
              so the switch shows the state but stays locked on. */}
          <Toggle
            checked={established}
            busy={busy}
            disabled={isNative || disabled}
            onChange={() => onToggle(record)}
            label={(established ? copy.disableTrustlineFor : copy.enableTrustlineFor).replace('{code}', record.code)}
          />
        </div>
      )}
    </div>
  );
}

/** Adding or removing an asset from this modal, and where that trustline change stands. */
export interface AssetOutcome {
  /** The asset's code, as the strip names it. */
  code: string;
  /** The trustline is being removed; false while it is added. */
  removing: boolean;
  state: 'busy' | 'done' | 'failed';
  /** Why it failed, ready to show. */
  note?: string;
}

/** The change's confirmation while it asks for a yes, then its outcome strip. */
function AssetChange({
  outcome,
  confirmation,
  copy,
  language,
}: {
  outcome: AssetOutcome | null;
  confirmation: PendingConfirmation | null;
  copy: (typeof ENABLED_ASSETS_COPY)[PollarLanguage];
  language: PollarLanguage;
}) {
  if (confirmation) return <InlineConfirm confirmation={confirmation} language={language} />;
  if (!outcome) return null;
  const words = copy.outcome;
  const text = (
    outcome.state === 'failed'
      ? words.failed
      : outcome.state === 'busy'
        ? outcome.removing
          ? words.removing
          : words.adding
        : outcome.removing
          ? words.removed
          : words.added
  ).replace('{code}', outcome.code);
  return (
    <div
      className={`pollar-outcome${outcome.state === 'failed' ? ' pollar-outcome-bad' : ''}${
        outcome.state === 'busy' ? ' pollar-outcome-busy' : ''
      }`}
      role="status"
    >
      <p className="pollar-outcome-main">
        {outcome.state === 'busy' ? (
          <span className="pollar-spinner pollar-spinner-sm" aria-hidden />
        ) : (
          <OutcomeIcon ok={outcome.state === 'done'} />
        )}
        {text}
      </p>
      {outcome.note && <p className="pollar-outcome-note">{outcome.note}</p>}
    </div>
  );
}

export interface EnabledAssetsModalTemplateProps {
  theme: string;
  accentColor: string;
  /** Per-app modal chrome overrides (background, card + button radius). */
  styleOverrides?: ModalStyleOverrides;
  enabledAssets: EnabledAssetsState;
  /** Address of the wallet on {@link selectedChain}. */
  walletAddress: string;
  /** Networks the user holds a wallet on; the first one is the default. */
  chains: WalletChain[];
  selectedChain: WalletChain | null;
  onSelectChain: (chain: WalletChain) => void;
  /** Key (`code+issuer`) of the asset whose trustline action is in flight. */
  busyKey: string | null;
  outcome: AssetOutcome | null;
  confirmation?: PendingConfirmation | null | undefined;
  onRefresh: () => void;
  onClose: () => void;
  onToggleTrustline: (record: EnabledAssetRecord) => void;
  onAddCustom: () => void;
  /** Language of the modal. Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
}

export function EnabledAssetsModalTemplate({
  theme,
  accentColor,
  styleOverrides,
  enabledAssets,
  walletAddress,
  chains,
  selectedChain,
  onSelectChain,
  busyKey,
  outcome,
  confirmation = null,
  onRefresh,
  onClose,
  onToggleTrustline,
  onAddCustom,
  language: languageProp,
}: EnabledAssetsModalTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides);
  const copy = ENABLED_ASSETS_COPY[language];

  const isLoading = enabledAssets.step === 'loading';
  // Keep the previous payload on screen while refreshing; the overlay below
  // blocks interaction so nothing is acted on against data that is changing.
  const data = useStickyData(enabledAssets.step === 'loaded' ? enabledAssets.data : null);
  const busy = busyKey !== null;
  // Only the picked network's assets. The backend returns every chain in one
  // payload, so this is a local filter - switching networks costs no request.
  const assets = (data?.assets ?? []).filter((a) => resolveChain(a.chain) === selectedChain);
  // Trustlines are Stellar-only, so the custom-trustline form is offered only
  // while Stellar is the selected network.
  const isStellarSelected = selectedChain === 'STELLAR';

  return (
    <div
      className="pollar-modal-card pollar-asset-modal"
      {...dialogProps(copy.title)}
      data-theme={theme}
      style={cssVars}
      onClick={(e) => e.stopPropagation()}
    >
      {isLoading && data && <BusyOverlay label={copy.refreshing} />}

      <div className="pollar-modal-header">
        <div className="pollar-title-row">
          <h2 className="pollar-modal-title">{copy.title}</h2>
          <NetworkPill value={selectedChain} options={chains} onChange={onSelectChain} disabled={isLoading || busy} />
        </div>
        <div className="pollar-modal-header-actions">
          <button
            type="button"
            className="pollar-modal-close"
            onClick={onRefresh}
            disabled={isLoading || busy}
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

      {/* First load only - a refresh keeps the old list under the overlay. */}
      {isLoading && !data && (
        <div className="pollar-loading-block">
          <div className="pollar-spinner" />
          <span>{copy.loading}</span>
        </div>
      )}

      {enabledAssets.step === 'error' && <div className="pollar-modal-error">{enabledAssets.message}</div>}

      <AssetChange outcome={outcome} confirmation={confirmation} copy={copy} language={language} />

      {data && !data.exists && (
        <div className="pollar-modal-empty">{copy.accountNotFound.replace('{network}', data.network)}</div>
      )}

      {data && assets.length === 0 && <div className="pollar-modal-empty">{copy.empty}</div>}

      {data && assets.length > 0 && (
        <div className="pollar-asset-list">
          {assets.map((a) => (
            <AssetItem
              key={rowKey(a)}
              record={a}
              busy={busyKey === assetKey(a)}
              disabled={busy && busyKey !== assetKey(a)}
              onToggle={onToggleTrustline}
              copy={copy}
            />
          ))}
        </div>
      )}

      {isStellarSelected && (
        <button className="pollar-asset-add-custom" onClick={onAddCustom} disabled={busy}>
          {copy.addCustom}
        </button>
      )}

      <PollarModalFooter />
    </div>
  );
}

export interface CustomTrustlineModalTemplateProps {
  theme: string;
  accentColor: string;
  /** Per-app modal chrome overrides (background, card + button radius). */
  styleOverrides?: ModalStyleOverrides;
  busy: boolean;
  outcome: AssetOutcome | null;
  confirmation?: PendingConfirmation | null | undefined;
  onBack: () => void;
  onClose: () => void;
  onSubmit: (input: { code: string; issuer: string; limit?: string }) => void;
  /** Language of the form. Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
}

function isValidIssuer(issuer: string): boolean {
  return issuer.length === 56 && issuer.startsWith('G');
}

export function CustomTrustlineModalTemplate({
  theme,
  accentColor,
  styleOverrides,
  busy,
  outcome,
  confirmation = null,
  onBack,
  onClose,
  onSubmit,
  language: languageProp,
}: CustomTrustlineModalTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides);
  const copy = ENABLED_ASSETS_COPY[language];

  const [code, setCode] = useState('');
  const [issuer, setIssuer] = useState('');
  const [limit, setLimit] = useState('');

  const codeOk = code.trim().length >= 1 && code.trim().length <= 12;
  const issuerOk = isValidIssuer(issuer.trim());
  const canSubmit = codeOk && issuerOk && !busy;

  const submit = () => {
    if (!canSubmit) return;
    const trimmedLimit = limit.trim();
    onSubmit({ code: code.trim(), issuer: issuer.trim(), ...(trimmedLimit ? { limit: trimmedLimit } : {}) });
  };

  return (
    <div
      className="pollar-modal-card pollar-asset-modal"
      {...dialogProps(copy.customTitle)}
      data-theme={theme}
      style={cssVars}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="pollar-modal-header">
        <div className="pollar-modal-header-actions">
          <button className="pollar-modal-close" onClick={onBack} disabled={busy} aria-label={copy.back}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h2 className="pollar-modal-title">{copy.customTitle}</h2>
        </div>
        <button className="pollar-modal-close" onClick={onClose} aria-label={copy.close}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <p className="pollar-asset-custom-hint">{copy.customHint}</p>

      <div className="pollar-field">
        <label className="pollar-label" htmlFor="pollar-trustline-code">
          {copy.assetCode}
        </label>
        <input
          id="pollar-trustline-code"
          className="pollar-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="USDC"
          maxLength={12}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
        />
      </div>

      <div className="pollar-field">
        <label className="pollar-label" htmlFor="pollar-trustline-issuer">
          {copy.issuer}
        </label>
        <input
          id="pollar-trustline-issuer"
          className="pollar-input"
          value={issuer}
          onChange={(e) => setIssuer(e.target.value)}
          placeholder="G…"
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
        />
        {issuer.trim().length > 0 && !issuerOk && <span className="pollar-field-error">{copy.issuerInvalid}</span>}
      </div>

      <div className="pollar-field">
        <label className="pollar-label" htmlFor="pollar-trustline-limit">
          {copy.limit} <span className="pollar-label-optional">{copy.optional}</span>
        </label>
        <input
          id="pollar-trustline-limit"
          className="pollar-input"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          placeholder={copy.limitPlaceholder}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
        />
      </div>

      <AssetChange outcome={outcome} confirmation={confirmation} copy={copy} language={language} />

      <div className="pollar-modal-actions">
        <button type="button" className="pollar-btn-primary" onClick={submit} disabled={!canSubmit}>
          {busy ? (
            <>
              <span className="pollar-spinner pollar-spinner-sm" />
              {copy.enabling}
            </>
          ) : (
            copy.enableTrustline
          )}
        </button>
      </div>

      <PollarModalFooter />
    </div>
  );
}

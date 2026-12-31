'use client';

import { useInheritedLanguage } from '../../language-context';
import { AUTH_ERROR_CODES, AuthState, authStateErrorMessage, type PollarLanguage, WalletId } from '@pollar/core';
import { useState } from 'react';
import { ModalLogo, ModalStatusBanner, PollarModalFooter, type StateStatus } from '../commons';
import { buildModalCssVars, type ModalStyleOverrides } from '../modal-theme';
import { EmailCodeInput } from './EmailCodeInput';
import { GithubButton } from './GithubButton';
import { GoogleButton } from './GoogleButton';
import { LOGIN_COPY } from './login-copy';
import { dialogProps } from '../dialog-props';

// Also exported from this module: consumers import it from here (the dashboard's
// branding preview, among others).
export { buildModalCssVars } from '../modal-theme';
export type { ModalStyleOverrides } from '../modal-theme';

type WalletAdapterEntry = { id: WalletId; meta: { label: string; iconUrl?: string; group?: string } };

function WalletAdapterButtons({
  walletAdapters,
  onConnect,
  isLoading,
  variant = 'list',
}: {
  walletAdapters: WalletAdapterEntry[];
  onConnect: (id: WalletId) => void;
  isLoading: boolean;
  // 'list'  -> borderless rows for inside a group sub-picker (large icon + name).
  // 'entry' -> bordered buttons that match the root-level entries (Google, Wallet,
  //           Passkey) so a root adapter like Privy doesn't read as bare text.
  variant?: 'list' | 'entry';
}) {
  if (variant === 'entry') {
    return (
      <>
        {walletAdapters.map((a) => (
          <button
            key={a.id}
            type="button"
            disabled={isLoading}
            className="pollar-wallet-entry-btn"
            onClick={() => onConnect(a.id)}
          >
            {a.meta.iconUrl && <img src={a.meta.iconUrl} alt={a.meta.label} className="pollar-wallet-icon" />}
            {a.meta.label}
          </button>
        ))}
      </>
    );
  }
  return (
    <div className="pollar-wallet-list">
      {walletAdapters.map((a) => (
        <button
          key={a.id}
          type="button"
          disabled={isLoading}
          className="pollar-wallet-list-btn"
          onClick={() => onConnect(a.id)}
        >
          {a.meta.iconUrl && <img src={a.meta.iconUrl} alt={a.meta.label} className="pollar-wallet-list-icon" />}
          <span className="pollar-wallet-list-name">{a.meta.label}</span>
        </button>
      ))}
    </div>
  );
}

export function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="pollar-close-btn" onClick={onClick} aria-label={label}>
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M18 6L6 18M6 6l12 12" />
      </svg>
    </button>
  );
}

function authStateToStatus(step: AuthState['step']): StateStatus {
  const loading: AuthState['step'][] = [
    'creating_session',
    'sending_email',
    'verifying_email_code',
    'opening_oauth',
    'connecting_wallet',
    'signing_wallet_challenge',
    'authenticating_wallet',
    'creating_passkey',
    'deploying_smart_account',
    'authenticating',
  ];
  const success: AuthState['step'][] = ['authenticated', 'entering_code'];
  const error: AuthState['step'][] = ['error', 'wallet_not_installed'];

  if (loading.includes(step)) return 'LOADING';
  if (success.includes(step)) return 'SUCCESS';
  if (error.includes(step)) return 'ERROR';
  return 'NONE';
}

export interface LoginModalTemplateProps {
  theme: string;
  accentColor: string;
  /** Per-app modal chrome overrides (colors, card and button radius). */
  styleOverrides?: ModalStyleOverrides;
  logoUrl: string | null;
  emailEnabled: boolean;
  embeddedWallets: boolean;
  /** Show the passkey sign-in. Optional and off by default, so a template
   *  consumer that does not pass it keeps compiling. */
  passkeyLogin?: boolean;
  /** @deprecated Ignored: smart wallets are retired. */
  smartWallet?: boolean;
  providers: {
    google: boolean;
    discord: boolean;
    x: boolean;
    github: boolean;
    apple: boolean;
  };
  /** Registered wallet adapters to render as buttons (Freighter, Albedo, Privy, ...). */
  walletAdapters: WalletAdapterEntry[];
  appName: string;
  email?: string;
  onEmailChange?: (email: string) => void;
  onEmailSubmit?: () => void;
  onSocialLogin?: (provider: 'google' | 'github') => void;
  onWalletConnect?: (id: WalletId) => void;
  /** Sign in with a passkey the user has. */
  onLoginWithPasskey?: () => void;
  /** Create a passkey and a new account with it. */
  onSignUpWithPasskey?: () => void;
  /** @deprecated Never called: smart wallets are retired. */
  onLoginSmartWallet?: () => void;
  /** @deprecated Never called: smart wallets are retired. */
  onCreateSmartWallet?: () => void;
  authState: AuthState;
  codeInputKey?: number;
  onCodeSubmit?: (code: string) => void;
  onBack: () => void;
  onCancel: () => void;
  onRetry: () => void;
  /** Language of the modal's text. Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
  /** In the host's page instead of over a backdrop: no close button. */
  inline?: boolean;
}

export function LoginModalTemplate({
  theme,
  accentColor,
  styleOverrides,
  logoUrl,
  emailEnabled,
  embeddedWallets,
  passkeyLogin = false,
  providers,
  walletAdapters,
  appName,
  email = '',
  onEmailChange,
  onEmailSubmit,
  onSocialLogin,
  onWalletConnect,
  onLoginWithPasskey,
  onSignUpWithPasskey,
  authState,
  codeInputKey,
  onCodeSubmit,
  onBack,
  onCancel,
  onRetry,
  language: languageProp,
  inline = false,
}: LoginModalTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const copy = LOGIN_COPY[language];
  const [showPasskeyChooser, setShowPasskeyChooser] = useState(false);
  // Which wallet group's sub-picker is open (gateway label), or null for the root view.
  const [activeGroup, setActiveGroup] = useState<string | null>(null);

  const enabledSocial = Object.entries(providers).filter(([, enabled]) => enabled);

  // Split registered adapters into root-level buttons (no `meta.group`, e.g. Privy)
  // and gateway groups (adapters sharing a `meta.group` collapse behind one button
  // that opens a sub-picker - e.g. the Stellar Wallets Kit wallets under "Wallet").
  const rootAdapters = walletAdapters.filter((a) => !a.meta.group);
  const walletGroups = walletAdapters
    .filter((a) => a.meta.group)
    .reduce<{ label: string; adapters: WalletAdapterEntry[] }[]>((acc, a) => {
      const label = a.meta.group as string;
      const existing = acc.find((g) => g.label === label);
      if (existing) existing.adapters.push(a);
      else acc.push({ label, adapters: [a] });
      return acc;
    }, []);
  const activeGroupAdapters = walletGroups.find((g) => g.label === activeGroup)?.adapters ?? [];

  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides, 'hero');

  const status = authStateToStatus(authState.step);
  const isLoading = status === 'LOADING';
  const isEmailCodeError =
    authState.step === 'error' &&
    (authState.errorCode === AUTH_ERROR_CODES.EMAIL_CODE_EXPIRED ||
      authState.errorCode === AUTH_ERROR_CODES.EMAIL_CODE_INVALID ||
      // A rate limit or a server error on verify: the same code can go again.
      authState.errorCode === AUTH_ERROR_CODES.EMAIL_VERIFY_FAILED);
  const awaitingEmailCode = authState.step === 'entering_code' || authState.step === 'verifying_email_code' || isEmailCodeError;
  // The catalog's text in the modal's language when the backend named the
  // reason, else the text of the failure's kind.
  const statusMessage = authState.step === 'error' ? authStateErrorMessage(authState, language) : copy.status[authState.step];

  const BackButton = ({ onClick }: { onClick: () => void }) => (
    <button type="button" className="pollar-back-btn" onClick={onClick} aria-label={copy.back}>
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 19l-7-7 7-7" />
      </svg>
    </button>
  );

  return (
    <div
      className={`pollar-modal-card pollar-modal ${inline ? 'pollar-modal-card--inline' : ''}`}
      {...dialogProps(appName, inline)}
      style={cssVars}
      onClick={(e) => e.stopPropagation()}
    >
      {!inline && <CloseButton onClick={onCancel} label={copy.close} />}
      <div className="pollar-header">
        <div className="pollar-logo-wrap">
          <ModalLogo logoUrl={logoUrl} />
        </div>
        <h2 className="pollar-title">{appName}</h2>
        <p className="pollar-subtitle">{copy.subtitle}</p>
      </div>

      {awaitingEmailCode ? (
        <>
          <BackButton onClick={onBack} />
          <EmailCodeInput key={codeInputKey} email={email} onSubmit={onCodeSubmit ?? (() => {})} language={language} />
        </>
      ) : activeGroup ? (
        <>
          <BackButton onClick={() => setActiveGroup(null)} />
          <WalletAdapterButtons
            walletAdapters={activeGroupAdapters}
            onConnect={onWalletConnect ?? (() => {})}
            isLoading={isLoading}
          />
        </>
      ) : showPasskeyChooser ? (
        <>
          <BackButton onClick={() => setShowPasskeyChooser(false)} />
          <div className="pollar-wallet-section">
            <button type="button" disabled={isLoading} className="pollar-btn-primary" onClick={onLoginWithPasskey}>
              {copy.passkeyLogin}
            </button>
            <button type="button" disabled={isLoading} className="pollar-wallet-entry-btn" onClick={onSignUpWithPasskey}>
              {copy.passkeyCreate}
            </button>
            <p className="pollar-subtitle">{copy.passkeyCreateHint}</p>
          </div>
        </>
      ) : (
        <>
          {emailEnabled && (
            <div className="pollar-email-section">
              <input
                type="email"
                placeholder={copy.emailPlaceholder}
                value={email}
                disabled={isLoading}
                className="pollar-input"
                onChange={(e) => onEmailChange?.(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && onEmailSubmit?.()}
              />
              <button
                type="button"
                disabled={isLoading || !email}
                className="pollar-btn-primary"
                style={{ marginTop: '0.75rem' }}
                onClick={onEmailSubmit}
              >
                {copy.submit}
              </button>
            </div>
          )}

          {emailEnabled && enabledSocial.length > 0 && (
            <div className="pollar-divider">
              <div className="pollar-divider-line" />
              <div className="pollar-divider-label">
                <span className="pollar-divider-text">{copy.orContinueWith}</span>
              </div>
            </div>
          )}

          {enabledSocial.length > 0 && (
            <div className="pollar-social-list">
              {enabledSocial.some(([key]) => key === 'google') && (
                <GoogleButton disabled={isLoading} onClick={() => onSocialLogin?.('google')} />
              )}
              {enabledSocial.some(([key]) => key === 'github') && (
                <GithubButton disabled={isLoading} onClick={() => onSocialLogin?.('github')} />
              )}
            </div>
          )}

          {(embeddedWallets || passkeyLogin) && (
            <div className="pollar-wallet-section">
              {embeddedWallets && (
                <>
                  {walletGroups.map((g) => (
                    <button
                      key={g.label}
                      type="button"
                      disabled={isLoading}
                      className="pollar-wallet-entry-btn"
                      onClick={() => setActiveGroup(g.label)}
                    >
                      <svg
                        width="18"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                      </svg>
                      {g.label}
                    </button>
                  ))}
                  {rootAdapters.length > 0 && (
                    <WalletAdapterButtons
                      walletAdapters={rootAdapters}
                      onConnect={onWalletConnect ?? (() => {})}
                      isLoading={isLoading}
                      variant="entry"
                    />
                  )}
                </>
              )}

              {passkeyLogin && (
                <button
                  type="button"
                  disabled={isLoading}
                  className="pollar-wallet-entry-btn"
                  onClick={() => setShowPasskeyChooser(true)}
                >
                  <svg
                    width="18"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M16 8V6a4 4 0 00-8 0v2M5 8h14a1 1 0 011 1v10a1 1 0 01-1 1H5a1 1 0 01-1-1V9a1 1 0 011-1zm7 5v2" />
                  </svg>
                  {copy.passkey}
                </button>
              )}
            </div>
          )}
        </>
      )}

      <ModalStatusBanner
        message={statusMessage}
        status={status}
        onCancel={onCancel}
        onRetry={isEmailCodeError ? undefined : onRetry}
      />

      <PollarModalFooter />
    </div>
  );
}

/** Placeholder shown inside the login modal while the app config is loading, or
 *  when its remote fetch failed - instead of the empty shell that renders when
 *  `styles` is still the default `{}`. Mirrors the template's card chrome (logo,
 *  title, footer) so the swap to the real form isn't jarring. */
export function LoginModalStatus({
  status,
  theme,
  accentColor,
  styleOverrides,
  logoUrl,
  appName,
  onRetry,
  onCancel,
  language: languageProp,
  inline = false,
}: {
  status: 'loading' | 'error';
  theme: string;
  accentColor: string;
  styleOverrides?: ModalStyleOverrides;
  logoUrl: string | null;
  appName: string;
  onRetry: () => void;
  onCancel: () => void;
  language?: PollarLanguage | undefined;
  inline?: boolean;
}) {
  const language = useInheritedLanguage(languageProp);
  const copy = LOGIN_COPY[language];
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides, 'hero');
  return (
    <div
      className={`pollar-modal-card pollar-modal ${inline ? 'pollar-modal-card--inline' : ''}`}
      {...dialogProps(appName, inline)}
      style={cssVars}
      onClick={(e) => e.stopPropagation()}
    >
      {!inline && <CloseButton onClick={onCancel} label={copy.close} />}
      <div className="pollar-header">
        <div className="pollar-logo-wrap">
          <ModalLogo logoUrl={logoUrl} />
        </div>
        <h2 className="pollar-title">{appName}</h2>
        <p className="pollar-subtitle">{copy.subtitle}</p>
      </div>

      {status === 'loading' ? (
        <div className="pollar-loading-block">
          <div className="pollar-spinner" />
          <span>{copy.loading}</span>
        </div>
      ) : (
        <div className="pollar-wallet-section">
          <p className="pollar-modal-error">{copy.loadError}</p>
          <button type="button" className="pollar-btn-primary" onClick={onRetry}>
            {copy.tryAgain}
          </button>
        </div>
      )}

      <PollarModalFooter />
    </div>
  );
}

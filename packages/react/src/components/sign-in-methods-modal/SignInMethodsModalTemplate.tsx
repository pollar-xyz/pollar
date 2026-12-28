'use client';

import type { PasskeySigningState, PollarLanguage, SignInMethod } from '@pollar/core';
import { useInheritedLanguage } from '../../language-context';
import { PollarModalFooter } from '../commons';
import { dialogProps } from '../dialog-props';
import { buildModalCssVars, type ModalStyleOverrides } from '../modal-theme';
import { SIGN_IN_METHODS_COPY } from './sign-in-methods-copy';

/**
 * The email form: typing the one to add, waiting for its code, or waiting for the
 * code that lets a user who lost the passkey sign with a click again.
 */
export type SignInEmailStep = 'closed' | 'email' | 'code' | 'lost';

export interface SignInMethodsModalTemplateProps {
  theme: string;
  accentColor: string;
  styleOverrides?: ModalStyleOverrides;
  /** Null while they load. */
  methods: SignInMethod[] | null;
  /** Whether the user signs with a passkey; null while it loads. */
  signing: PasskeySigningState | null;
  passkeyAvailable: boolean;
  /** The providers the app offers; those the user has not linked get a button. */
  providers?: ('google' | 'github')[];
  /** What is running: `passkey`, `email`, `code`, or the id being removed. */
  busy: string | null;
  error: string | null;
  emailStep: SignInEmailStep;
  email: string;
  code: string;
  onEmailStep: (step: SignInEmailStep) => void;
  onEmail: (email: string) => void;
  onCode: (code: string) => void;
  onAddPasskey: () => void;
  onAddProvider?: (provider: 'google' | 'github') => void;
  onSendCode: () => void;
  onConfirmCode: () => void;
  onRemove: (id: string) => void;
  onSignWithPasskey: (id: string) => void;
  onSignWithClick: () => void;
  onLostPasskey: (email: string) => void;
  onClose: () => void;
  /** Language of the modal's text. Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
}

export function SignInMethodsModalTemplate({
  theme,
  accentColor,
  styleOverrides,
  methods,
  signing,
  passkeyAvailable,
  providers = [],
  busy,
  error,
  emailStep,
  email,
  code,
  onEmailStep,
  onEmail,
  onCode,
  onAddPasskey,
  onAddProvider,
  onSendCode,
  onConfirmCode,
  onRemove,
  onSignWithPasskey,
  onSignWithClick,
  onLostPasskey,
  onClose,
  language: languageProp,
}: SignInMethodsModalTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const copy = SIGN_IN_METHODS_COPY[language];
  const linkedEmail = methods?.find((m) => m.provider === 'email')?.email ?? null;
  const hasEmail = linkedEmail !== null;

  return (
    <div
      className="pollar-modal-card pollar-sign-in-methods"
      {...dialogProps(copy.title)}
      data-theme={theme}
      style={buildModalCssVars(theme, accentColor, styleOverrides)}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="pollar-modal-header">
        <h2 className="pollar-modal-title">{copy.title}</h2>
        <button type="button" className="pollar-modal-close" onClick={onClose} aria-label={copy.close}>
          ✕
        </button>
      </div>
      <p className="pollar-sign-in-methods-note">{signing?.setupRequired ? copy.setupNote : copy.subtitle}</p>

      {!methods && !error && (
        <div className="pollar-loading-block">
          <div className="pollar-spinner" />
          <span>{copy.loading}</span>
        </div>
      )}

      {methods?.map((m) => {
        const name = copy.names[m.provider];
        return (
          <div key={m.id} className="pollar-sign-in-methods-row">
            <div>
              <strong>{name}</strong>
              <span>{m.email ?? copy.addedOn(new Date(m.createdAt).toLocaleDateString(language))}</span>
              {m.signs && signing?.active && <span>{copy.signs}</span>}
              {m.provider === 'passkey' && !m.signs && signing && signing.mode !== 'DISABLED' && (
                <button
                  type="button"
                  className="pollar-sign-in-methods-link"
                  disabled={!!busy}
                  onClick={() => onSignWithPasskey(m.id)}
                >
                  {copy.signWithIt}
                </button>
              )}
            </div>
            {m.removable && (
              <button
                type="button"
                disabled={!!busy}
                onClick={() => onRemove(m.id)}
                aria-label={copy.remove(m.email ?? name)}
                title={copy.remove(m.email ?? name)}
              >
                {busy === m.id ? <span className="pollar-spinner pollar-spinner-sm" /> : '✕'}
              </button>
            )}
          </div>
        );
      })}

      {error && (
        <p className="pollar-sign-in-methods-error" role="alert">
          {error}
        </p>
      )}

      {methods && passkeyAvailable && (
        <button type="button" className="pollar-btn-primary" disabled={!!busy} onClick={onAddPasskey}>
          {copy.addPasskey}
        </button>
      )}
      {methods &&
        providers
          .filter((provider) => !methods.some((m) => m.provider === provider))
          .map((provider) => (
            <button
              key={provider}
              type="button"
              className="pollar-wallet-entry-btn"
              disabled={!!busy}
              onClick={() => onAddProvider?.(provider)}
            >
              {copy.addProvider(copy.names[provider])}
            </button>
          ))}
      {methods && !hasEmail && emailStep === 'closed' && (
        <button type="button" className="pollar-wallet-entry-btn" disabled={!!busy} onClick={() => onEmailStep('email')}>
          {copy.addEmail}
        </button>
      )}
      {signing?.active && signing.mode !== 'REQUIRED' && emailStep !== 'lost' && (
        <button type="button" className="pollar-sign-in-methods-link" disabled={!!busy} onClick={onSignWithClick}>
          {copy.signWithClick}
        </button>
      )}
      {signing?.active && linkedEmail && emailStep === 'closed' && (
        <button
          type="button"
          className="pollar-sign-in-methods-link"
          disabled={!!busy}
          onClick={() => onLostPasskey(linkedEmail)}
        >
          {copy.lostPasskey}
        </button>
      )}
      {emailStep === 'lost' && <p className="pollar-sign-in-methods-note">{copy.lostPasskeyNote(email)}</p>}
      {emailStep !== 'closed' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (emailStep === 'email') onSendCode();
            else onConfirmCode();
          }}
        >
          {emailStep === 'email' ? (
            <input
              type="email"
              className="pollar-input"
              placeholder={copy.emailPlaceholder}
              aria-label={copy.addEmail}
              value={email}
              onChange={(e) => onEmail(e.target.value)}
            />
          ) : (
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              className="pollar-input"
              placeholder={copy.codePlaceholder(email)}
              aria-label={copy.codePlaceholder(email)}
              value={code}
              onChange={(e) => onCode(e.target.value)}
            />
          )}
          <button
            type="submit"
            className="pollar-btn-primary"
            disabled={!!busy || !(emailStep === 'email' ? email : code).trim()}
          >
            {emailStep === 'email' ? copy.sendCode : copy.confirm}
          </button>
        </form>
      )}
      <PollarModalFooter />
    </div>
  );
}

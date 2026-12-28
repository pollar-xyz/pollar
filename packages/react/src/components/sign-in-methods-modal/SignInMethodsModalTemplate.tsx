'use client';

import type { PollarLanguage, SignInMethod } from '@pollar/core';
import { useInheritedLanguage } from '../../language-context';
import { PollarModalFooter } from '../commons';
import { dialogProps } from '../dialog-props';
import { buildModalCssVars, type ModalStyleOverrides } from '../modal-theme';
import { SIGN_IN_METHODS_COPY } from './sign-in-methods-copy';

/** The email being added: typed, then waiting for its code. */
export type SignInEmailStep = 'closed' | 'email' | 'code';

export interface SignInMethodsModalTemplateProps {
  theme: string;
  accentColor: string;
  styleOverrides?: ModalStyleOverrides;
  /** Null while they load. */
  methods: SignInMethod[] | null;
  passkeyAvailable: boolean;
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
  onSendCode: () => void;
  onConfirmCode: () => void;
  onRemove: (id: string) => void;
  onClose: () => void;
  /** Language of the modal's text. Defaults to the user's device; the modal passes the resolved one. */
  language?: PollarLanguage | undefined;
}

export function SignInMethodsModalTemplate({
  theme,
  accentColor,
  styleOverrides,
  methods,
  passkeyAvailable,
  busy,
  error,
  emailStep,
  email,
  code,
  onEmailStep,
  onEmail,
  onCode,
  onAddPasskey,
  onSendCode,
  onConfirmCode,
  onRemove,
  onClose,
  language: languageProp,
}: SignInMethodsModalTemplateProps) {
  const language = useInheritedLanguage(languageProp);
  const copy = SIGN_IN_METHODS_COPY[language];
  const hasEmail = !!methods?.some((m) => m.provider === 'email');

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
      <p className="pollar-sign-in-methods-note">{copy.subtitle}</p>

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
      {methods && !hasEmail && emailStep === 'closed' && (
        <button type="button" className="pollar-wallet-entry-btn" disabled={!!busy} onClick={() => onEmailStep('email')}>
          {copy.addEmail}
        </button>
      )}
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

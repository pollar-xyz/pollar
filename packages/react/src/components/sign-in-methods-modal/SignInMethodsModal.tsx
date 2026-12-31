'use client';

import { authErrorMessage, isPollarApiError, type SignInMethodsState, transactionErrorMessage } from '@pollar/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { modalChrome } from '../modal-theme';
import { PollarOverlay } from '../PollarOverlay';
import '../shared.css';
import './SignInMethodsModal.css';
import { SIGN_IN_METHODS_COPY } from './sign-in-methods-copy';
import { SignInMethodsModalTemplate, type SignInEmailStep } from './SignInMethodsModalTemplate';

/**
 * The ways the signed-in user can sign in: add a passkey or an email to this
 * account, or remove one. It is where someone who signed up with Google or an
 * email gets a passkey that opens their own account and not a new one.
 */
export function SignInMethodsModal({ onClose }: { onClose: () => void }) {
  const { getClient, styles } = usePollar();
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  const language = useModalLanguage();
  const copy = SIGN_IN_METHODS_COPY[language];

  const [state, setState] = useState<SignInMethodsState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailStep, setEmailStep] = useState<SignInEmailStep>('closed');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');

  const copyRef = useRef({ copy, language });
  copyRef.current = { copy, language };
  const run = useCallback(async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
    } catch (err) {
      const { copy, language } = copyRef.current;
      const known = isPollarApiError(err)
        ? (authErrorMessage(err.code, language) ?? transactionErrorMessage(err.code, null, language))
        : null;
      // The browser's answer when the user closes the passkey prompt or lets it time out.
      const dismissed = err instanceof Error && err.name === 'NotAllowedError';
      setError(known ?? (dismissed ? copy.cancelled : copy.failed));
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void run('load', async () => setState(await getClient().signInMethods.list()));
  }, [getClient, run]);

  const api = () => getClient().signInMethods;
  return (
    <PollarOverlay style={overlayStyle} onClick={busy && busy !== 'load' ? undefined : onClose}>
      <SignInMethodsModalTemplate
        theme={theme}
        accentColor={accentColor}
        styleOverrides={styleOverrides}
        methods={state?.methods ?? null}
        signing={state?.passkeySigning ?? null}
        passkeyAvailable={api().passkeyAvailable}
        providers={(['google', 'github'] as const).filter((provider) => styles.providers?.[provider])}
        busy={busy}
        error={error}
        emailStep={emailStep}
        email={email}
        code={code}
        onEmailStep={setEmailStep}
        onEmail={setEmail}
        onCode={setCode}
        onAddPasskey={() => void run('passkey', async () => setState(await api().addPasskey()))}
        onAddProvider={(provider) => void run(provider, async () => setState(await api().addProvider(provider)))}
        onSendCode={() =>
          void run('email', async () => {
            await api().startEmail(email.trim());
            setEmailStep('code');
          })
        }
        onConfirmCode={() =>
          void run('code', async () => {
            const proven = code.trim();
            setState(await (emailStep === 'lost' ? api().signWithClickByEmail(proven) : api().confirmEmail(proven)));
            setEmailStep('closed');
            setCode('');
          })
        }
        onRemove={(id) => void run(id, async () => setState(await api().remove(id)))}
        onSignWithPasskey={(id) => void run('signing', async () => setState(await api().signWithPasskey(id)))}
        onSignWithClick={() => void run('signing', async () => setState(await api().signWithClick()))}
        onLostPasskey={(linked) =>
          void run('email', async () => {
            await api().startEmail(linked);
            setEmail(linked);
            setCode('');
            setEmailStep('lost');
          })
        }
        onClose={onClose}
        language={language}
      />
    </PollarOverlay>
  );
}

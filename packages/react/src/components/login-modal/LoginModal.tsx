'use client';

import {
  AUTH_ERROR_CODES,
  AuthState,
  InteractiveAuthAdapter,
  isInteractiveAuthAdapter,
  PollarLoginOptions,
  WalletChain,
  WalletId,
} from '@pollar/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { modalChrome } from '../modal-theme';
import { LoginModalStatus, LoginModalTemplate } from './LoginModalTemplate';
import { PrivyLoginSubmodal } from './PrivyLoginSubmodal';
import '../shared.css';
import './LoginModal.css';
import { ModalFrame } from '../ModalFrame';

type TimeoutHandle = ReturnType<typeof setTimeout>;

interface LoginModalProps {
  onClose: () => void;
  /** In the host's page instead of over a backdrop (`LoginFlow`). */
  inline?: boolean;
}

export function LoginModal({ onClose, inline = false }: LoginModalProps) {
  const [email, setEmail] = useState('');
  const { getClient, styles, appConfig: config, configStatus, retryConfig } = usePollar();
  const [authState, setAuthState] = useState<AuthState>(() => getClient().getAuthState());
  const language = useModalLanguage();
  // Registered wallet adapters (built-ins + config) -> one login button each.
  // An adapter only shows when the app serves its chain: a Phantom login on an
  // app without Solana would leave the user with a wallet the app cannot use.
  const servedChains = config?.application?.chains as WalletChain[] | undefined;
  const walletAdapters = useMemo(
    () =>
      getClient()
        .listWalletAdapters()
        .filter((a) => !servedChains || servedChains.includes(a.chain)),
    [getClient, servedChains],
  );
  const [codeInputKey, setCodeInputKey] = useState(0);
  const pendingEmail = useRef<string | null>(null);
  // When set, an interactive adapter (e.g. Privy) takes over the modal with its
  // own login sub-view instead of going straight to login({ provider }).
  const [interactiveAdapter, setInteractiveAdapter] = useState<InteractiveAuthAdapter | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const autoCloseTimer = useRef<TimeoutHandle | null>(null);

  useEffect(() => {
    const unsubscribe = getClient().onAuthStateChange((next) => {
      setAuthState(next);
      if (next.step === 'entering_email' && pendingEmail.current) {
        getClient().sendEmailCode(pendingEmail.current);
        pendingEmail.current = null;
      }
      // A code the server refused is of no use in the boxes: wrong, expired, or
      // the one that locked the address.
      if (
        next.step === 'error' &&
        (next.errorCode === AUTH_ERROR_CODES.EMAIL_CODE_INVALID ||
          next.errorCode === AUTH_ERROR_CODES.EMAIL_CODE_EXPIRED ||
          next.code === 'EMAIL_CODE_LOCKED')
      ) {
        setCodeInputKey((k) => k + 1);
      }
      if (next.step === 'authenticated') {
        // Clear any timer already pending - if `authenticated` fires more than
        // once, overwriting the handle would orphan the previous timeout
        // (cleanup only tracks the latest).
        if (autoCloseTimer.current !== null) {
          clearTimeout(autoCloseTimer.current);
        }
        autoCloseTimer.current = setTimeout(() => {
          autoCloseTimer.current = null;
          onCloseRef.current();
        }, 1000);
      }
    });
    return () => {
      unsubscribe();
      if (autoCloseTimer.current !== null) {
        clearTimeout(autoCloseTimer.current);
        autoCloseTimer.current = null;
      }
    };
  }, [getClient]);

  const { logoUrl, emailEnabled, embeddedWallets, smartWallet, providers } = styles;
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  // Opt-in: the Smart Wallet (passkey) option only shows when the dashboard
  // explicitly enables it. Absent -> hidden.
  const smartWalletEnabled = smartWallet ?? false;
  // The heading is the app's name unless Branding set a custom one. Blank counts
  // as unset, which is what the dashboard sends when the field is cleared.
  const modalTitle = styles.modalTitle?.trim() || config.application?.name || 'Pollar';

  function handleClose() {
    setEmail('');
    getClient().cancelLogin();
    onClose();
  }

  function handleEmailSubmit() {
    if (!email) return;
    pendingEmail.current = email;
    getClient().beginEmailLogin();
  }

  function handleSocialLogin(provider: 'google' | 'github') {
    getClient().login({ provider });
  }

  function handleWalletConnect(type: WalletId) {
    // Interactive adapters (e.g. Privy) drive their own multi-step login that we
    // render as a sub-modal; open it instead of going straight to login().
    const adapter = getClient().getWalletAdapter(type);
    if (isInteractiveAuthAdapter(adapter)) {
      setInteractiveAdapter(adapter);
      return;
    }
    // Any other registered wallet adapter (freighter/albedo/swk...). The adapter
    // opens its own connect/auth UI; the SDK wraps the generic SEP-10 flow.
    getClient().login({ provider: type } as PollarLoginOptions);
  }

  function handleLoginSmartWallet() {
    getClient().loginSmartWallet();
  }

  function handleCreateSmartWallet() {
    getClient().createSmartWallet();
  }

  function handleVerifyCode(code: string) {
    getClient().verifyEmailCode(code);
  }

  function handleBack() {
    setEmail('');
    getClient().cancelLogin();
  }

  function handleRetry() {
    // A rate-limited send goes again on the same login, with the email already typed.
    if (
      authState.step === 'error' &&
      authState.errorCode === AUTH_ERROR_CODES.EMAIL_SEND_FAILED &&
      authState.code === 'RATE_LIMITED' &&
      authState.clientSessionId &&
      authState.email
    ) {
      getClient().sendEmailCode(authState.email);
      return;
    }
    getClient().logout();
    if (styles.emailEnabled) {
      getClient().beginEmailLogin();
    }
  }

  function handleInteractiveAuthenticated() {
    const provider = interactiveAdapter?.type;
    setInteractiveAdapter(null);
    if (provider) {
      // Provider login (Privy) is done; run the normal flow so connect() + SEP-10
      // execute against the now-authenticated wallet.
      getClient().login({ provider } as PollarLoginOptions);
    }
  }

  return (
    <ModalFrame inline={inline} overlayStyle={overlayStyle} onClose={handleClose}>
      {configStatus !== 'ready' ? (
        <LoginModalStatus
          status={configStatus === 'error' ? 'error' : 'loading'}
          theme={theme}
          accentColor={accentColor}
          styleOverrides={styleOverrides}
          logoUrl={logoUrl ?? null}
          appName={modalTitle}
          onRetry={retryConfig}
          onCancel={handleClose}
          language={language}
          inline={inline}
        />
      ) : interactiveAdapter ? (
        <PrivyLoginSubmodal
          adapter={interactiveAdapter}
          theme={theme}
          accentColor={accentColor}
          styleOverrides={styleOverrides}
          logoUrl={logoUrl ?? null}
          appName={modalTitle}
          onBack={() => setInteractiveAdapter(null)}
          onCancel={handleClose}
          onAuthenticated={handleInteractiveAuthenticated}
          language={language}
          inline={inline}
        />
      ) : (
        <LoginModalTemplate
          theme={theme}
          accentColor={accentColor}
          styleOverrides={styleOverrides}
          logoUrl={logoUrl ?? null}
          emailEnabled={!!emailEnabled}
          embeddedWallets={!!embeddedWallets}
          smartWallet={smartWalletEnabled}
          providers={{
            google: !!providers?.google,
            discord: !!providers?.discord,
            x: !!providers?.x,
            github: !!providers?.github,
            apple: !!providers?.apple,
          }}
          walletAdapters={walletAdapters}
          appName={modalTitle}
          email={email}
          onEmailChange={setEmail}
          onEmailSubmit={handleEmailSubmit}
          onSocialLogin={handleSocialLogin}
          onWalletConnect={handleWalletConnect}
          onLoginSmartWallet={handleLoginSmartWallet}
          onCreateSmartWallet={handleCreateSmartWallet}
          authState={authState}
          codeInputKey={codeInputKey}
          onCodeSubmit={handleVerifyCode}
          onBack={handleBack}
          onCancel={handleClose}
          onRetry={handleRetry}
          language={language}
          inline={inline}
        />
      )}
    </ModalFrame>
  );
}

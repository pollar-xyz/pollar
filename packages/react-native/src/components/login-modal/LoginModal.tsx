import { AUTH_ERROR_CODES, AuthState } from '@pollar/core';
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { LoginModalTemplate } from './LoginModalUI';

interface LoginModalProps {
  onClose: () => void;
}

export function LoginModal({ onClose }: LoginModalProps) {
  const [email, setEmail] = useState('');
  const { getClient, styles, config } = usePollar();
  const [authState, setAuthState] = useState<AuthState>(() => getClient().getAuthState());
  const language = useModalLanguage();
  const [codeInputKey, setCodeInputKey] = useState(0);
  const pendingEmail = useRef<string | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    let closing: ReturnType<typeof setTimeout> | undefined;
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
        clearTimeout(closing);
        closing = setTimeout(() => onCloseRef.current(), 1000);
      }
    });
    return () => {
      clearTimeout(closing);
      unsubscribe();
    };
  }, []);

  const { theme = 'light', accentColor = '#005DB4', logoUrl, emailEnabled, providers } = styles;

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

  return (
    <TouchableWithoutFeedback onPress={handleClose}>
      <View style={stylesUI.overlay}>
        <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
          <View style={stylesUI.modalWrapper}>
            <LoginModalTemplate
              theme={theme}
              accentColor={accentColor}
              logoUrl={logoUrl ?? null}
              emailEnabled={!!emailEnabled}
              providers={{
                google: !!providers?.google,
                discord: !!providers?.discord,
                x: !!providers?.x,
                github: !!providers?.github,
                apple: !!providers?.apple,
              }}
              appName={config.application?.name ?? 'Pollar'}
              email={email}
              onEmailChange={setEmail}
              onEmailSubmit={handleEmailSubmit}
              onSocialLogin={handleSocialLogin}
              // Without the native ceremony in the client config there is no passkey to offer.
              passkeyLogin={!!styles.passkeyLogin && getClient().signInMethods.passkeyAvailable}
              onLoginWithPasskey={() => getClient().loginWithPasskey()}
              onSignUpWithPasskey={() => getClient().signUpWithPasskey()}
              authState={authState}
              codeInputKey={codeInputKey}
              onCodeSubmit={handleVerifyCode}
              onBack={handleBack}
              onCancel={handleClose}
              onRetry={handleRetry}
              language={language}
            />
          </View>
        </TouchableWithoutFeedback>
      </View>
    </TouchableWithoutFeedback>
  );
}

const stylesUI = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 50,
  },
  modalWrapper: {
    width: '100%',
    maxWidth: 400,
  },
});

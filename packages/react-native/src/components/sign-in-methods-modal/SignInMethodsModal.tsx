import { authErrorMessage, isPollarApiError, type SignInMethodsState, transactionErrorMessage } from '@pollar/core';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { PollarModalFooter, PollarOverlay } from '../commons';
import { SIGN_IN_METHODS_COPY } from './sign-in-methods-copy';

/** The email form: the one to add, its code, or the code that lets a user who lost the passkey sign with a tap again. */
type EmailStep = 'closed' | 'email' | 'code' | 'lost';

/**
 * The ways the signed-in user can sign in: add a passkey or an email to this
 * account, sign with a passkey, or remove one. It is where someone who signed up
 * with Google or an email gets a passkey that opens their own account and not a
 * new one. Passkeys need `createNativePasskeys` in the client config.
 */
export function SignInMethodsModal({ onClose }: { onClose: () => void }) {
  const { getClient, styles } = usePollar();
  const { theme = 'light', accentColor = '#005DB4' } = styles;
  const language = useModalLanguage();
  const copy = SIGN_IN_METHODS_COPY[language];
  const isDark = theme === 'dark';
  const text = { color: isDark ? '#ffffff' : '#111827' };
  const muted = { color: isDark ? '#9ca3af' : '#6b7280' };
  const border = { borderColor: isDark ? '#374151' : '#e5e7eb' };

  const [state, setState] = useState<SignInMethodsState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<EmailStep>('closed');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');

  const words = useRef({ copy, language });
  words.current = { copy, language };
  const run = useCallback(async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
    } catch (err) {
      const { copy, language } = words.current;
      const known = isPollarApiError(err)
        ? (authErrorMessage(err.code, language) ?? transactionErrorMessage(err.code, null, language))
        : null;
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
  const signing = state?.passkeySigning;
  const linkedEmail = state?.methods.find((m) => m.provider === 'email')?.email ?? null;

  const button = (label: string, onPress: () => void, primary = false, disabled = false) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!!busy || disabled}
      onPress={onPress}
      style={[
        local.btn,
        border,
        primary ? { backgroundColor: accentColor, borderColor: accentColor } : null,
        { opacity: busy || disabled ? 0.55 : 1 },
      ]}
    >
      <Text style={[local.btnText, primary ? { color: '#fff' } : text]}>{label}</Text>
    </TouchableOpacity>
  );
  const link = (label: string, onPress: () => void) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} disabled={!!busy} onPress={onPress} hitSlop={8}>
      <Text style={{ color: accentColor }}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <PollarOverlay onCancel={onClose}>
      <View style={[local.card, border, { backgroundColor: isDark ? '#1a1a1a' : '#ffffff' }]}>
        <View style={local.row}>
          <Text accessibilityRole="header" style={[local.title, text]}>
            {copy.title}
          </Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel={copy.close} hitSlop={8}>
            <Text style={[muted, { fontSize: 18 }]}>x</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={local.body} keyboardShouldPersistTaps="handled">
          <Text style={muted}>{signing?.setupRequired ? copy.setupNote : copy.subtitle}</Text>
          {!state && !error && <Text style={muted}>{copy.loading}</Text>}
          {state?.methods.map((m) => (
            <View key={m.id} style={[local.row, local.method, border]}>
              <View style={local.info}>
                <Text style={[local.btnText, text]}>{copy.names[m.provider]}</Text>
                <Text style={muted}>{m.email ?? copy.addedOn(new Date(m.createdAt).toLocaleDateString(language))}</Text>
                {m.signs && signing?.active && <Text style={muted}>{copy.signs}</Text>}
                {m.provider === 'passkey' &&
                  !m.signs &&
                  signing &&
                  signing.mode !== 'DISABLED' &&
                  link(copy.signWithIt, () => void run('signing', async () => setState(await api().signWithPasskey(m.id))))}
              </View>
              {m.removable && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={copy.remove(m.email ?? copy.names[m.provider])}
                  disabled={!!busy}
                  hitSlop={8}
                  onPress={() => void run(m.id, async () => setState(await api().remove(m.id)))}
                >
                  <Text style={[muted, { fontSize: 18 }]}>x</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
          {error && (
            <Text accessibilityRole="alert" style={{ color: isDark ? '#f87171' : '#b91c1c' }}>
              {error}
            </Text>
          )}
          {state &&
            api().passkeyAvailable &&
            button(copy.addPasskey, () => void run('passkey', async () => setState(await api().addPasskey())), true)}
          {state &&
            (['google', 'github'] as const)
              .filter((provider) => styles.providers?.[provider] && !state.methods.some((m) => m.provider === provider))
              .map((provider) => (
                <React.Fragment key={provider}>
                  {button(
                    copy.addProvider(copy.names[provider]),
                    () => void run(provider, async () => setState(await api().addProvider(provider))),
                  )}
                </React.Fragment>
              ))}
          {state && !linkedEmail && step === 'closed' && button(copy.addEmail, () => setStep('email'))}
          {signing?.active &&
            signing.mode !== 'REQUIRED' &&
            step !== 'lost' &&
            link(copy.signWithClick, () => void run('signing', async () => setState(await api().signWithClick())))}
          {signing?.active &&
            linkedEmail &&
            step === 'closed' &&
            link(
              copy.lostPasskey,
              () =>
                void run('email', async () => {
                  await api().startEmail(linkedEmail);
                  setEmail(linkedEmail);
                  setCode('');
                  setStep('lost');
                }),
            )}
          {step === 'lost' && <Text style={muted}>{copy.lostPasskeyNote(email)}</Text>}
          {step === 'email' && (
            <>
              <TextInput
                style={[local.input, border, text]}
                placeholder={copy.emailPlaceholder}
                placeholderTextColor={muted.color}
                accessibilityLabel={copy.addEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
              {button(
                copy.sendCode,
                () =>
                  void run('email', async () => {
                    await api().startEmail(email.trim());
                    setStep('code');
                  }),
                true,
                !email.trim(),
              )}
            </>
          )}
          {(step === 'code' || step === 'lost') && (
            <>
              <TextInput
                style={[local.input, border, text]}
                placeholder={copy.codePlaceholder(email)}
                placeholderTextColor={muted.color}
                accessibilityLabel={copy.codePlaceholder(email)}
                keyboardType="number-pad"
                value={code}
                onChangeText={setCode}
              />
              {button(
                copy.confirm,
                () =>
                  void run('code', async () => {
                    const proven = code.trim();
                    setState(await (step === 'lost' ? api().signWithClickByEmail(proven) : api().confirmEmail(proven)));
                    setStep('closed');
                    setCode('');
                  }),
                true,
                !code.trim(),
              )}
            </>
          )}
        </ScrollView>
        <PollarModalFooter />
      </View>
    </PollarOverlay>
  );
}

const local = StyleSheet.create({
  card: { width: '100%', maxWidth: 420, maxHeight: '90%', borderRadius: 16, borderWidth: 1, padding: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '600', flexShrink: 1 },
  body: { gap: 10, paddingVertical: 12 },
  method: { borderWidth: 1, borderRadius: 10, padding: 12 },
  info: { flexShrink: 1, gap: 2 },
  btn: { alignItems: 'center', paddingVertical: 11, borderRadius: 10, borderWidth: 1 },
  btnText: { fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, minHeight: 44 },
});

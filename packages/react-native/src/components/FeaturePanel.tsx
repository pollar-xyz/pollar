import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import type {
  RampRoute,
  DistributionRule,
  EarnOpportunity,
  EarnProviderId,
  EarnPosition,
  SolanaEarnOpportunity,
  SolanaEarnPosition,
  SolanaSwapOptions,
  SolanaSwapQuote,
  PendingConfirmation,
  PollarLanguage,
  SwapDestinationChain,
  SwapSettlement,
  SwapQuote,
  SwapToken,
  WalletChain,
  EnabledAssetRecord,
  RampDirection,
  RampOrder,
  RampQuote,
  RampSignatureAction,
} from '@pollar/core';
import {
  describeRampAction,
  hederaEvmAddress,
  isRampOrderSettled,
  rampLegStatus,
  rampLegTitle,
  rampQuoteFields,
  rampOrderResolutionText,
} from '@pollar/core';
import { usePollar } from '../context';
import { useModalLanguage } from '../language';
import { stellarNotReadyReason } from '../wallet-not-ready';
import { FEATURE_COPY } from './feature-copy';
import { ActionButton, ActionState, Card, Choice, Field, Label, ResultView, useAction, useNativeColors } from './native-ui';
import { CHAIN_LOGOS, tokenLogoOf } from '../constants';
import { InlineAssetLogo, TxExplorerLink, TxReview } from './tx-review/TxReview';
import { TX_REVIEW_COPY } from './tx-review/tx-review-copy';
import {
  earnOutcome,
  reviewForEarn,
  reviewFromRequest,
  type EarnReviewParts,
  type TxReviewData,
} from './tx-review/tx-review-model';
import { CONFIRM_COPY } from './confirm-modal/confirm-copy';
import { useInlineConfirmation, useTrackOwnCall } from '../useInlineConfirmation';
import { explorerTxUrl } from './explorer';
import { TxStatusBody } from './transaction-modal/TxStatusBody';

export type FeatureName =
  | 'authentication'
  | 'logout'
  | 'chains'
  | 'wallet'
  | 'transactions'
  | 'send'
  | 'receive'
  | 'assets'
  | 'history'
  | 'sessions'
  | 'kyc'
  | 'ramp'
  | 'swap'
  | 'earn'
  | 'distribution';
export function ChainSelect({ value, onChange }: { value: WalletChain; onChange: (value: WalletChain) => void }) {
  const { wallets } = usePollar();
  const language = useModalLanguage();
  const copy = FEATURE_COPY[language];
  const chains = [...new Set(wallets.map((w) => w.chain ?? 'STELLAR'))];
  return (
    <Choice
      label={copy.chain}
      labels={TX_REVIEW_COPY[language].chains}
      icons={CHAIN_LOGOS}
      value={value}
      options={chains.length ? chains : ['STELLAR']}
      onChange={onChange}
    />
  );
}

/** The chains the user holds a wallet on, Stellar when none is read yet. */
function useWalletChains(): WalletChain[] {
  const { wallets } = usePollar();
  const chains = [...new Set(wallets.map((w) => w.chain ?? 'STELLAR'))];
  return chains.length ? chains : ['STELLAR'];
}

/**
 * The panel's network next to its title, out of the form: switching it changes
 * every asset, balance and route the panel shows. Chips on the form, a label
 * while its transaction runs, nothing for a single network.
 */
function NetworkChoice<T extends WalletChain>({
  options,
  value,
  onChange,
  locked = false,
  disabled = false,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  locked?: boolean;
  disabled?: boolean;
}) {
  const c = useNativeColors();
  const names = TX_REVIEW_COPY[useModalLanguage()].chains;
  if (options.length < 2) return null;
  const logo = (chain: T) =>
    CHAIN_LOGOS[chain] ? (
      <Image source={{ uri: CHAIN_LOGOS[chain] }} style={{ width: 16, height: 16, borderRadius: 8 }} />
    ) : null;
  if (locked) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={names[value]}>
        {logo(value)}
        <Text style={{ color: c.muted, fontWeight: '600' }}>{names[value]}</Text>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup">
      {options.map((chain) => (
        <Pressable
          key={chain}
          accessibilityRole="radio"
          accessibilityLabel={names[chain]}
          accessibilityState={{ checked: chain === value, disabled }}
          disabled={disabled}
          onPress={() => chain !== value && onChange(chain)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 5,
            paddingHorizontal: 10,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: chain === value ? c.accent : c.border,
            opacity: disabled ? 0.5 : 1,
          }}
        >
          {logo(chain)}
          <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>{names[chain]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Whether the panel's transaction is under way: its network is a label then. */
const runningTx = (step: string) => step !== 'idle' && step !== 'success' && step !== 'error';
export function AssetSelect({
  assets,
  value,
  onChange,
}: {
  assets: EnabledAssetRecord[];
  value: string;
  onChange: (value: string) => void;
}) {
  const copy = FEATURE_COPY[useModalLanguage()];
  const keys = assets.map(assetKey);
  return <Choice label={copy.asset} value={value} options={keys} icons={logosOfKeys(keys)} onChange={onChange} />;
}
export const assetKey = (asset: { chain?: WalletChain; code: string; issuer?: string }) =>
  [asset.chain ?? 'STELLAR', asset.code, asset.issuer ?? 'native'].join(':');
const assetIdOf = (asset: { type?: string; issuer?: string }): { assetId?: string } => {
  const assetId = asset.type === 'native' ? 'native' : asset.issuer;
  return assetId ? { assetId } : {};
};
/** The logo of each token whose mint or contract is a known one on the chain. */
function logosOfMints(chain: WalletChain, mints: string[]): Record<string, string> {
  return Object.fromEntries(
    mints.flatMap((mint) => {
      const url = tokenLogoOf(chain, mint);
      return url ? [[mint, url]] : [];
    }),
  );
}
/** The logo of each {@link assetKey} whose token is a known one on its chain. */
function logosOfKeys(keys: string[]): Record<string, string> {
  return Object.fromEntries(
    keys.flatMap((key) => {
      const [chain, , assetId] = key.split(':');
      const url = tokenLogoOf(chain, assetId);
      return url ? [[key, url]] : [];
    }),
  );
}

/** Where the send modal opens: a starting point the user can change, never a lock. */
export interface SendModalOptions {
  chain?: WalletChain;
  /** Asset code, e.g. 'USDC'; the native asset when left out or not enabled on that chain. */
  asset?: string;
  destination?: string;
  amount?: string;
  /** Stellar only. */
  memo?: string;
  memoType?: 'text' | 'id' | 'hash';
  /** Called once per transaction the modal sends that lands. */
  onSuccess?: (result: { hash: string }) => void;
}

/** Where the swap modal opens. */
export interface SwapModalOptions {
  /** A network the app has swap venues on; the first one when left out or not offered. */
  chain?: 'STELLAR' | 'SOLANA';
  /** Asset codes, e.g. 'XLM' and 'USDC'. */
  sell?: string;
  buy?: string;
  amount?: string;
  /** Solana only: deliver to the user's own wallet on this chain, when the app offers it. */
  destinationChain?: SwapDestinationChain;
  onSuccess?: (result: { hash: string }) => void;
}

/** Where the earn modal opens. */
export interface EarnModalOptions {
  /** The network, when the app offers Earn on both; the first one offered otherwise. */
  chain?: 'STELLAR' | 'SOLANA';
  provider?: EarnProviderId;
  opportunityId?: string;
  tab?: 'deposit' | 'withdraw';
  amount?: string;
  onSuccess?: (result: { hash: string }) => void;
}

/** Where the receive modal opens. */
export interface ReceiveModalOptions {
  chain?: WalletChain;
}

/** The options a feature panel opens on, by feature. */
export interface FeatureInitial {
  send?: SendModalOptions;
  receive?: ReceiveModalOptions;
  swap?: SwapModalOptions;
  earn?: EarnModalOptions;
}

const DECIMAL = /^\d+(\.\d+)?$/;
/** A seeded amount, or '' when it is not a plain decimal. */
const seededAmount = (amount: string | undefined) => (DECIMAL.test(amount?.trim() ?? '') ? amount!.trim() : '');
const sameCode = (code: string, wanted: string | undefined) =>
  wanted !== undefined && code.toUpperCase() === wanted.trim().toUpperCase();

/** Decimals of each chain's native coin: SOL, HBAR and the EVM chains'. */
const NATIVE_DECIMALS: Partial<Record<WalletChain, number>> = {
  SOLANA: 9,
  HEDERA: 8,
  POLYGON: 18,
  ARBITRUM: 18,
  BASE: 18,
  ARC: 18,
};

type MemoType = 'text' | 'id' | 'hash';
const MEMO_TYPES: readonly MemoType[] = ['text', 'id', 'hash'];
const MAX_MEMO_ID = 18446744073709551615n;
/** UTF-8 length without TextEncoder, which older Hermes builds lack. */
const utf8Length = (value: string) => encodeURIComponent(value).replace(/%[0-9A-F]{2}/g, 'x').length;
/**
 * A Stellar memo as the build endpoint takes it, undefined when the field is
 * empty, or the error to show. Text is capped at 28 bytes on-chain; an ID is an
 * unsigned 64-bit integer; a hash is 32 bytes written as 64 hex characters.
 */
function parseMemo(
  type: MemoType,
  raw: string,
  copy: (typeof FEATURE_COPY)['en']['send'],
): { type: MemoType; value: string } | undefined | string {
  const value = type === 'text' ? raw : raw.trim();
  if (value.trim() === '') return undefined;
  if (type === 'text') return utf8Length(value) > 28 ? copy.memoTextTooLong : { type, value };
  if (type === 'hash') return /^[0-9a-fA-F]{64}$/.test(value) ? { type, value } : copy.memoHashInvalid;
  if (!/^\d+$/.test(value) || BigInt(value) > MAX_MEMO_ID) return copy.memoIdInvalid;
  return { type, value };
}

/**
 * Calls `onSuccess` once for each transaction this panel started that reaches
 * `success`, including one that was still pending when its call returned.
 * `arm()` marks the start of such a transaction.
 */
function useSuccessCallback(onSuccess: ((result: { hash: string }) => void) | undefined) {
  const p = usePollar();
  const armed = useRef(false);
  const reported = useRef(new Set<string>());
  const hash = p.tx.step === 'success' ? p.tx.hash : null;
  useEffect(() => {
    if (!armed.current || !hash || reported.current.has(hash)) return;
    reported.current.add(hash);
    armed.current = false;
    onSuccess?.({ hash });
  }, [hash, onSuccess]);
  return () => {
    armed.current = true;
  };
}

export function AuthPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  const [provider, setProvider] = useState('Pollar');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const pending = useRef('');
  const generation = useRef(0);
  const client = p.getClient();
  useEffect(() => {
    const off = client.onAuthStateChange((state) => {
      if (state.step === 'entering_email' && pending.current) {
        const address = pending.current;
        pending.current = '';
        client.sendEmailCode(address);
      }
    });
    return () => {
      generation.current++;
      pending.current = '';
      off();
      client.cancelLogin();
    };
  }, [client]);
  async function send() {
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error(copy.auth.invalidEmail);
    if (provider === 'Privy') {
      await p.privyAdapter!.sendEmailCode(email);
      setSent(true);
    } else {
      pending.current = email;
      client.beginEmailLogin();
      setSent(true);
    }
  }
  async function verify() {
    if (!code.trim()) throw new Error(copy.auth.missingCode);
    const current = generation.current;
    if (provider === 'Privy') {
      await p.privyAdapter!.verifyEmailCode(code);
      if (current === generation.current) p.login({ provider: p.privyAdapter!.type });
    } else client.verifyEmailCode(code);
  }
  async function social(name: 'google' | 'github') {
    const current = generation.current;
    if (provider === 'Privy') {
      await p.privyAdapter!.loginWithOAuth(name);
      if (current === generation.current) p.login({ provider: p.privyAdapter!.type });
    } else p.login({ provider: name });
  }
  const authBusy = !['idle', 'error', 'entering_email', 'entering_code', 'authenticated'].includes(p.authState.step);
  return (
    <Card title={copy.auth.title}>
      {p.isAuthenticated ? (
        <>
          <Label>{p.verified ? copy.auth.verified : copy.auth.restoring}</Label>
          <ResultView value={p.wallet} />
          <ActionButton title={copy.auth.logOut} disabled={action.busy} onPress={() => void action.run(p.logout)} />
        </>
      ) : (
        <>
          {p.privyAdapter && (
            <Choice
              label={copy.provider}
              options={['Pollar', 'Privy']}
              value={provider}
              onChange={(value) => {
                generation.current++;
                client.cancelLogin();
                setProvider(value);
                setSent(false);
                setCode('');
              }}
            />
          )}
          <Field label={copy.auth.email} keyboardType="email-address" value={email} onChangeText={setEmail} />
          <ActionButton
            title={sent ? copy.auth.resendCode : copy.auth.sendCode}
            disabled={action.busy || authBusy}
            onPress={() => void action.run(send)}
          />
          {sent && (
            <>
              <Field label={copy.auth.code} keyboardType="number-pad" value={code} onChangeText={setCode} />
              <ActionButton
                title={copy.auth.verifyCode}
                disabled={action.busy || authBusy}
                onPress={() => void action.run(verify)}
              />
            </>
          )}
          {(['google', 'github'] as const)
            .filter((name) => provider === 'Privy' || p.styles.providers?.[name])
            .map((name) => (
              <ActionButton
                key={name}
                title={copy.auth.continueWith(name)}
                disabled={action.busy || authBusy}
                onPress={() => void action.run(() => social(name))}
              />
            ))}
          <ActionButton
            title={copy.auth.cancel}
            onPress={() => {
              generation.current++;
              pending.current = '';
              client.cancelLogin();
              setSent(false);
            }}
          />
          <Label>{p.authState.step}</Label>
          {p.authState.step === 'error' && <ResultView value={p.authState} />}
        </>
      )}
      <ActionState action={action} />
    </Card>
  );
}

export function WalletPanel() {
  const p = usePollar();
  const { theme = 'light', accentColor = '#005DB4' } = p.styles;
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  useEffect(() => {
    if (p.verified) void action.run(p.refreshWalletBalance);
  }, [p.verified]);
  return (
    <Card title={copy.wallet.title}>
      {p.wallets.map((wallet) => (
        <View key={(wallet.chain ?? 'STELLAR') + wallet.address} style={{ gap: 8 }}>
          <Label>
            {wallet.chain ?? 'STELLAR'} · {wallet.custody}
          </Label>
          <ResultView value={wallet.address} />
          <ActionButton
            title={copy.copyChainAddress(wallet.chain ?? 'STELLAR')}
            onPress={() =>
              void action.run(async () => {
                await p.copyText(wallet.address);
                return copy.copied;
              })
            }
          />
        </View>
      ))}
      <ActionButton
        title={copy.wallet.refresh}
        disabled={action.busy}
        onPress={() => void action.run(p.refreshWalletBalance)}
      />
      {p.walletBalance.step === 'loaded' ? (
        p.walletBalance.data.balances.map((b) => (
          <View key={assetKey(b)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <InlineAssetLogo
              asset={b.code}
              party={{ chain: b.chain ?? 'STELLAR', ...assetIdOf(b) }}
              theme={theme}
              accentColor={accentColor}
            />
            <Label>
              {b.chain ?? 'STELLAR'} · {b.code}: {b.balance ?? copy.wallet.unavailable}
            </Label>
          </View>
        ))
      ) : (
        <ResultView value={p.walletBalance} />
      )}
      <ActionState action={action} />
    </Card>
  );
}
/** Stellar when the user has a wallet there, else the chain of the first wallet: one chain shows no picker to change it. */
function firstChain(wallets: ReadonlyArray<{ chain?: WalletChain | undefined }>): WalletChain {
  if (wallets.some((w) => (w.chain ?? 'STELLAR') === 'STELLAR')) return 'STELLAR';
  return wallets[0]?.chain ?? 'STELLAR';
}
export function ReceivePanel({ initial }: { initial?: ReceiveModalOptions | undefined }) {
  const p = usePollar();
  const language = useModalLanguage();
  const copy = FEATURE_COPY[language];
  const action = useAction();
  const seededChain = p.wallets.some((w) => (w.chain ?? 'STELLAR') === initial?.chain) ? initial?.chain : undefined;
  const [chain, setChain] = useState<WalletChain>(seededChain ?? firstChain(p.wallets));
  const notReady = stellarNotReadyReason(p.wallets, chain, language);
  const walletChains = useWalletChains();
  const address = p.wallets.find((w) => (w.chain ?? 'STELLAR') === chain)?.address;
  const evmAddress = chain === 'HEDERA' && address ? hederaEvmAddress(address) : null;
  const [evmHintOpen, setEvmHintOpen] = useState(false);
  const c = useNativeColors();
  return (
    <Card title={copy.receive.title} aside={<NetworkChoice options={walletChains} value={chain} onChange={setChain} />}>
      {p.recoveryLocked ? (
        // A locked wallet signs nothing, so funds sent to it now could not leave.
        <>
          <Label>{copy.receive.locked}</Label>
          <ActionButton title={copy.receive.setUpRecovery} onPress={p.openRecoveryModal} />
        </>
      ) : p.passkeyOnlySignIn ? (
        <>
          <Label>{copy.receive.signInLocked}</Label>
          <ActionButton title={copy.receive.addSignIn} onPress={p.openSignInMethodsModal} />
        </>
      ) : address ? (
        <>
          {notReady && <Label>{notReady}</Label>}
          <View style={{ padding: 16, backgroundColor: '#fff', alignSelf: 'center', borderRadius: 16 }}>
            <QRCode value={address} size={200} />
          </View>
          <ResultView value={address} />
          <ActionButton
            title={copy.copyAddress}
            onPress={() =>
              void action.run(async () => {
                await p.copyText(address);
                return copy.copied;
              })
            }
          />
          {evmAddress && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Label>{copy.receive.evmLabel}</Label>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={copy.receive.evmHintLabel}
                  accessibilityState={{ expanded: evmHintOpen }}
                  hitSlop={8}
                  onPress={() => setEvmHintOpen((o) => !o)}
                >
                  <Text style={{ color: c.muted, fontWeight: '700' }}>(?)</Text>
                </Pressable>
              </View>
              {evmHintOpen && <Text style={{ color: c.muted, fontSize: 12, lineHeight: 18 }}>{copy.receive.evmHint}</Text>}
              <ResultView value={evmAddress} />
              <ActionButton
                title={copy.receive.copyEvmAddress}
                onPress={() =>
                  void action.run(async () => {
                    await p.copyText(evmAddress);
                    return copy.copied;
                  })
                }
              />
            </>
          )}
        </>
      ) : (
        <Label>{copy.receive.noWallet}</Label>
      )}
      <ActionState action={action} />
    </Card>
  );
}
export function SendPanel({ initial }: { initial?: SendModalOptions | undefined }) {
  const p = usePollar();
  const language = useModalLanguage();
  const copy = FEATURE_COPY[language];
  const action = useAction();
  const track = useTrackOwnCall();
  const seededChain = p.wallets.some((w) => (w.chain ?? 'STELLAR') === initial?.chain) ? initial?.chain : undefined;
  const [chain, setChain] = useState<WalletChain>(seededChain ?? firstChain(p.wallets));
  // A payment from an account that is not on the ledger fails on chain: it is not offered.
  const notReady = stellarNotReadyReason(p.wallets, chain, language);
  const walletChains = useWalletChains();
  const [destination, setDestination] = useState(initial?.destination?.trim() ?? '');
  const [amount, setAmount] = useState(seededAmount(initial?.amount));
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [memoType, setMemoType] = useState<MemoType>(
    MEMO_TYPES.includes(initial?.memoType as MemoType) ? (initial!.memoType as MemoType) : 'text',
  );
  const [selected, setSelected] = useState('');
  const [review, setReview] = useState(false);
  const arm = useSuccessCallback(initial?.onSuccess);
  // Picked once the enabled assets load; the user changing chain or token first drops it.
  const assetSeed = useRef(initial?.asset);
  const assets =
    p.enabledAssets.step === 'loaded' ? p.enabledAssets.data.assets.filter((a) => (a.chain ?? 'STELLAR') === chain) : [];
  useEffect(() => {
    if (p.verified) void action.run(p.refreshAssets);
  }, [p.verified]);
  // The app funds the wallet from its own server and nothing tells this client when: opening the form asks again.
  useEffect(() => {
    if (notReady) void p.getClient().refreshWalletState();
  }, []);
  useEffect(() => {
    if (assetSeed.current === undefined || p.enabledAssets.step !== 'loaded') return;
    const match = assets.find((a) => a.issuer && a.issuer !== '0' && sameCode(a.code, assetSeed.current));
    assetSeed.current = undefined;
    if (match) setSelected(assetKey(match));
  }, [p.enabledAssets]);
  const asset = assets.find((a) => assetKey(a) === selected);
  const tokenKeys = assets.filter((a) => a.issuer && a.issuer !== '0').map(assetKey);
  const nativeLogo = tokenLogoOf(chain, 'native');
  // Off Stellar the API takes integer base units. The field is in decimals when the token's are known:
  // the native coin's, or the ones the enabled asset carries. Without them it asks for base units and says so.
  const decimals = chain === 'STELLAR' ? undefined : asset ? asset.decimals : NATIVE_DECIMALS[chain];
  const inBaseUnits = chain !== 'STELLAR' && decimals === undefined;
  async function send() {
    if (!destination.trim() || !/^(?:\d+)(?:\.\d+)?$/.test(amount) || Number(amount) <= 0) throw new Error(copy.send.invalid);
    if (chain === 'STELLAR') {
      const parsedMemo = parseMemo(memoType, memo, copy.send);
      if (typeof parsedMemo === 'string') throw new Error(parsedMemo);
      const options = parsedMemo ? { options: { memo: parsedMemo } } : {};
      if (asset?.issuer && asset.issuer !== '0')
        return p.sendPayment({
          destination: destination.trim(),
          amount,
          asset: {
            type: asset.code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12',
            code: asset.code,
            issuer: asset.issuer,
          },
          ...options,
        });
      return p.sendPayment({ destination: destination.trim(), amount, asset: { type: 'native' }, ...options });
    }
    if (p.wallet?.provider === 'privy') throw new Error(copy.privyStellarOnly);
    if (inBaseUnits && !/^\d+$/.test(amount)) throw new Error(copy.send.baseUnits);
    // More decimals than the token has cannot be sent as typed.
    const units = decimals === undefined ? amount : toBaseUnits(amount, decimals);
    if (!units) throw new Error(copy.send.invalid);
    return p.sendPayment({
      chain,
      destination: destination.trim(),
      amount: units,
      ...(asset?.issuer ? { mint: asset.issuer } : {}),
    });
  }
  return (
    <Card
      title={copy.send.title}
      aside={
        <NetworkChoice
          options={walletChains}
          value={chain}
          locked={review || runningTx(p.tx.step)}
          onChange={(v) => {
            assetSeed.current = undefined;
            setChain(v);
            setSelected('');
            setReview(false);
          }}
        />
      }
    >
      <Choice
        label={copy.send.token}
        labels={{ Native: copy.send.native }}
        options={['Native', ...tokenKeys]}
        icons={{ ...logosOfKeys(tokenKeys), ...(nativeLogo && { Native: nativeLogo }) }}
        value={selected || 'Native'}
        onChange={(v) => {
          assetSeed.current = undefined;
          setSelected(v);
          setReview(false);
        }}
      />
      <Field
        label={copy.send.destination}
        value={destination}
        onChangeText={(v) => {
          setDestination(v);
          setReview(false);
        }}
      />
      <Field
        label={inBaseUnits ? copy.send.amountBaseUnits : copy.amount}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={(v) => {
          setAmount(v);
          setReview(false);
        }}
      />
      {chain === 'STELLAR' && (
        <>
          <Choice
            label={copy.send.memoType}
            labels={copy.send.memoTypes}
            options={MEMO_TYPES}
            value={memoType}
            onChange={(v) => {
              setMemoType(v);
              setReview(false);
            }}
          />
          <Field
            label={copy.send.memo}
            value={memo}
            onChangeText={(v) => {
              setMemo(v);
              setReview(false);
            }}
          />
        </>
      )}
      {review && <Label>{copy.send.review(p.network, amount, asset?.code ?? copy.send.nativeAsset, destination)}</Label>}
      {notReady && <Label>{notReady}</Label>}
      <ActionButton
        title={review ? copy.confirmPayment : copy.reviewPayment}
        disabled={action.busy || !p.verified || !!notReady}
        onPress={() =>
          review
            ? void action.run(async () => {
                arm();
                const result = await track(send());
                setReview(false);
                return result;
              })
            : setReview(true)
        }
      />
      <TransactionStatus />
      <ActionState action={action} />
    </Card>
  );
}
/**
 * Where the panel's transaction stands, as every transaction modal shows it: the
 * review, Confirm when the signature asks for a yes, then a strip with the
 * outcome. The hash is in the review's details.
 */
export function TransactionStatus({
  review: reviewProp,
  successMessage,
  explorerUrl: explorerProp,
}: {
  /** The panel's own review, or how it reads one for the confirmation that is waiting (null when none is). */
  review?: TxReviewData | ((confirmation: PendingConfirmation | null) => TxReviewData | undefined) | undefined;
  successMessage?: string | undefined;
  explorerUrl?: string | undefined;
} = {}) {
  const p = usePollar();
  const language = useModalLanguage();
  // The signature's yes is asked here, under the review, not in a prompt over the panel.
  const confirmation = useInlineConfirmation(true);
  const { theme = 'light', accentColor = '#005DB4' } = p.styles;
  if (p.tx.step === 'idle' && !confirmation) return null;
  const review = typeof reviewProp === 'function' ? reviewProp(confirmation) : reviewProp;
  const hash = p.tx.step === 'success' ? p.tx.hash : null;
  const buildChain = 'buildData' in p.tx ? (p.tx.buildData as { chain?: WalletChain } | undefined)?.chain : undefined;
  const explorerUrl = explorerProp ?? (hash ? explorerTxUrl(buildChain ?? review?.from?.chain, hash, p.network) : null);
  return (
    <TxStatusBody
      transaction={p.tx}
      theme={theme}
      accentColor={accentColor}
      explorerUrl={explorerUrl}
      walletType={p.walletType}
      confirmation={confirmation}
      review={review}
      successMessage={successMessage}
      showTitle
      network={p.network}
      copyText={p.copyText}
      language={language}
    />
  );
}
export function TransactionPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  const [xdr, setXdr] = useState('');
  const [signed, setSigned] = useState('');
  const [submissionToken, setSubmissionToken] = useState<string>();
  const [operation, setOperation] = useState<
    'payment' | 'create_account' | 'change_trust' | 'invoke_contract' | 'path_payment_strict_send'
  >('payment');
  const [parameters, setParameters] = useState('{"destination":"","amount":"1","asset":{"type":"native"}}');
  const builtXdr = 'buildData' in p.tx ? p.tx.buildData?.unsignedXdr : undefined;
  useEffect(() => {
    if (builtXdr) {
      setXdr(builtXdr);
      setSigned('');
      setSubmissionToken(undefined);
    }
  }, [builtXdr]);
  return (
    <Card title={copy.playground.title}>
      <Label>{copy.playground.intro}</Label>
      <Choice
        label={copy.playground.operation}
        value={operation}
        options={['payment', 'create_account', 'change_trust', 'invoke_contract', 'path_payment_strict_send']}
        onChange={setOperation}
      />
      <Field
        label={copy.playground.parameters}
        multiline
        value={parameters}
        onChangeText={setParameters}
        editable={!action.busy}
      />
      <ActionButton
        title={copy.playground.build}
        disabled={action.busy || !p.verified}
        onPress={() =>
          void action.run(async () => {
            const params: unknown = JSON.parse(parameters);
            if (!params || typeof params !== 'object' || Array.isArray(params)) throw new Error(copy.playground.notObject);
            return p.getClient().buildTx(operation, params as Parameters<typeof p.buildTx>[1]);
          })
        }
      />
      <TransactionStatus />
      <Field
        label={copy.playground.xdr}
        multiline
        value={xdr}
        onChangeText={(v) => {
          setXdr(v);
          setSigned('');
          setSubmissionToken(undefined);
        }}
      />
      <ActionButton
        title={copy.playground.sign}
        disabled={action.busy || !xdr || !p.verified}
        onPress={() =>
          void action.run(async () => {
            const result = await p.signTx(xdr);
            if (result.status === 'signed') {
              setSigned(result.signedXdr);
              setSubmissionToken(result.submissionToken);
            }
            return result;
          })
        }
      />
      <ActionButton
        title={copy.playground.submit}
        disabled={action.busy || !signed || !p.verified}
        onPress={() => void action.run(() => p.submitTx(signed, submissionToken ? { submissionToken } : undefined))}
      />
      <ActionButton title={copy.playground.openPayment} onPress={p.openSendModal} />
      <ActionState action={action} />
    </Card>
  );
}
export function AssetsPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  useEffect(() => {
    void action.run(p.refreshAssets);
  }, []);
  return (
    <Card title={copy.assets.title}>
      <ActionButton title={copy.assets.refresh} disabled={action.busy} onPress={() => void action.run(p.refreshAssets)} />
      {p.enabledAssets.step === 'loaded' ? (
        p.enabledAssets.data.assets.map((a) => (
          <View key={assetKey(a)} style={{ gap: 8 }}>
            <Label>
              {a.chain ?? 'STELLAR'} · {a.code} · {a.trustlineEstablished ? copy.assets.enabled : copy.assets.available}
            </Label>
            {(a.chain ?? 'STELLAR') === 'STELLAR' && a.issuer && a.issuer !== '0' && !a.trustlineEstablished && (
              <ActionButton
                title={copy.assets.enable(a.code)}
                disabled={action.busy}
                onPress={() => void action.run(() => p.setTrustline({ code: a.code, issuer: a.issuer! }))}
              />
            )}
          </View>
        ))
      ) : (
        <ResultView value={p.enabledAssets} />
      )}
      <ActionState action={action} />
    </Card>
  );
}
export function HistoryPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  const [chain, setChain] = useState<WalletChain>(p.wallets[0]?.chain ?? 'STELLAR');
  const walletChains = useWalletChains();
  useEffect(() => {
    void action.run(() => p.fetchTxHistory({ chain }));
  }, [chain]);
  return (
    <Card title={copy.history.title} aside={<NetworkChoice options={walletChains} value={chain} onChange={setChain} />}>
      <ActionButton
        title={copy.history.refresh}
        disabled={action.busy}
        onPress={() => void action.run(() => p.fetchTxHistory({ chain }))}
      />
      <ResultView value={p.txHistory} />
      <ActionState action={action} />
    </Card>
  );
}
export function SessionsPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  useEffect(() => {
    void action.run(p.fetchSessions);
  }, []);
  return (
    <Card title={copy.sessions.title}>
      <ActionButton title={copy.sessions.refresh} disabled={action.busy} onPress={() => void action.run(p.fetchSessions)} />
      {p.sessions.step === 'loaded' ? (
        p.sessions.sessions.map((s) => (
          <View key={s.familyId} style={{ gap: 8 }}>
            <Label>
              {s.deviceLabel ?? s.userAgent ?? copy.sessions.device}
              {s.current ? copy.sessions.thisDevice : ''}
            </Label>
            <Label>
              {copy.sessions.lastUsed} {s.lastUsedAt ?? s.createdAt}
            </Label>
            <ActionButton
              title={s.current ? copy.sessions.logOutDevice : copy.sessions.revoke}
              disabled={action.busy}
              onPress={() => void action.run(() => (s.current ? p.logout() : p.revokeSession(s.familyId)))}
            />
          </View>
        ))
      ) : (
        <ResultView value={p.sessions} />
      )}
      <ActionState action={action} />
    </Card>
  );
}
function KycPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  return (
    <Card title={copy.kyc.title}>
      <Label>{copy.kyc.intro}</Label>
      <ActionButton title={copy.kyc.start} onPress={() => p.openKycModal()} />
    </Card>
  );
}
type SwapChain = 'STELLAR' | 'SOLANA';
/** Solana's native SOL is swapped as wrapped SOL, 9 decimals. */
const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';
const SOL_DECIMALS = 9;
/** A Solana swap side: the mint and its decimals. */
type SolanaSwapOption = { code: string; mint: string; decimals: number; available?: string | undefined };
/** `1.5` with 6 decimals is `1500000`; null for anything that is not a positive decimal within those decimals. */
function toBaseUnits(amount: string, decimals: number): string | null {
  const trimmed = amount.trim();
  if (!DECIMAL.test(trimmed)) return null;
  const [whole = '0', fraction = ''] = trimmed.split('.');
  if (fraction.length > decimals) return null;
  const units = BigInt(`${whole}${fraction.padEnd(decimals, '0')}`);
  return units > 0n ? units.toString() : null;
}
/** The venue labels the swap shows; a venue this version does not know shows as it came. */
const VENUE_LABELS: Record<string, string> = {
  aquarius: 'Aquarius',
  soroswap: 'Soroswap',
  sdex: 'Stellar DEX',
  jupiter: 'Jupiter',
  titan: 'Titan',
};
type StellarSwapRef = { type: 'native' } | { type: 'credit_alphanum4' | 'credit_alphanum12'; code: string; issuer: string };
/** A Stellar swap side: its key in the pickers, the asset ref a quote takes and what the wallet can spend. */
type StellarSwapOption = { key: string; code: string; issuer?: string; ref: StellarSwapRef; available?: string };
function stellarRef(code: string, issuer: string | undefined): StellarSwapRef {
  if (!issuer || issuer === '0') return { type: 'native' };
  return { type: code.length <= 4 ? 'credit_alphanum4' : 'credit_alphanum12', code, issuer };
}
function stellarOption(code: string, issuer: string | undefined, available?: string | null): StellarSwapOption {
  const native = !issuer || issuer === '0';
  return {
    key: assetKey({ chain: 'STELLAR', code, ...(native ? {} : { issuer: issuer! }) }),
    code,
    ...(native ? {} : { issuer: issuer! }),
    ref: stellarRef(code, issuer),
    ...(available != null ? { available } : {}),
  };
}
/** A fresh key per swap, the one its delivery is read by. */
function newKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
/** Where a cross-chain delivery stands, as the panel words it. */
function settlementKind(settlement: SwapSettlement | null): 'pending' | 'completed' | 'held' | 'refunded' | 'failed' {
  switch (settlement?.status) {
    case 'COMPLETED':
      return 'completed';
    case 'HELD':
      return 'held';
    case 'REFUNDED':
      return 'refunded';
    case 'FAILED':
    case 'EXPIRED':
      return 'failed';
    default:
      return 'pending';
  }
}
export function SwapPanel({ initial }: { initial?: SwapModalOptions | undefined }) {
  const p = usePollar();
  const language = useModalLanguage();
  const copy = FEATURE_COPY[language];
  const action = useAction();
  const track = useTrackOwnCall();
  // The Solana swap sent, with its tokens: its transaction carries no build to review it from.
  const [sentSolana, setSentSolana] = useState<{
    quote: SolanaSwapQuote;
    sell: SolanaSwapOption | undefined;
    buy: SolanaSwapOption | undefined;
  } | null>(null);
  // The Stellar quote sent: what the user accepted, whichever venue priced it.
  const [sentStellar, setSentStellar] = useState<SwapQuote | null>(null);
  const [chains, setChains] = useState<SwapChain[] | null>(null);
  const [venues, setVenues] = useState<Record<SwapChain, string[]>>({ STELLAR: [], SOLANA: [] });
  const [venue, setVenue] = useState('auto');
  const [chain, setChain] = useState<SwapChain>(initial?.chain === 'SOLANA' ? 'SOLANA' : 'STELLAR');
  const [tokens, setTokens] = useState<SwapToken[]>([]);
  const [customTokens, setCustomTokens] = useState<StellarSwapOption[]>([]);
  const [customCode, setCustomCode] = useState('');
  const [customIssuer, setCustomIssuer] = useState('');
  const [customError, setCustomError] = useState('');
  const [sell, setSell] = useState('');
  const [buy, setBuy] = useState('');
  const [amount, setAmount] = useState(seededAmount(initial?.amount));
  const [quotes, setQuotes] = useState<SwapQuote[]>([]);
  const [solanaQuotes, setSolanaQuotes] = useState<SolanaSwapQuote[]>([]);
  const [destinationChains, setDestinationChains] = useState<SwapDestinationChain[]>([]);
  const [destination, setDestination] = useState<SwapDestinationChain>('SOLANA');
  const destinationSeed = useRef(initial?.destinationChain);
  // The key of the last cross-chain swap sent, and where its delivery stands.
  const [delivery, setDelivery] = useState<{ key: string; settlement: SwapSettlement | null } | null>(null);
  const arm = useSuccessCallback(initial?.onSuccess);
  // The asset options wait for a list that has them (tokens, balances and enabled assets load apart) until the user picks.
  const sellSeed = useRef(initial?.sell);
  const buySeed = useRef(initial?.buy);
  const chainSeed = useRef(initial?.chain);

  const balances = p.walletBalance.step === 'loaded' ? p.walletBalance.data.balances : [];
  const records = p.enabledAssets.step === 'loaded' ? p.enabledAssets.data.assets : [];
  const availableFor = (code: string, issuer: string | undefined) =>
    balances.find((b) => b.code === code && (b.issuer ?? '') === (issuer ?? ''))?.available;
  const solanaSell: SolanaSwapOption[] = balances
    .filter((b) => b.chain === 'SOLANA' && (b.type === 'native' || (b.type === 'token' && !!b.issuer)))
    .flatMap((b) =>
      b.type === 'native'
        ? [{ code: 'SOL', mint: WRAPPED_SOL_MINT, decimals: SOL_DECIMALS, available: b.available ?? undefined }]
        : b.decimals !== undefined
          ? [{ code: b.code, mint: b.issuer!, decimals: b.decimals, available: b.available ?? undefined }]
          : [],
    );
  const crossChain = chain === 'SOLANA' && destination !== 'SOLANA';
  // Toward another chain the buy side is the app's tokens there, by contract address.
  const solanaBuy: SolanaSwapOption[] = crossChain
    ? records
        .filter((a) => a.chain === destination && a.type === 'token' && !!a.issuer && a.decimals !== undefined)
        .map((a) => ({ code: a.code, mint: a.issuer!, decimals: a.decimals! }))
    : [
        { code: 'SOL', mint: WRAPPED_SOL_MINT, decimals: SOL_DECIMALS },
        ...records
          .filter((a) => a.chain === 'SOLANA' && a.type === 'token' && !!a.issuer && a.decimals !== undefined)
          .map((a) => ({ code: a.code, mint: a.issuer!, decimals: a.decimals! })),
      ];
  // Stellar sells what the wallet holds; it buys the app's assets, then the catalog, then the tokens the user adds.
  const stellarSell: StellarSwapOption[] = balances
    .filter(
      (b) =>
        (b.chain === undefined || b.chain === 'STELLAR') &&
        (b.type === 'native' || ((b.type === 'credit_alphanum4' || b.type === 'credit_alphanum12') && !b.trustlineRemoved)),
    )
    .map((b) => stellarOption(b.code, b.type === 'native' ? undefined : b.issuer, b.available));
  const enabledBuy = records
    .filter(
      (a) =>
        (a.chain === undefined || a.chain === 'STELLAR') &&
        (a.type === 'native' || a.type === 'credit_alphanum4' || a.type === 'credit_alphanum12'),
    )
    .map((a) => stellarOption(a.code, a.type === 'native' ? undefined : a.issuer, availableFor(a.code, a.issuer)));
  const stellarBuyAll: StellarSwapOption[] = [];
  for (const option of [
    ...enabledBuy,
    ...tokens.map((t) => stellarOption(t.code, t.issuer, availableFor(t.code, t.issuer))),
    ...customTokens,
  ])
    if (!stellarBuyAll.some((o) => o.key === option.key)) stellarBuyAll.push(option);
  const stellarBuy = stellarBuyAll.filter((o) => o.key !== sell || o.key === buy);
  const sellKeys = chain === 'SOLANA' ? solanaSell.map((o) => o.mint) : stellarSell.map((o) => o.key);
  const buyKeys = chain === 'SOLANA' ? solanaBuy.map((o) => o.mint) : stellarBuy.map((o) => o.key);
  const codeOf = (key: string) =>
    chain === 'SOLANA'
      ? ([...solanaSell, ...solanaBuy].find((o) => o.mint === key)?.code ?? key)
      : ([...stellarSell, ...stellarBuyAll].find((o) => o.key === key)?.code ?? key);
  const keyFor = (keys: string[], code: string | undefined) => keys.find((k) => sameCode(codeOf(k), code));
  const sellAvailable =
    chain === 'SOLANA'
      ? solanaSell.find((o) => o.mint === sell)?.available
      : stellarSell.find((o) => o.key === sell)?.available;
  const buyOption = chain === 'STELLAR' ? stellarBuyAll.find((o) => o.key === buy) : undefined;
  // A credit asset the wallet does not trust yet: the swap creates the trustline first.
  const buyNeedsTrustline =
    !!buyOption &&
    buyOption.ref.type !== 'native' &&
    !records.find((a) => a.code === buyOption.code && a.issuer === buyOption.issuer)?.trustlineEstablished;
  // Only the venue that crosses chains routes toward another one.
  const chainVenues = venues[chain].filter((v) => !crossChain || v === 'multichain');
  const usdcAcross =
    crossChain &&
    solanaSell.find((o) => o.mint === sell)?.code === 'USDC' &&
    solanaBuy.find((o) => o.mint === buy)?.code === 'USDC';

  useEffect(() => {
    const seeded = keyFor(sellKeys, sellSeed.current);
    if (seeded) {
      sellSeed.current = undefined;
      setSell(seeded);
    }
    const seededBuy = keyFor(buyKeys, buySeed.current);
    if (seededBuy) {
      buySeed.current = undefined;
      setBuy(seededBuy);
    }
  }, [sellKeys.join('|'), buyKeys.join('|')]);

  async function refreshSwap() {
    setQuotes([]);
    setSolanaQuotes([]);
    const [stellarVenues, solanaOptions] = await Promise.all([
      p.getSwapConfig().catch(() => []),
      p.getSolanaSwapOptions().catch((): SolanaSwapOptions => ({ venues: [], destinationChains: [] })),
    ]);
    const solanaVenues = solanaOptions.venues;
    setVenues({ STELLAR: stellarVenues, SOLANA: solanaVenues });
    setDestinationChains(solanaOptions.destinationChains);
    const wantedDestination = destinationSeed.current;
    destinationSeed.current = undefined;
    setDestination((current) => {
      const next = wantedDestination ?? current;
      return next === 'SOLANA' || solanaOptions.destinationChains.includes(next) ? next : 'SOLANA';
    });
    const offered: SwapChain[] = [
      ...(stellarVenues.length > 0 ? (['STELLAR'] as const) : []),
      ...(solanaVenues.length > 0 ? (['SOLANA'] as const) : []),
    ];
    setChains(offered);
    // A network the app does not offer falls back to the first one it does.
    const wanted = chainSeed.current;
    chainSeed.current = undefined;
    setChain((current) => {
      const next = wanted && offered.includes(wanted) ? wanted : current;
      return offered.length === 0 || offered.includes(next) ? next : offered[0]!;
    });
    const t = await p.getSwapTokens();
    setTokens(t);
    await Promise.all([p.refreshWalletBalance(), p.refreshAssets()]);
    return stellarVenues;
  }
  useEffect(() => {
    void action.run(refreshSwap);
  }, []);
  function clearQuotes() {
    setQuotes([]);
    setSolanaQuotes([]);
  }
  function clearPicks() {
    sellSeed.current = undefined;
    buySeed.current = undefined;
    setSell('');
    setBuy('');
    setVenue('auto');
    clearQuotes();
  }
  function addCustomToken() {
    const code = customCode.trim().toUpperCase();
    const issuer = customIssuer.trim();
    if (code.length < 1 || code.length > 12) return setCustomError(copy.swap.codeLength);
    if (issuer.length !== 56 || !issuer.startsWith('G')) return setCustomError(copy.swap.issuerFormat);
    const option = stellarOption(code, issuer, availableFor(code, issuer));
    setCustomTokens((current) => (current.some((o) => o.key === option.key) ? current : [...current, option]));
    buySeed.current = undefined;
    setBuy(option.key);
    setCustomCode('');
    setCustomIssuer('');
    setCustomError('');
    clearQuotes();
  }
  async function getQuotes() {
    if (chain === 'SOLANA') {
      const from = solanaSell.find((o) => o.mint === sell);
      const to = solanaBuy.find((o) => o.mint === buy);
      const units = from ? toBaseUnits(amount, from.decimals) : null;
      if (!from || !to || !units) throw new Error(copy.send.invalid);
      if (usdcAcross) throw new Error(copy.swap.useTransferForUsdc);
      const q = await p.getSolanaSwapQuote({
        inputMint: from.mint,
        outputMint: to.mint,
        amount: units,
        ...(venue !== 'auto' ? { provider: venue as SolanaSwapQuote['provider'] } : {}),
        slippageBps: 50,
        ...(crossChain && { destinationChain: destination }),
      });
      setSolanaQuotes(q);
      return q;
    }
    const from = stellarSell.find((o) => o.key === sell);
    if (!from || !buyOption) throw new Error(copy.send.invalid);
    const q = await p.getSwapQuote({
      sellAsset: from.ref,
      buyAsset: buyOption.ref,
      amount,
      ...(venue !== 'auto' ? { provider: venue as SwapQuote['provider'] } : {}),
      slippageBps: 50,
    });
    setQuotes(q);
    return q;
  }
  const labels = Object.fromEntries([...sellKeys, ...buyKeys].map((k) => [k, codeOf(k)]));
  const venueLabels = Object.fromEntries(
    ['auto', ...chainVenues].map((v) => [
      v,
      v === 'auto' ? copy.swap.bestPrice : v === 'multichain' ? copy.swap.multichainVenue : (VENUE_LABELS[v] ?? v),
    ]),
  );
  return (
    <Card
      title={copy.swap.title}
      aside={
        chains && (
          <NetworkChoice
            options={chains}
            value={chain}
            locked={runningTx(p.tx.step)}
            onChange={(v) => {
              setChain(v);
              clearPicks();
            }}
          />
        )
      }
    >
      <ActionButton title={copy.swap.refresh} disabled={action.busy} onPress={() => void action.run(refreshSwap)} />
      {chain === 'SOLANA' && destinationChains.length > 0 && (
        <Choice
          label={copy.swap.receiveOn}
          options={['SOLANA', ...destinationChains] as SwapDestinationChain[]}
          value={destination}
          onChange={(v) => {
            setDestination(v);
            buySeed.current = undefined;
            setBuy('');
            setVenue('auto');
            clearQuotes();
          }}
        />
      )}
      {usdcAcross && <Label>{copy.swap.useTransferForUsdc}</Label>}
      <Choice
        label={copy.swap.sell}
        labels={labels}
        options={sellKeys}
        icons={chain === 'SOLANA' ? logosOfMints(chain, sellKeys) : logosOfKeys(sellKeys)}
        value={sell}
        onChange={(v) => {
          sellSeed.current = undefined;
          setSell(v);
          clearQuotes();
        }}
      />
      <Choice
        label={copy.swap.buy}
        labels={labels}
        options={buyKeys}
        icons={chain === 'SOLANA' ? logosOfMints(destination, buyKeys) : logosOfKeys(buyKeys)}
        value={buy}
        onChange={(v) => {
          buySeed.current = undefined;
          setBuy(v);
          clearQuotes();
        }}
      />
      {chain === 'STELLAR' && (
        <>
          <Field label={copy.swap.customCode} value={customCode} onChangeText={setCustomCode} />
          <Field label={copy.swap.customIssuer} value={customIssuer} onChangeText={setCustomIssuer} />
          <ActionButton
            title={copy.swap.addToken}
            disabled={!customCode.trim() || !customIssuer.trim()}
            onPress={addCustomToken}
          />
          {customError ? <Label>{customError}</Label> : null}
        </>
      )}
      {buyNeedsTrustline && buyOption && <Label>{copy.swap.trustlineNotice(buyOption.code)}</Label>}
      {chainVenues.length > 0 && (
        <Choice
          label={copy.swap.route}
          labels={venueLabels}
          options={['auto', ...chainVenues]}
          value={venue}
          onChange={(v) => {
            setVenue(v);
            clearQuotes();
          }}
        />
      )}
      <Field
        label={copy.amount}
        value={amount}
        keyboardType="decimal-pad"
        onChangeText={(v) => {
          setAmount(v);
          clearQuotes();
        }}
      />
      {sellAvailable != null && (
        <ActionButton
          title={copy.swap.max}
          onPress={() => {
            setAmount(sellAvailable);
            clearQuotes();
          }}
        />
      )}
      <ActionButton
        title={copy.swap.getQuotes}
        disabled={action.busy || !sell || !buy || Number(amount) <= 0}
        onPress={() => void action.run(getQuotes)}
      />
      {quotes.map((q, i) => (
        <View key={i} style={{ gap: 8 }}>
          <ResultView value={q} />
          <ActionButton
            title={copy.swap.confirmVia(q.provider)}
            disabled={action.busy || !p.verified}
            onPress={() =>
              void action.run(async () => {
                setQuotes([]);
                setSentSolana(null);
                setSentStellar(q);
                arm();
                return track(p.swap(q, { autoTrustline: true }));
              })
            }
          />
        </View>
      ))}
      {solanaQuotes.map((q, i) => {
        const expired = !!q.expiresAt && Date.parse(q.expiresAt) <= Date.now();
        return (
          <View key={`sol-${i}`} style={{ gap: 8 }}>
            <ResultView value={q} />
            {expired && <Label>{copy.swap.quoteExpired}</Label>}
            <ActionButton
              title={copy.swap.confirmVia(q.provider === 'multichain' ? copy.swap.multichainVenue : q.provider)}
              disabled={action.busy || !p.verified || expired}
              onPress={() =>
                void action.run(async () => {
                  setSolanaQuotes([]);
                  setSentStellar(null);
                  setSentSolana({
                    quote: q,
                    sell: solanaSell.find((o) => o.mint === q.inputMint),
                    buy: solanaBuy.find((o) => o.mint === q.outputMint),
                  });
                  arm();
                  const toward = q.destinationChain && q.destinationChain !== 'SOLANA';
                  const key = newKey();
                  setDelivery(toward ? { key, settlement: null } : null);
                  return track(p.swapSolana(q, { slippageBps: 50, idempotencyKey: key }));
                })
              }
            />
          </View>
        );
      })}
      {delivery && (
        <>
          <Label>{copy.swap.settlement[settlementKind(delivery.settlement)]}</Label>
          {delivery.settlement?.destinationTxHash ? <Label>{delivery.settlement.destinationTxHash}</Label> : null}
          <ActionButton
            title={copy.swap.checkDelivery}
            disabled={action.busy}
            onPress={() =>
              void action.run(async () => {
                const status = await p.getSwapStatus(delivery.key);
                setDelivery({ key: delivery.key, settlement: status.settlement });
                return status;
              })
            }
          />
        </>
      )}
      {chain === 'STELLAR' && stellarBuyAll.length === 0 && <Label>{copy.swap.noTokens}</Label>}
      <TransactionStatus
        review={(confirmation) =>
          sentStellar
            ? asksForSwap(confirmation)
              ? stellarSwapReview(sentStellar, p.network, language, p.wallet?.address)
              : undefined
            : sentSolana && !('buildData' in p.tx && p.tx.buildData)
              ? solanaSwapReview(sentSolana, p.network, language)
              : undefined
        }
      />
      <ActionState action={action} />
    </Card>
  );
}
/**
 * Whether the confirmation waiting is the swap's own. The trustline a swap adds first asks on its own
 * (`change_trust`, or a bare signature from a connected wallet), and that confirmation reviews itself.
 */
function asksForSwap(confirmation: PendingConfirmation | null): boolean {
  return (
    !confirmation ||
    confirmation.kind === 'sign_and_send' ||
    (confirmation.kind === 'build_sign_submit' && confirmation.operation !== 'change_trust')
  );
}
/**
 * A Stellar swap's review from the quote sent. A venue answers a path payment, a contract call or a transaction
 * of its own, and only the first says what is swapped, so the quote is what the review reads.
 */
function stellarSwapReview(
  quote: SwapQuote,
  network: string,
  language: PollarLanguage,
  wallet: string | undefined,
): TxReviewData {
  const build = quote.build;
  const contract = 'operation' in build && build.operation === 'invoke_contract' ? build.params : null;
  return reviewFromRequest(
    {
      chain: 'STELLAR',
      network,
      operation: 'path_payment_strict_send',
      details: {
        sendAsset: quote.sellAsset,
        sendAmount: quote.amountIn,
        destAsset: quote.buyAsset,
        destMin: quote.minReceived,
        provider: VENUE_LABELS[quote.provider] ?? quote.provider,
        ...(contract && { contractId: contract.contractId, method: contract.method }),
      },
      signWith: wallet,
      raw: 'unsignedXdr' in build ? build.unsignedXdr : undefined,
      fallbackTitle: CONFIRM_COPY[language].operations.swap ?? 'Swap',
    },
    TX_REVIEW_COPY[language],
  );
}
/** A Solana swap's review from the quote sent, worded like its confirmation, for the steps after the user's yes. */
function solanaSwapReview(
  sent: { quote: SolanaSwapQuote; sell: SolanaSwapOption | undefined; buy: SolanaSwapOption | undefined },
  network: string,
  language: PollarLanguage,
): TxReviewData {
  const { quote, sell, buy } = sent;
  const toward = quote.destinationChain && quote.destinationChain !== 'SOLANA' ? quote.destinationChain : undefined;
  const outputDecimals = quote.outputDecimals ?? buy?.decimals;
  return reviewFromRequest(
    {
      chain: 'SOLANA',
      network,
      operation: 'swap',
      details: {
        provider: quote.provider,
        inputMint: quote.inputMint,
        outputMint: quote.outputMint,
        inAmount: quote.inAmount,
        outAmount: quote.outAmount,
        minOut: quote.minOut,
        ...(toward && { destinationChain: toward }),
        ...(sell && { inputSymbol: sell.code, inputDecimals: sell.decimals }),
        ...(buy && { outputSymbol: buy.code }),
        ...(outputDecimals !== undefined && { outputDecimals }),
      },
      fallbackTitle: CONFIRM_COPY[language].operations.swap ?? 'Swap',
    },
    TX_REVIEW_COPY[language],
  );
}
/** The opportunity by its name, with the asset's logo next to it. */
function EarnOpportunityName({ asset, name }: { asset: string; name: string }) {
  const { theme = 'light', accentColor = '#005DB4' } = usePollar().styles;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <InlineAssetLogo asset={asset} theme={theme} accentColor={accentColor} />
      <Label>{name}</Label>
    </View>
  );
}
export function EarnPanel({ initial }: { initial?: EarnModalOptions | undefined }) {
  const p = usePollar();
  const language = useModalLanguage();
  const copy = FEATURE_COPY[language];
  const reviewCopy = TX_REVIEW_COPY[language];
  const { theme = 'light', accentColor = '#005DB4' } = p.styles;
  const action = useAction();
  const track = useTrackOwnCall();
  // The operation sent, kept for its result once the form changes.
  const [submission, setSubmission] = useState<EarnReviewParts | null>(null);
  const [providers, setProviders] = useState<EarnProviderId[]>([]);
  const [provider, setProvider] = useState<EarnProviderId>();
  const [opportunities, setOpportunities] = useState<EarnOpportunity[]>([]);
  const [opportunity, setOpportunity] = useState('');
  const [amount, setAmount] = useState(seededAmount(initial?.amount));
  const [position, setPosition] = useState<EarnPosition>();
  const [tab, setTab] = useState<'deposit' | 'withdraw'>(initial?.tab === 'withdraw' ? 'withdraw' : 'deposit');
  const [confirmation, setConfirmation] = useState(false);
  // Earn on Solana: the network is picked when the app offers both.
  const [networks, setNetworks] = useState<Array<'STELLAR' | 'SOLANA'>>([]);
  const [earnChain, setEarnChain] = useState<'STELLAR' | 'SOLANA'>(initial?.chain === 'SOLANA' ? 'SOLANA' : 'STELLAR');
  const [solanaOpportunities, setSolanaOpportunities] = useState<SolanaEarnOpportunity[]>([]);
  const [solanaPosition, setSolanaPosition] = useState<SolanaEarnPosition>();
  const arm = useSuccessCallback(initial?.onSuccess);
  // Applied to the first provider list that loads, then dropped.
  const seed = useRef(initial);
  const onSolana = earnChain === 'SOLANA';
  const selectedSolana = solanaOpportunities.find((o) => o.id === opportunity);
  const selectedStellar = onSolana ? undefined : opportunities.find((o) => o.id === opportunity);
  const actionUnavailable = onSolana && !!selectedSolana && !selectedSolana.actions.includes(tab);
  async function refreshEarn() {
    setProvider(undefined);
    setOpportunities([]);
    setOpportunity('');
    setPosition(undefined);
    setSolanaPosition(undefined);
    setConfirmation(false);
    const [list, solanaList] = await Promise.all([p.getEarnProviders(), p.getSolanaEarnProviders().catch(() => [])]);
    setProviders(list);
    const offered: Array<'STELLAR' | 'SOLANA'> = [
      ...(list.length > 0 ? (['STELLAR'] as const) : []),
      ...(solanaList.length > 0 ? (['SOLANA'] as const) : []),
    ];
    setNetworks(offered);
    const wanted = seed.current;
    seed.current = undefined;
    const chain = wanted?.chain && offered.includes(wanted.chain) ? wanted.chain : (offered[0] ?? 'STELLAR');
    setEarnChain(chain);
    if (chain === 'SOLANA') {
      const opps = await p.getSolanaEarnOpportunities();
      setSolanaOpportunities(opps);
      if (wanted?.opportunityId && opps.some((o) => o.id === wanted.opportunityId)) {
        setOpportunity(wanted.opportunityId);
        setSolanaPosition(await p.getSolanaEarnPosition(wanted.opportunityId));
      }
      return opps;
    }
    if (wanted?.provider && list.includes(wanted.provider)) {
      setProvider(wanted.provider);
      const opps = await p.getEarnOpportunities(wanted.provider);
      setOpportunities(opps);
      if (wanted.opportunityId && opps.some((o) => o.id === wanted.opportunityId)) {
        setOpportunity(wanted.opportunityId);
        setPosition(await p.getEarnPosition({ provider: wanted.provider, opportunity: wanted.opportunityId }));
      }
    }
    return list;
  }
  useEffect(() => {
    void action.run(refreshEarn);
  }, []);
  return (
    <Card
      title={copy.earn.title}
      aside={
        <NetworkChoice
          options={networks}
          value={earnChain}
          disabled={action.busy}
          locked={runningTx(p.tx.step)}
          onChange={(v) => {
            void action.run(async () => {
              setEarnChain(v);
              setOpportunity('');
              setPosition(undefined);
              setSolanaPosition(undefined);
              setConfirmation(false);
              if (v !== 'SOLANA') return providers;
              const opps = await p.getSolanaEarnOpportunities();
              setSolanaOpportunities(opps);
              return opps;
            });
          }}
        />
      }
    >
      <ActionButton title={copy.earn.refresh} disabled={action.busy} onPress={() => void action.run(refreshEarn)} />
      {!onSolana && (
        <Choice
          label={copy.provider}
          disabled={action.busy}
          options={providers}
          value={provider ?? ''}
          onChange={(v) => {
            void action.run(async () => {
              setProvider(v as EarnProviderId);
              setOpportunities([]);
              setOpportunity('');
              setPosition(undefined);
              setConfirmation(false);
              const list = await p.getEarnOpportunities(v as EarnProviderId);
              setOpportunities(list);
              return list;
            });
          }}
        />
      )}
      <Choice
        label={copy.earn.opportunity}
        disabled={action.busy}
        {...(onSolana ? { labels: Object.fromEntries(solanaOpportunities.map((o) => [o.id, o.name])) } : {})}
        options={(onSolana ? solanaOpportunities : opportunities).map((o) => o.id)}
        value={opportunity}
        onChange={(v) => {
          setOpportunity(v);
          setConfirmation(false);
          setPosition(undefined);
          setSolanaPosition(undefined);
          if (onSolana)
            void action.run(async () => {
              const pos = await p.getSolanaEarnPosition(v);
              setSolanaPosition(pos);
              return pos;
            });
          else if (provider)
            void action.run(async () => {
              const pos = await p.getEarnPosition({ provider, opportunity: v });
              setPosition(pos);
              return pos;
            });
        }}
      />
      {onSolana
        ? selectedSolana && (
            <>
              <EarnOpportunityName asset={selectedSolana.asset.code} name={selectedSolana.name} />
              {solanaPosition && (
                <Label>{copy.earn.deposited(`${solanaPosition.principal} ${selectedSolana.asset.code}`)}</Label>
              )}
              {solanaPosition?.profit != null && (
                <Label>{copy.earn.profit(`${solanaPosition.profit} ${selectedSolana.asset.code}`)}</Label>
              )}
              {solanaPosition && <Label>{copy.earn.position(`${solanaPosition.balance} ${selectedSolana.asset.code}`)}</Label>}
              <Label>{copy.earn.apyAfterFees((solanaPosition?.apy ?? selectedSolana.apy).toFixed(2))}</Label>
            </>
          )
        : selectedStellar && (
            <>
              <EarnOpportunityName asset={selectedStellar.asset.code} name={selectedStellar.name} />
              {position && <Label>{copy.earn.position(`${position.balance} ${selectedStellar.asset.code}`)}</Label>}
              <Label>APY: {selectedStellar.apy.toFixed(2)}%</Label>
            </>
          )}
      <Field
        label={copy.amount}
        value={amount}
        keyboardType="decimal-pad"
        onChangeText={(v) => {
          setAmount(v);
          setConfirmation(false);
        }}
      />
      <Choice
        label={copy.earn.operation}
        labels={copy.earn.tabs}
        options={['deposit', 'withdraw'] as const}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setConfirmation(false);
        }}
      />
      {actionUnavailable ? (
        <Label>{copy.earn.actionUnavailable(tab)}</Label>
      ) : (
        <Label>{copy.earn.units(onSolana ? 'asset' : position?.withdrawUnit)}</Label>
      )}
      <ActionButton
        title={confirmation ? copy.earn.confirm[tab] : copy.earn.review[tab]}
        disabled={
          action.busy ||
          !opportunity ||
          actionUnavailable ||
          (onSolana ? !solanaPosition : !provider || !position) ||
          Number(amount) <= 0 ||
          !p.verified
        }
        onPress={() =>
          !confirmation
            ? setConfirmation(true)
            : void action.run(async () => {
                setConfirmation(false);
                arm();
                const chosen = onSolana ? selectedSolana : selectedStellar;
                setSubmission({
                  action: tab,
                  chain: earnChain,
                  amount,
                  // A DeFindex withdrawal is counted in shares, which are not the asset.
                  asset: tab === 'withdraw' && position?.withdrawUnit === 'shares' ? undefined : chosen?.asset.code,
                  assetId: onSolana
                    ? selectedSolana?.asset.address
                    : selectedStellar
                      ? (selectedStellar.asset.issuer ?? 'native')
                      : undefined,
                  name: chosen?.name,
                  apy: onSolana ? (solanaPosition?.apy ?? selectedSolana?.apy) : selectedStellar?.apy,
                  network: p.network,
                  wallet: p.wallets.find((w) => (w.chain ?? 'STELLAR') === earnChain)?.address,
                });
                if (onSolana)
                  return track(
                    tab === 'deposit'
                      ? p.earnSolanaDeposit({ opportunity, amount })
                      : p.earnSolanaWithdraw({ opportunity, amount }),
                  );
                return track(
                  tab === 'deposit'
                    ? p.earnDeposit({ provider: provider!, opportunity, amount })
                    : p.earnWithdraw({ provider: provider!, opportunity, amount }),
                );
              })
        }
      />
      {!networks.length && <Label>{copy.earn.noProviders}</Label>}
      <TransactionStatus
        review={submission ? reviewForEarn(submission, reviewCopy) : undefined}
        successMessage={submission ? earnOutcome(submission, reviewCopy) : undefined}
        explorerUrl={submission && p.tx.step === 'success' ? explorerTxUrl(submission.chain, p.tx.hash, p.network) : undefined}
      />
      <ActionState action={action} />
    </Card>
  );
}
export function DistributionPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  const [rules, setRules] = useState<DistributionRule[]>([]);
  const [confirm, setConfirm] = useState('');
  async function refresh() {
    const next = await p.listDistributionRules();
    setRules(next);
    return next;
  }
  useEffect(() => {
    void action.run(refresh);
  }, []);
  return (
    <Card title={copy.distribution.title}>
      <ActionButton title={copy.distribution.refresh} disabled={action.busy} onPress={() => void action.run(refresh)} />
      {rules.map((rule) => (
        <View key={rule.id} style={{ gap: 8 }}>
          <Label>
            {rule.name} · {rule.amount} {rule.assetCode}
          </Label>
          <Label>{rule.claimable ? copy.distribution.claimable : (rule.reason ?? copy.distribution.notClaimable)}</Label>
          <ActionButton
            title={confirm === rule.id ? copy.distribution.confirm : copy.distribution.review}
            disabled={action.busy || !rule.claimable}
            onPress={() =>
              confirm !== rule.id
                ? setConfirm(rule.id)
                : void action.run(async () => {
                    setConfirm('');
                    const result = await p.claimDistributionRule({ ruleId: rule.id });
                    await refresh();
                    return result;
                  })
            }
          />
        </View>
      ))}
      <ActionState action={action} />
    </Card>
  );
}
export function RampPanel() {
  const p = usePollar();
  const language = useModalLanguage();
  const copy = FEATURE_COPY[language];
  const client = p.getClient();
  const action = useAction();
  const [direction, setDirection] = useState<RampDirection>(p.ramp?.direction ?? 'ONRAMP');
  const [routes, setRoutes] = useState<RampRoute[]>([]);
  const [routeKey, setRouteKey] = useState('');
  const [amount, setAmount] = useState('');
  const [quotes, setQuotes] = useState<RampQuote[]>([]);
  const [quoteId, setQuoteId] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const order = p.ramp?.order;
  const settled = order ? isRampOrderSettled(order) : false;
  const setOrder = (next: RampOrder | null) => p.setRamp(next ? { direction: next.direction, order: next } : null);
  const keyOf = (r: RampRoute) => [r.fiat.country, r.fiat.currency, r.fiat.rail, r.asset.code, r.asset.chain].join(':');
  const route = routes.find((r) => keyOf(r) === routeKey);
  const quote = quotes.find((q) => q.quoteId === quoteId);
  const view = order ? describeRampAction(order, language) : null;
  const clearQuotes = () => {
    setQuotes([]);
    setQuoteId('');
    setFields({});
  };
  useEffect(() => {
    let active = true;
    void client
      .getRampRoutes(direction)
      .then((result) => {
        if (active) setRoutes(result.routes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [client, direction]);
  useEffect(() => {
    if (!order || settled) return;
    const controller = new AbortController();
    client.pollRampOrder(order.id, { signal: controller.signal, onUpdate: setOrder }).catch(() => {});
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, settled, client]);
  async function create() {
    if (!quote) throw new Error(copy.ramp.noQuote);
    const required = rampQuoteFields(quote, language);
    for (const field of required)
      if (!field.optional && !fields[field.key]?.trim()) throw new Error(copy.ramp.required(field.label));
    const payee = Object.fromEntries(required.filter((f) => fields[f.key]?.trim()).map((f) => [f.key, fields[f.key]!.trim()]));
    const created = await p.createRampOrder({ quoteId: quote.quoteId, ...(Object.keys(payee).length ? { payee } : {}) });
    setOrder(created);
    clearQuotes();
    return created;
  }
  return (
    <Card title={copy.ramp.title}>
      {!order ? (
        <>
          <Choice
            label={copy.ramp.direction}
            value={direction}
            options={['ONRAMP', 'OFFRAMP']}
            onChange={(v) => {
              setDirection(v);
              setRouteKey('');
              clearQuotes();
            }}
          />
          {routes.length > 0 && (
            <Choice
              label={copy.ramp.route}
              value={routeKey}
              options={routes.map(keyOf)}
              labels={Object.fromEntries(
                routes.map((r) => [
                  keyOf(r),
                  copy.ramp.routeLabel(
                    `${r.fiat.country} ${r.fiat.currency} (${r.fiat.rail})`,
                    r.asset.code,
                    r.asset.chain,
                    r.legs.length,
                  ),
                ]),
              )}
              onChange={(value) => {
                setRouteKey(value);
                clearQuotes();
              }}
            />
          )}
          <Field
            label={copy.ramp.amount}
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={(v) => {
              setAmount(v);
              clearQuotes();
            }}
          />
          <ActionButton
            title={copy.ramp.getQuotes}
            disabled={action.busy || !route || !(Number(amount) > 0)}
            onPress={() =>
              void action.run(async () => {
                const result = await p.quoteRamp({
                  direction,
                  fiat: { currency: route!.fiat.currency, rail: route!.fiat.rail, country: route!.fiat.country },
                  asset: { code: route!.asset.code, identifier: route!.asset.identifier, chain: route!.asset.chain },
                  amount: { value: amount.trim(), denomination: 'in' },
                });
                setQuotes(result.quotes);
                return result;
              })
            }
          />
          {quotes.map((q) => (
            <View key={q.quoteId} style={{ gap: 8 }}>
              <Label>
                {q.amountIn} → ~{q.amountOut} · {q.legs.map((leg) => rampLegTitle(leg, language)).join(' · ')}
              </Label>
              <ActionButton
                title={q.quoteId === quoteId ? copy.ramp.selected : copy.ramp.select}
                onPress={() => {
                  setQuoteId(q.quoteId);
                  setFields({});
                }}
              />
            </View>
          ))}
          {quote &&
            rampQuoteFields(quote, language).map((f) =>
              f.type === 'select' && f.options ? (
                <Choice
                  key={f.key}
                  label={f.label}
                  value={fields[f.key] ?? ''}
                  options={f.options.map((o) => o.value)}
                  labels={Object.fromEntries(f.options.map((o) => [o.value, o.label]))}
                  onChange={(v) => setFields((old) => ({ ...old, [f.key]: v }))}
                />
              ) : (
                <Field
                  key={f.key}
                  label={f.label}
                  value={fields[f.key] ?? ''}
                  onChangeText={(v) => setFields((old) => ({ ...old, [f.key]: v }))}
                />
              ),
            )}
          {quote && (
            <ActionButton
              title={copy.ramp.create}
              disabled={action.busy || !p.verified}
              onPress={() => void action.run(create)}
            />
          )}
        </>
      ) : (
        <>
          <Label>
            {copy.ramp.order} {order.id} · {order.state}
          </Label>
          {order.legs.map((leg) => (
            <Label key={leg.index}>
              {rampLegTitle(leg, language)}: {rampLegStatus(leg)}
              {leg.onchainTxHash ? ` · ${leg.onchainTxHash.slice(0, 10)}…` : ''}
            </Label>
          ))}
          {order.failure && <Label>{rampOrderResolutionText(order, language)}</Label>}
          {view && !settled && <Label>{view.title}</Label>}
          {(view?.scannable?.payload ?? view?.pasteCode?.value) && !settled && (
            <View style={{ alignItems: 'center', paddingVertical: 8 }}>
              <QRCode value={(view!.scannable?.payload ?? view!.pasteCode?.value)!} size={180} />
            </View>
          )}
          {(view?.scannable?.payload ?? view?.pasteCode?.value) && !settled && (
            <ActionButton
              title={copy.ramp.copyPaymentCode}
              onPress={() =>
                void action.run(async () => {
                  await p.copyText((view!.scannable?.payload ?? view!.pasteCode?.value)!);
                  return copy.copied;
                })
              }
            />
          )}
          {view && !settled && view.details.map((d) => <Label key={d.label}>{`${d.label}: ${d.value}`}</Label>)}
          {view && !settled && view.action?.kind === 'FIAT_PAYMENT' && view.note && <Label>{view.note}</Label>}
          {view?.canSign && !settled && order.pendingAction?.kind === 'SIGNATURE' && (
            <ActionButton
              title={copy.ramp.authorize}
              disabled={action.busy}
              onPress={() =>
                void action.run(async () => {
                  const next = await p.signRampLeg(order.id, (order.pendingAction as RampSignatureAction).actionId);
                  setOrder(next);
                  return next;
                })
              }
            />
          )}
          {view?.canApprove && !settled && <ActionButton title={copy.ramp.approve} onPress={p.openCosignModal} />}
          {view?.link && !settled && (
            <ActionButton title={copy.ramp.verify} onPress={() => void action.run(() => Linking.openURL(view.link!))} />
          )}
          <ActionButton
            title={copy.ramp.refresh}
            disabled={action.busy}
            onPress={() =>
              void action.run(async () => {
                const next = await p.getRampOrder(order.id);
                setOrder(next);
                return next;
              })
            }
          />
          <ActionButton title={copy.ramp.newOrder} onPress={() => setOrder(null)} />
        </>
      )}
      <ActionState action={action} />
    </Card>
  );
}

export function LogoutPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  return (
    <Card title={copy.logout.title}>
      <Label>{copy.logout.intro}</Label>
      <ActionButton title={copy.logout.disconnect} disabled={action.busy} onPress={() => void action.run(p.logout)} />
      <ActionState action={action} />
    </Card>
  );
}
export function ChainsPanel() {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  return (
    <Card title={copy.chains.title}>
      <Label>{copy.chains.intro}</Label>
      {p.wallets.map((wallet) => {
        const chain = wallet.chain ?? 'STELLAR';
        return (
          <View key={chain + ':' + wallet.address} style={{ gap: 8 }}>
            <Label>{chain}</Label>
            <ResultView value={wallet.address} />
            <ActionButton
              title={copy.copyChainAddress(chain)}
              onPress={() => void action.run(() => p.copyText(wallet.address))}
            />
          </View>
        );
      })}
      <ActionState action={action} />
    </Card>
  );
}
const panels: Record<FeatureName, React.ComponentType<{ initial?: never }>> = {
  authentication: AuthPanel,
  logout: LogoutPanel,
  chains: ChainsPanel,
  wallet: WalletPanel,
  transactions: TransactionPanel,
  send: SendPanel,
  receive: ReceivePanel,
  assets: AssetsPanel,
  history: HistoryPanel,
  sessions: SessionsPanel,
  kyc: KycPanel,
  ramp: RampPanel,
  swap: SwapPanel,
  earn: EarnPanel,
  distribution: DistributionPanel,
};
export function FeaturePanel({ feature, initial }: { feature: FeatureName; initial?: FeatureInitial | undefined }) {
  const p = usePollar();
  const copy = FEATURE_COPY[useModalLanguage()];
  const action = useAction();
  const Panel = panels[feature];
  if (p.configStatus === 'error')
    return (
      <Card title={copy.gate.configTitle}>
        <Label>{p.configError ?? copy.gate.configUnavailable}</Label>
        <ActionButton title={copy.gate.retryConfig} onPress={p.retryConfig} />
      </Card>
    );
  if (p.configStatus === 'loading') return <Label>{copy.gate.loading}</Label>;
  if (!p.verified && feature !== 'authentication')
    return (
      <Card title={copy.gate.connectTitle}>
        <Label>{p.isAuthenticated ? copy.gate.verifying : copy.gate.signInPrompt}</Label>
        {!p.isAuthenticated && <ActionButton title={copy.gate.signIn} onPress={p.openLoginModal} />}
        {p.isAuthenticated && (
          <ActionButton
            title={copy.gate.retrySession}
            disabled={action.busy}
            onPress={() => void action.run(() => p.getClient().refresh())}
          />
        )}
        <ActionState action={action} />
      </Card>
    );
  const seeded = (initial as Record<string, unknown> | undefined)?.[feature];
  return <Panel {...(seeded !== undefined && { initial: seeded as never })} />;
}

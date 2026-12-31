import type { PollarLanguage } from '@pollar/core';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { hexWithAlpha } from '../../color';
import { CHAIN_LOGOS, TOKEN_LOGOS, tokenLogoOf } from '../../constants';
import { useInheritedLanguage } from '../../language-context';
import { COMMONS_COPY } from '../commons-copy';
import { TX_REVIEW_COPY, type TxReviewCopy } from './tx-review-copy';
import { shortAddress, type TxParty, type TxReviewData } from './tx-review-model';

export interface TxReviewProps {
  data: TxReviewData;
  theme: string;
  accentColor: string;
  /** Whether the details are unfolded; the review keeps its own state when not given. */
  open?: boolean;
  onToggle?: () => void;
  /** Puts a value on the clipboard; the details show no copy buttons without it. */
  copyText?: ((text: string) => Promise<void>) | undefined;
  /** Opens the details: why the prompt shows up at all. */
  detailsIntro?: { title: string; body: string } | undefined;
  /** A secondary action kept out of the way, at the end of the details (declining the request). */
  detailsAction?: { label: string; onPress: () => void; disabled?: boolean } | undefined;
  /** Only the details, unfolded: a step already signed, opened from its row. */
  detailsOnly?: boolean;
  language?: PollarLanguage | undefined;
}

type Colors = ReturnType<typeof reviewColors>;

function reviewColors(theme: string, accentColor: string) {
  const isDark = theme === 'dark';
  return {
    bg: isDark ? '#1a1a1a' : '#ffffff',
    border: isDark ? '#374151' : '#e5e7eb',
    text: isDark ? '#ffffff' : '#111827',
    muted: isDark ? '#9ca3af' : '#6b7280',
    inputBg: isDark ? '#374151' : '#f9fafb',
    okText: isDark ? '#4ade80' : '#15803d',
    errorText: isDark ? '#f87171' : '#b91c1c',
    accent: accentColor,
  };
}

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

function CopyButton({
  value,
  copyText,
  language,
  colors,
}: {
  value: string;
  copyText: (text: string) => Promise<void>;
  language: PollarLanguage;
  colors: Colors;
}) {
  const copy = COMMONS_COPY[language];
  const [outcome, setOutcome] = useState<'copied' | 'failed' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // A refused write says so in the button, for as long as a copy does.
  const show = (next: 'copied' | 'failed') => {
    setOutcome(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOutcome(null), 1500);
  };
  const label = outcome === 'copied' ? copy.copied : outcome === 'failed' ? copy.copyFailed : copy.copy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      hitSlop={8}
      onPress={() =>
        void copyText(value)
          .then(() => show('copied'))
          .catch(() => show('failed'))
      }
    >
      <Text style={[styles.copyLabel, { color: colors.accent }]}>{label}</Text>
    </Pressable>
  );
}

function ChainBadge({ chain, copy, colors }: { chain: TxParty['chain']; copy: TxReviewCopy; colors: Colors }) {
  // A logo that does not load (offline) leaves no empty ring over the avatar.
  const [failed, setFailed] = useState(false);
  if (!chain || !CHAIN_LOGOS[chain] || failed) return null;
  return (
    <Image
      source={{ uri: CHAIN_LOGOS[chain] }}
      accessibilityLabel={copy.chains[chain]}
      onError={() => setFailed(true)}
      style={[styles.chain, { borderColor: colors.inputBg, backgroundColor: colors.bg }]}
    />
  );
}

/**
 * With `party` the asset is one a transaction names, and its logo is the one of its chain and identity; without it,
 * `asset` is a code from one of the platform's own lists.
 */
function AssetLogo({
  asset,
  party,
  colors,
  small = false,
}: {
  asset: string;
  party?: Pick<TxParty, 'chain' | 'assetId'> | undefined;
  colors: Colors;
  small?: boolean;
}) {
  const url = party ? tokenLogoOf(party.chain, party.assetId) : TOKEN_LOGOS[asset.toUpperCase()];
  const [failed, setFailed] = useState(false);
  const size = small ? styles.logoSmall : null;
  if (url && !failed) {
    return (
      <Image
        source={{ uri: url }}
        accessibilityLabel={asset}
        onError={() => setFailed(true)}
        style={[styles.logo, size, { backgroundColor: colors.bg }]}
      />
    );
  }
  return (
    <View style={[styles.logo, size, { backgroundColor: hexWithAlpha(colors.accent, '1F') ?? colors.inputBg }]}>
      <Text style={[styles.initial, small && styles.initialSmall, { color: colors.accent }]}>
        {asset.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

/** An asset's logo inline next to text, or its initial when there is none. */
export function InlineAssetLogo({
  asset,
  party,
  theme,
  accentColor,
}: {
  asset: string;
  party?: Pick<TxParty, 'chain' | 'assetId'> | undefined;
  theme: string;
  accentColor: string;
}) {
  return <AssetLogo asset={asset} party={party} colors={reviewColors(theme, accentColor)} small />;
}

/** A chain's logo inline next to its name. */
export function InlineChainLogo({ chain }: { chain: NonNullable<TxParty['chain']> }) {
  if (!CHAIN_LOGOS[chain]) return null;
  return <Image source={{ uri: CHAIN_LOGOS[chain] }} accessibilityElementsHidden style={styles.chainInline} />;
}

/** The explorer link of a sent transaction, with the logo of the chain it landed on. */
export function TxExplorerLink({
  chain,
  url,
  accentColor,
  language: languageProp,
}: {
  chain: NonNullable<TxParty['chain']>;
  url: string;
  accentColor: string;
  language?: PollarLanguage | undefined;
}) {
  const copy = TX_REVIEW_COPY[useInheritedLanguage(languageProp)];
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={8}
      onPress={() => void Linking.openURL(url).catch(() => undefined)}
      style={styles.explorer}
    >
      <InlineChainLogo chain={chain} />
      <Text style={[styles.toggleText, { color: accentColor }]}>{copy.viewOnExplorer}</Text>
    </Pressable>
  );
}

function AccountGlyph({ colors }: { colors: Colors }) {
  return (
    <View style={[styles.logo, styles.glyph, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Svg width={18} height={18} viewBox="0 0 20 20" fill="none">
        <Circle cx={10} cy={7} r={3.25} stroke={colors.muted} strokeWidth={1.6} />
        <Path
          d="M3.75 16.5c.9-3 3.3-4.5 6.25-4.5s5.35 1.5 6.25 4.5"
          stroke={colors.muted}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

/** A key in a shield: proving who the user is, not sending anything. */
function SignIn({ copy, colors }: { copy: TxReviewCopy; colors: Colors }) {
  return (
    <View style={[styles.signIn, { backgroundColor: colors.inputBg }]}>
      <View style={[styles.logo, { backgroundColor: hexWithAlpha(colors.accent, '1F') ?? colors.inputBg }]}>
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 2.75 4.75 5.5v5.25c0 4.6 3.05 8.55 7.25 10 4.2-1.45 7.25-5.4 7.25-10V5.5L12 2.75Z"
            stroke={colors.accent}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <Circle cx={12} cy={10} r={2.25} stroke={colors.accent} strokeWidth={1.6} />
          <Path d="M12 12.25v3.5M12 14.25h1.75" stroke={colors.accent} strokeWidth={1.6} strokeLinecap="round" />
        </Svg>
      </View>
      <Text style={[styles.signInBody, { color: colors.text }]}>{copy.signIn.body}</Text>
      <View style={styles.assurances}>
        {[copy.signIn.noMoney, copy.signIn.nothingSent].map((text) => (
          <View key={text} style={styles.assurance}>
            <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
              <Circle cx={7} cy={7} r={7} fill={colors.okText} />
              <Path d="M3.5 7l2.5 2.5 4.5-5" stroke="white" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <Text style={[styles.assuranceText, { color: colors.okText }]}>{text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Node({
  party,
  showAmount,
  glyph,
  copy,
  colors,
}: {
  party: TxParty;
  showAmount: boolean;
  glyph: 'asset' | 'account';
  copy: TxReviewCopy;
  colors: Colors;
}) {
  const caption = party.self
    ? copy.yourWallet
    : (party.label ?? (party.address ? shortAddress(party.address) : party.chain ? copy.chains[party.chain] : ''));
  return (
    <View style={styles.node}>
      <View style={styles.avatar}>
        {glyph === 'asset' && party.asset ? (
          <AssetLogo key={`${party.asset}:${party.assetId}`} asset={party.asset} party={party} colors={colors} />
        ) : (
          <AccountGlyph colors={colors} />
        )}
        <ChainBadge chain={party.chain} copy={copy} colors={colors} />
      </View>
      {showAmount && party.amount ? (
        <Text style={[styles.amount, { color: colors.text }]}>
          {party.minimum ? <Text style={[styles.min, { color: colors.muted }]}>{copy.atLeast} </Text> : null}
          {party.amount} {party.asset}
        </Text>
      ) : null}
      <Text style={[styles.caption, { color: colors.muted }]} numberOfLines={1} ellipsizeMode="middle">
        {caption}
      </Text>
    </View>
  );
}

function Arrow({ colors }: { colors: Colors }) {
  return (
    <View style={styles.arrow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ flex: 1 }}>
        <Svg width="100%" height={12} viewBox="0 0 64 12" preserveAspectRatio="none" fill="none">
          <Path d="M1 6h60" stroke={colors.accent} strokeWidth={1.5} strokeLinecap="round" strokeDasharray="3 4" />
        </Svg>
      </View>
      <Svg width={10} height={12} viewBox="0 0 10 12" fill="none" style={{ marginLeft: -4 }}>
        <Path d="M2 1.5 7.5 6 2 10.5" stroke={colors.accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

function FeeBadge({
  sponsored,
  free = false,
  copy,
  colors,
}: {
  sponsored: boolean;
  free?: boolean;
  copy: TxReviewCopy;
  colors: Colors;
}) {
  const color = sponsored ? colors.okText : colors.muted;
  return (
    <View style={styles.fee}>
      <Svg width={14} height={14} viewBox="0 0 16 16" fill="none">
        {sponsored ? (
          <>
            <Rect x={2} y={6} width={12} height={8} rx={1.5} stroke={color} strokeWidth={1.4} />
            <Path d="M1.5 4.25h13V6h-13zM8 4.25V14" stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
            <Path
              d="M8 4.25C6.5 4.25 5 3.5 5 2.4 5 1.2 7 1.2 8 4.25Zm0 0c1.5 0 3-.75 3-1.85 0-1.2-2-1.2-3 1.85Z"
              stroke={color}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
          </>
        ) : (
          <Path d="M8.5 1.5 3.5 9H8l-.5 5.5 5-7.5H8l.5-5.5Z" stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
        )}
      </Svg>
      <Text style={[styles.feeText, { color }]}>{free ? copy.feeFree : sponsored ? copy.feeSponsored : copy.feePaid}</Text>
    </View>
  );
}

/**
 * The transaction as a person reads it: who sends what to whom, drawn as a
 * flow, with the network fee as one badge. Addresses, chains, fees and the
 * raw transaction live behind "Show details".
 */
/** Who paid the network fee of a signed transaction, as one line with its icon. */
export function TxFeeBadge({
  sponsored,
  theme,
  accentColor,
  language: languageProp,
}: {
  sponsored: boolean;
  theme: string;
  accentColor: string;
  language?: PollarLanguage | undefined;
}) {
  const language = useInheritedLanguage(languageProp);
  return <FeeBadge sponsored={sponsored} copy={TX_REVIEW_COPY[language]} colors={reviewColors(theme, accentColor)} />;
}

export function TxReview({
  data,
  theme,
  accentColor,
  open: openProp,
  onToggle,
  copyText,
  detailsIntro,
  detailsAction,
  detailsOnly = false,
  language: languageProp,
}: TxReviewProps) {
  const language = useInheritedLanguage(languageProp);
  const copy = TX_REVIEW_COPY[language];
  const colors = reviewColors(theme, accentColor);
  const [openState, setOpenState] = useState(false);
  const open = detailsOnly || (openProp ?? openState);
  const toggle = onToggle ?? (() => setOpenState((v) => !v));
  const { from, to, kind } = data;
  // The receiving end repeats the amount only when it differs from what leaves.
  const toShowsAmount = !!to?.amount && (to.amount !== from?.amount || to.asset !== from?.asset);
  const toGlyph = kind === 'bridge' || kind === 'swap' || kind === 'deposit' || kind === 'withdraw' ? 'asset' : 'account';
  const copyButton = (value: string) =>
    copyText ? <CopyButton value={value} copyText={copyText} language={language} colors={colors} /> : null;

  return (
    <View style={styles.root}>
      {!detailsOnly && (
        <>
          {data.lead ? <Text style={[styles.lead, { color: colors.muted }]}>{data.lead}</Text> : null}
          {data.message !== undefined ? (
            <ScrollView style={[styles.message, { backgroundColor: colors.inputBg }]} nestedScrollEnabled>
              <Text selectable style={[styles.mono, styles.messageText, { color: colors.text }]}>
                {data.message}
              </Text>
            </ScrollView>
          ) : null}
          {/* A permission moves nothing: an arrow from the wallet would say otherwise. */}
          {from && to && kind !== 'approve' && (
            <View style={[styles.flow, { backgroundColor: colors.inputBg }]}>
              <Node party={from} showAmount glyph={from.asset ? 'asset' : 'account'} copy={copy} colors={colors} />
              <Arrow colors={colors} />
              <Node party={to} showAmount={toShowsAmount} glyph={toGlyph} copy={copy} colors={colors} />
            </View>
          )}
          {/* The whole address, in sight: the ends alone are what a look-alike address copies. */}
          {to?.address && !to.self && (kind === 'send' || kind === 'payment' || kind === 'create_account') ? (
            <View style={styles.destination}>
              <Text style={[styles.destinationLabel, { color: colors.muted }]}>{copy.rows.to}</Text>
              <Text selectable style={[styles.mono, { color: colors.text }]}>
                {to.address}
              </Text>
            </View>
          ) : null}
          {kind === 'sign_in' && <SignIn copy={copy} colors={colors} />}

          <View style={styles.bar}>
            {data.fee?.sponsored !== undefined ? (
              <FeeBadge sponsored={data.fee.sponsored} free={data.fee.free === true} copy={copy} colors={colors} />
            ) : (
              <View />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              hitSlop={8}
              onPress={toggle}
              style={styles.toggle}
            >
              <Text style={[styles.toggleText, { color: colors.accent }]}>{open ? copy.hideDetails : copy.showDetails}</Text>
              <Svg
                width={10}
                height={10}
                viewBox="0 0 12 12"
                fill="none"
                style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
              >
                <Path d="M2 4l4 4 4-4" stroke={colors.accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </Pressable>
          </View>
        </>
      )}
      {open && (
        <View style={[styles.details, { borderTopColor: colors.border }]}>
          {detailsIntro ? (
            <View style={styles.why}>
              <Text style={[styles.whyTitle, { color: colors.text }]}>{detailsIntro.title}</Text>
              <Text style={[styles.whyBody, { color: colors.muted }]}>{detailsIntro.body}</Text>
            </View>
          ) : null}
          {data.rows.map((row, i) => (
            <View key={`${row.label}-${i}`} style={styles.row}>
              <Text style={[styles.rowLabel, { color: colors.muted }]}>{row.label}</Text>
              <View style={styles.rowValue}>
                {row.href ? (
                  <Pressable
                    accessibilityRole="link"
                    hitSlop={8}
                    onPress={() => void Linking.openURL(row.href!).catch(() => undefined)}
                  >
                    <Text style={[styles.rowText, { color: colors.accent }]}>{row.value}</Text>
                  </Pressable>
                ) : (
                  <Text selectable style={[styles.rowText, row.mono && styles.mono, { color: colors.text }]}>
                    {row.value}
                  </Text>
                )}
                {row.copyValue ? copyButton(row.copyValue) : null}
              </View>
            </View>
          ))}
          {data.hash && (
            <View style={styles.row}>
              <Text style={[styles.rowLabel, { color: colors.muted }]}>{copy.rows.txHash}</Text>
              <View style={styles.rowValue}>
                <Text selectable style={[styles.rowText, styles.mono, { color: colors.text }]}>
                  {data.hash.value}
                </Text>
                {copyButton(data.hash.value)}
              </View>
            </View>
          )}
          {data.hash?.explorerUrl ? (
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => void Linking.openURL(data.hash!.explorerUrl!).catch(() => undefined)}
              style={styles.link}
            >
              <Text style={[styles.toggleText, { color: colors.accent }]}>{copy.viewOnExplorer}</Text>
            </Pressable>
          ) : null}
          {data.raw ? (
            <View style={styles.raw}>
              <View style={styles.rawHead}>
                <Text style={[styles.rowText, { color: colors.muted }]}>{copy.rows.rawTx}</Text>
                {copyButton(data.raw)}
              </View>
              <ScrollView nestedScrollEnabled style={[styles.rawBox, { backgroundColor: colors.inputBg }]}>
                <Text selectable style={[styles.rawText, { color: colors.text }]}>
                  {data.raw}
                </Text>
              </ScrollView>
            </View>
          ) : null}
          {detailsAction ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              disabled={detailsAction.disabled}
              onPress={detailsAction.onPress}
              style={[styles.action, detailsAction.disabled && { opacity: 0.55 }]}
            >
              <Text style={[styles.toggleText, { color: colors.errorText }]}>{detailsAction.label}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  flow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  node: { flex: 1, minWidth: 0, alignItems: 'center', gap: 5 },
  avatar: { width: 44, height: 44, marginBottom: 2 },
  logo: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  glyph: { borderWidth: 1 },
  logoSmall: { width: 20, height: 20, borderRadius: 10 },
  initial: { fontSize: 18, fontWeight: '700' },
  initialSmall: { fontSize: 11 },
  chainInline: { width: 16, height: 16, borderRadius: 8 },
  explorer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chain: { position: 'absolute', right: -3, bottom: -3, width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  amount: { fontSize: 15, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  min: { fontWeight: '400' },
  caption: { fontSize: 13, textAlign: 'center', maxWidth: '100%' },
  arrow: { flexDirection: 'row', alignItems: 'center', height: 44, minWidth: 40, maxWidth: 72, flexBasis: 56, flexShrink: 1 },
  lead: { fontSize: 14, lineHeight: 20, marginTop: -4 },
  message: { maxHeight: 180, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  destination: { gap: 2 },
  destinationLabel: { fontSize: 12 },
  messageText: { fontSize: 13, lineHeight: 19 },
  signIn: { alignItems: 'center', gap: 10, paddingVertical: 16, paddingHorizontal: 12, borderRadius: 10 },
  signInBody: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  assurances: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 16, rowGap: 6 },
  assurance: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  assuranceText: { fontSize: 13 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 24 },
  fee: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  feeText: { fontSize: 13, flexShrink: 1 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  toggleText: { fontSize: 13, fontWeight: '500' },
  details: { gap: 10, paddingTop: 10, borderTopWidth: 1 },
  why: { gap: 3 },
  whyTitle: { fontSize: 13, fontWeight: '600' },
  whyBody: { fontSize: 13, lineHeight: 18 },
  action: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { fontSize: 13, minWidth: 88 },
  rowValue: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'flex-start', gap: 6 },
  rowText: { fontSize: 13, flexShrink: 1, textAlign: 'right' },
  mono: { fontFamily: MONO, fontSize: 12 },
  copyLabel: { fontSize: 12, fontWeight: '600' },
  link: { alignSelf: 'flex-end' },
  raw: { gap: 5 },
  rawHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rawBox: { maxHeight: 120, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 },
  rawText: { fontFamily: MONO, fontSize: 11 },
});

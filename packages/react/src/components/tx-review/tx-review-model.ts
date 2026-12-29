import { EVM_CHAINS } from '@pollar/core';
import { fromBaseUnits, readStellarTransaction, type TxBuildContent, type WalletChain } from '@pollar/core';
import type { TxReviewCopy } from './tx-review-copy';

/** One end of the flow: a wallet, an account or a contract, and what it sends or gets. */
export interface TxParty {
  chain?: WalletChain;
  asset?: string;
  /**
   * What the asset is on its chain: `native`, a Stellar issuer, a Solana mint, an EVM contract. Its logo is picked
   * by this and the chain, never by the code, which any issuer can reuse.
   */
  assetId?: string;
  amount?: string;
  /** The amount is a floor: a swap delivers at least it. */
  minimum?: boolean;
  /** The amount is a ceiling: an approve allows up to it, for this step and later ones. */
  maximum?: boolean;
  address?: string;
  label?: string;
  /** One of the user's own wallets. */
  self?: boolean;
}

export interface TxDetailRow {
  label: string;
  value: string;
  /** What the copy button copies; the row has none when absent. */
  copyValue?: string;
  /** Opens this page: the value is a link (an explorer on another chain). */
  href?: string;
  mono?: boolean;
}

export interface TxReviewData {
  /** The action in plain words: what a user without crypto background reads first. */
  title: string;
  kind:
    | 'send'
    | 'bridge'
    | 'approve'
    | 'swap'
    | 'payment'
    | 'create_account'
    | 'activate_wallet'
    | 'add_asset'
    | 'deposit'
    | 'withdraw'
    | 'sign_in'
    | 'other';
  /** One line under the title that says what the action is for, when the title alone does not. */
  lead?: string;
  /** A text the wallet signs as it is, shown whole: the user reads it before confirming. */
  message?: string;
  from?: TxParty;
  to?: TxParty;
  /**
   * Who pays the network fee: after the signature, as the platform reported it;
   * before, only when the transaction itself makes the app pay (`appPaysFee`).
   */
  fee?: { sponsored: boolean; free?: boolean };
  rows: TxDetailRow[];
  raw?: string;
  hash?: { value: string; explorerUrl: string | null };
}

const CHAINS = new Set<WalletChain>(['STELLAR', 'SOLANA', 'HEDERA', ...EVM_CHAINS]);
const asChain = (value: unknown): WalletChain | undefined =>
  typeof value === 'string' && CHAINS.has(value as WalletChain) ? (value as WalletChain) : undefined;
const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : typeof value === 'number' ? String(value) : undefined;

/** The asset the action is about, for the logo next to its title; none when it moves no asset. */
export function headlineAsset(data: Pick<TxReviewData, 'from' | 'to'>): string | undefined {
  return data.from?.asset ?? data.to?.asset;
}

/** The end of the flow that {@link headlineAsset} comes from: its chain and identity pick that logo. */
export function headlineParty(data: Pick<TxReviewData, 'from' | 'to'>): TxParty | undefined {
  return data.from?.asset ? data.from : data.to?.asset ? data.to : undefined;
}

/**
 * A Stellar asset as a request or an envelope names it: the SDK's `{ type, code, issuer }`, or `XLM` and
 * `CODE:ISSUER` from sdk-api. Its identity is the issuer, `native` for XLM.
 */
function stellarAssetOf(value: unknown): { code: string; assetId: string } | null {
  if (typeof value === 'string') {
    if (value === 'XLM' || value === 'native') return { code: 'XLM', assetId: 'native' };
    const [code, issuer, ...rest] = value.split(':');
    return code && issuer && rest.length === 0 ? { code, assetId: issuer } : null;
  }
  if (!value || typeof value !== 'object') return null;
  const asset = value as { type?: unknown; code?: unknown; issuer?: unknown };
  if (asset.type === 'native') return { code: 'XLM', assetId: 'native' };
  return typeof asset.code === 'string' && typeof asset.issuer === 'string'
    ? { code: asset.code, assetId: asset.issuer }
    : null;
}

/**
 * A Stellar path payment as its build names it: the asset sold and the asset that arrives. Strict send fixes what
 * is sold and floors what arrives; strict receive fixes what arrives and caps what is sold. Its amounts are decimal.
 */
function stellarPathPayment(
  operation: string | undefined,
  details: Record<string, unknown>,
): { from: TxParty; to: TxParty; destination?: string; assetRows: TxDetailRow[] } | null {
  const strictSend = operation === 'path_payment_strict_send';
  if (!strictSend && operation !== 'path_payment_strict_receive') return null;
  const sold = stellarAssetOf(details.sendAsset);
  const bought = stellarAssetOf(details.destAsset);
  if (!sold || !bought) return null;
  const soldAmount = asString(strictSend ? details.sendAmount : details.sendMax);
  const boughtAmount = asString(strictSend ? details.destMin : details.destAmount);
  const destination = asString(details.destination);
  // The issuer is what tells an asset from another one with its code.
  const assetRows = [sold, bought]
    .filter((asset) => asset.assetId !== 'native')
    .map((asset): TxDetailRow => {
      const full = `${asset.code}:${asset.assetId}`;
      return { label: asset.code, value: full, copyValue: full, mono: true };
    });
  return {
    from: {
      chain: 'STELLAR',
      self: true,
      asset: sold.code,
      assetId: sold.assetId,
      ...(soldAmount ? { amount: soldAmount } : {}),
      ...(strictSend ? {} : { maximum: true }),
    },
    to: {
      chain: 'STELLAR',
      asset: bought.code,
      assetId: bought.assetId,
      ...(boughtAmount ? { amount: boughtAmount } : {}),
      ...(strictSend ? { minimum: true } : {}),
    },
    ...(destination ? { destination } : {}),
    assetRows,
  };
}

/** The identity of the token a request moves on its own chain: the issuer, mint or contract its details name. */
function assetIdOf(chain: WalletChain, details: Record<string, unknown>): string | undefined {
  if (chain === 'STELLAR') return (stellarAssetOf(details.asset) ?? stellarAssetOf(details.assetKey))?.assetId;
  for (const key of ['mint', 'token'] as const) {
    const value = details[key];
    if (typeof value === 'string' && value) return value;
    // The request states there is no token: the chain's own coin.
    if (value === null) return 'native';
  }
  return undefined;
}

export function shortAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 4)}...${address.slice(-4)}`;
}

/** A provider slug (`some_provider`) or a venue constant (`UNISWAP_V3`) as a name. */
function displayName(label: string): string {
  if (/[A-Z]/.test(label) && /[a-z]/.test(label)) return label;
  return label
    .toLowerCase()
    .split(/[_\s-]+/)
    .map((word) => (word ? word[0]!.toUpperCase() + word.slice(1) : word))
    .join(' ');
}

const withAsset = (party: TxParty | undefined) => [party?.amount, party?.asset].filter(Boolean).join(' ');

function partyRow(label: string, party: TxParty | undefined, copy: TxReviewCopy): TxDetailRow | null {
  if (!party?.address && !party?.label) return null;
  const chain = party.chain ? `${copy.chains[party.chain]} ` : '';
  const name = party.label ? `${displayName(party.label)} ` : '';
  return party.address
    ? { label, value: `${chain}${name}${party.address}`.trim(), copyValue: party.address, mono: true }
    : { label, value: `${chain}${name}`.trim() };
}

function titleOf(data: Pick<TxReviewData, 'kind' | 'from' | 'to'>, fallback: string, copy: TxReviewCopy): string {
  const { from, to } = data;
  switch (data.kind) {
    case 'send':
      return from?.amount ? copy.titles.send(withAsset(from)) : fallback;
    case 'bridge':
      return from?.amount && to?.chain ? copy.titles.bridge(withAsset(from), copy.chains[to.chain]) : fallback;
    case 'approve':
      return from?.amount
        ? from.maximum
          ? copy.titles.approveUpTo(withAsset(from))
          : copy.titles.approveAmount(withAsset(from))
        : from?.asset
          ? copy.titles.approveAll(from.asset)
          : fallback;
    case 'swap':
      return from?.asset && to?.asset ? copy.titles.swap(from.asset, to.asset) : fallback;
    case 'payment':
      return from?.amount && to?.label ? copy.titles.payment(withAsset(from), displayName(to.label)) : fallback;
    case 'create_account':
      return copy.titles.createAccount;
    case 'activate_wallet':
      return copy.titles.activateWallet;
    case 'add_asset':
      return to?.asset ? copy.titles.addAsset(to.asset) : fallback;
    case 'sign_in':
      return copy.titles.signIn;
    default:
      return fallback;
  }
}

function leadOf(data: Pick<TxReviewData, 'kind' | 'from'>, copy: TxReviewCopy): string | undefined {
  if (data.kind === 'activate_wallet') return copy.leads.activateWallet;
  if (data.kind === 'add_asset') return copy.leads.addAsset;
  if (data.kind === 'approve') return data.from?.maximum ? copy.leads.approveUpTo : copy.leads.approve;
  return undefined;
}

/** The ramp step's `details.flow` (sdk-api `RampStepFlow`), when the request carries a well-formed one. */
function rampFlow(details: Record<string, unknown>) {
  const flow = details.flow as
    | { kind?: unknown; from?: Record<string, unknown>; to?: Record<string, unknown>; via?: unknown }
    | undefined;
  if (!flow || typeof flow !== 'object' || !flow.from || !flow.to) return null;
  const kind = flow.kind;
  if (kind !== 'bridge' && kind !== 'approve' && kind !== 'swap' && kind !== 'payment') return null;
  const party = (p: Record<string, unknown>): TxParty => {
    const out: TxParty = {};
    const chain = asChain(p.chain);
    if (chain) out.chain = chain;
    for (const key of ['asset', 'amount', 'address', 'label'] as const) {
      const value = asString(p[key]);
      if (value) out[key] = value;
    }
    if (p.minimum === true) out.minimum = true;
    if (p.maximum === true) out.maximum = true;
    return out;
  };
  const from = { ...party(flow.from), self: true };
  // A bridge and a swap land back in the user's own wallets, unless the step names who receives.
  const to = { ...party(flow.to), self: (kind === 'bridge' || kind === 'swap') && !flow.to.label };
  return { kind: kind as 'bridge' | 'approve' | 'swap' | 'payment', from, to, via: asString(flow.via) };
}

/** A base-unit amount with `decimals` and `symbol` next to it, as the user reads it. */
function readableAmount(details: Record<string, unknown>): { amount: string; symbol: string } | null {
  const { amount, decimals, symbol } = details;
  if (typeof amount !== 'string' || typeof decimals !== 'number' || typeof symbol !== 'string') return null;
  try {
    return { amount: fromBaseUnits(amount, decimals), symbol };
  } catch {
    return null;
  }
}

export interface SigningRequestParts {
  chain: WalletChain;
  /** `mainnet` or `testnet`, shown next to the chain in the details. */
  network?: string | undefined;
  operation?: string | undefined;
  /** The server's one-line description of the request. */
  summary?: string | undefined;
  details?: Record<string, unknown> | undefined;
  /** The address that signs: the user's wallet on `chain`. */
  signWith?: string | undefined;
  raw?: string | undefined;
  hash?: { value: string; explorerUrl: string | null } | undefined;
  /** The title when the review has no words for the action: the operation's name. */
  fallbackTitle: string;
  /** Rows the caller adds at the end (a cosign request's expiry). */
  extraRows?: TxDetailRow[];
  /** The platform read the payload: its fee is charged to the app's wallet, so the app pays or nothing lands. */
  appPaysFee?: boolean | undefined;
}

/** What the review knows of an Earn opportunity: its name, asset and APY after fees. */
export interface EarnOpportunityLabel {
  name: string;
  asset?: string;
  apy?: number;
}

// Display only: a request names its opportunity by id, and the name and APY come from the list the app read last.
const earnOpportunities = new Map<string, EarnOpportunityLabel>();

/** Keeps the name, asset and APY of each opportunity, so an approval for one of them can name it. */
export function rememberEarnOpportunities(
  list: ReadonlyArray<{ id: string; name: string; apy?: number | null; asset?: { code?: string } }>,
): void {
  for (const o of list) {
    earnOpportunities.set(o.id, {
      name: o.name,
      ...(o.asset?.code ? { asset: o.asset.code } : {}),
      ...(typeof o.apy === 'number' ? { apy: o.apy } : {}),
    });
  }
}

export function earnOpportunityLabel(id: string | undefined): EarnOpportunityLabel | undefined {
  return id ? earnOpportunities.get(id) : undefined;
}

export interface EarnReviewParts {
  action: 'deposit' | 'withdraw';
  chain: WalletChain;
  /** `mainnet` or `testnet`, shown next to the chain in the details. */
  network?: string | undefined;
  /** Decimal amount of `asset`. */
  amount?: string | undefined;
  asset?: string | undefined;
  /** The asset's identity on `chain` (see `TxParty.assetId`). */
  assetId?: string | undefined;
  /** The opportunity's name; the review never shows the protocol behind it. */
  name?: string | undefined;
  /** APY after fees, as a percentage. */
  apy?: number | null | undefined;
  /** The user's wallet address on `chain`. */
  wallet?: string | undefined;
  /** Whether the app pays the network fee; unknown leaves the fee out rather than guess. */
  sponsored?: boolean | undefined;
  raw?: string | undefined;
  hash?: { value: string; explorerUrl: string | null } | undefined;
  extraRows?: TxDetailRow[];
}

/** An Earn deposit or withdrawal: the user's wallet and the opportunity, the asset moving between them. */
export function reviewForEarn(parts: EarnReviewParts, copy: TxReviewCopy): TxReviewData {
  const deposit = parts.action === 'deposit';
  const asset = parts.asset ? { asset: parts.asset, ...(parts.assetId ? { assetId: parts.assetId } : {}) } : {};
  const wallet: TxParty = { chain: parts.chain, self: true, ...asset, ...(parts.wallet ? { address: parts.wallet } : {}) };
  const opportunity: TxParty = { chain: parts.chain, label: parts.name ?? copy.earn.fallbackName, ...asset };
  const amount = parts.amount ? { amount: parts.amount } : {};
  const from = deposit ? { ...wallet, ...amount } : { ...opportunity, ...amount };
  const to = deposit ? opportunity : wallet;
  const moved = withAsset(from);

  const rows: TxDetailRow[] = [];
  if (parts.name) rows.push({ label: copy.rows.opportunity, value: parts.name });
  if (typeof parts.apy === 'number') rows.push({ label: copy.rows.apy, value: `${parts.apy.toFixed(2)}%` });
  if (parts.amount) rows.push({ label: copy.rows.amount, value: moved });
  rows.push({ label: copy.rows.network, value: [copy.chains[parts.chain], parts.network].filter(Boolean).join(' ') });
  const walletRow = partyRow(deposit ? copy.rows.from : copy.rows.to, wallet, copy);
  if (walletRow) rows.push(walletRow);
  if (parts.sponsored !== undefined)
    rows.push({ label: copy.rows.fee, value: parts.sponsored ? copy.rows.feeCovered : copy.rows.feeWallet });
  rows.push(...(parts.extraRows ?? []));

  const title = parts.name
    ? deposit
      ? copy.earn.depositInto(parts.name)
      : copy.earn.withdrawFrom(parts.name)
    : parts.amount
      ? deposit
        ? copy.earn.depositAmount(moved)
        : copy.earn.withdrawAmount(moved)
      : deposit
        ? copy.earn.deposit
        : copy.earn.withdraw;

  return {
    title,
    kind: deposit ? 'deposit' : 'withdraw',
    from,
    to,
    ...(parts.sponsored !== undefined ? { fee: { sponsored: parts.sponsored } } : {}),
    rows,
    ...(parts.raw ? { raw: parts.raw } : {}),
    ...(parts.hash ? { hash: parts.hash } : {}),
  };
}

/** What a finished Earn operation did, in one sentence: "Deposited 1 USDC into the USDC vault on Solana". */
export function earnOutcome(
  parts: Pick<EarnReviewParts, 'action' | 'chain' | 'amount' | 'asset' | 'name'>,
  copy: TxReviewCopy,
) {
  const moved = [parts.amount, parts.asset].filter(Boolean).join(' ');
  const chain = copy.chains[parts.chain];
  if (parts.action === 'deposit') {
    return parts.name ? copy.earn.deposited(moved, parts.name, chain) : copy.earn.depositedOn(moved, chain);
  }
  return parts.name ? copy.earn.withdrew(moved, parts.name, chain) : copy.earn.withdrewOn(moved, chain);
}

/** A cosign request or a confirmation prompt, as the review draws it. */
/**
 * A provider's sign-in (sdk-api `provider_sign_in`; `sep10` on requests opened
 * before it had that name). What it signs moves nothing, so it reads as proving
 * who the user is, not as a transaction.
 */
export function isSignIn(operation: string | undefined, details: Record<string, unknown>): boolean {
  return operation === 'provider_sign_in' || operation === 'sep10' || details.purpose === 'sign_in';
}

function reviewForSignIn(parts: SigningRequestParts, copy: TxReviewCopy): TxReviewData {
  const rows: TxDetailRow[] = [
    { label: copy.rows.network, value: [copy.chains[parts.chain], parts.network].filter(Boolean).join(' ') },
  ];
  if (parts.signWith) rows.push({ label: copy.yourWallet, value: shortAddress(parts.signWith), copyValue: parts.signWith });
  rows.push(...(parts.extraRows ?? []));
  return {
    kind: 'sign_in',
    title: copy.titles.signIn,
    rows,
    ...(parts.raw ? { raw: parts.raw } : {}),
    ...(parts.hash ? { hash: parts.hash } : {}),
  };
}

export function reviewFromRequest(parts: SigningRequestParts, copy: TxReviewCopy): TxReviewData {
  const details = parts.details ?? {};
  const earnAction = parts.operation === 'earn_deposit' ? 'deposit' : parts.operation === 'earn_withdraw' ? 'withdraw' : null;
  if (earnAction) {
    const known = earnOpportunityLabel(asString(details.opportunityId) ?? asString(details.opportunity));
    const feePayer = asString(details.feePayer);
    const sponsored =
      typeof details.sponsored === 'boolean'
        ? details.sponsored
        : feePayer && parts.signWith
          ? feePayer !== parts.signWith
          : parts.appPaysFee;
    return reviewForEarn(
      {
        action: earnAction,
        chain: parts.chain,
        network: parts.network,
        amount: asString(details.amount),
        asset: asString(details.assetCode) ?? known?.asset,
        assetId: assetIdOf(parts.chain, details),
        name: known?.name,
        apy: known?.apy,
        wallet: parts.signWith,
        sponsored,
        raw: parts.raw,
        hash: parts.hash,
        ...(parts.extraRows ? { extraRows: parts.extraRows } : {}),
      },
      copy,
    );
  }
  if (isSignIn(parts.operation, details)) return reviewForSignIn(parts, copy);
  const named = rampFlow(details);
  // The device holds a payment to the destination in `details`, not to the flow: a flow that names another
  // recipient is not drawn, and the checked fields are.
  const checkedTo = asString(details.destination);
  const flow =
    named && named.kind === 'payment' && checkedTo && named.to.address && named.to.address !== checkedTo ? null : named;
  const rows: TxDetailRow[] = [];
  let data: Pick<TxReviewData, 'kind' | 'from' | 'to'>;
  let via: string | undefined;
  // A swap's mints close its details, after the amounts they explain.
  let mintRows: TxDetailRow[] = [];

  if (flow) {
    // The flow names its assets by code. What leaves the wallet on this chain is the token the request itself
    // names; the other end has no identity here, so it draws no known logo.
    const flowAssetId = (flow.from.chain ?? parts.chain) === parts.chain ? assetIdOf(parts.chain, details) : undefined;
    data = { kind: flow.kind, from: flowAssetId ? { ...flow.from, assetId: flowAssetId } : flow.from, to: flow.to };
    via = flow.via;
  } else {
    const destination = asString(details.destination) ?? asString(details.to);
    const readable = readableAmount(details);
    const stellarAsset = parts.chain === 'STELLAR' ? stellarAssetOf(details.asset) : null;
    const asset =
      readable?.symbol ??
      asString(details.asset) ??
      stellarAsset?.code ??
      asString(details.assetCode) ??
      asString(details.symbol);
    const assetId = assetIdOf(parts.chain, details);
    const identity = assetId ? { assetId } : {};
    const amount = readable?.amount ?? asString(details.amount);
    const isTransfer = parts.operation === 'payment' || parts.operation === 'transfer';
    const code = asString(details.code) ?? asset?.split(':')[0];
    const inputMint = asString(details.inputMint);
    const outputMint = asString(details.outputMint);
    const pathPayment = parts.chain === 'STELLAR' ? stellarPathPayment(parts.operation, details) : null;
    if (pathPayment) {
      // A path payment to the wallet itself is a swap; to another account it delivers the bought asset there.
      const toSelf = !pathPayment.destination || pathPayment.destination === parts.signWith;
      data = {
        kind: 'swap',
        from: { ...pathPayment.from, ...(parts.signWith ? { address: parts.signWith } : {}) },
        to: toSelf ? { ...pathPayment.to, self: true } : { ...pathPayment.to, address: pathPayment.destination! },
      };
      via = asString(details.provider);
      mintRows = pathPayment.assetRows;
    } else if (parts.operation === 'swap' && inputMint && outputMint) {
      // A swap by mint: core adds each side's symbol and decimals when it knows the token.
      const side = (mint: string, prefix: 'input' | 'output', units: string | undefined) => {
        const symbol = asString(details[`${prefix}Symbol`]);
        const decimals = details[`${prefix}Decimals`];
        // Base units are not an amount to read: with no decimals for the token the side shows it without one.
        let amount: string | undefined;
        if (units && typeof decimals === 'number') {
          try {
            amount = fromBaseUnits(units, decimals);
          } catch {
            amount = undefined;
          }
        }
        return { asset: symbol ?? shortAddress(mint), assetId: mint, ...(amount ? { amount } : {}) };
      };
      const lands = asChain(details.destinationChain) ?? parts.chain;
      const received = side(outputMint, 'output', asString(details.minOut) ?? asString(details.outAmount));
      // A swap that delivers on another chain delivers that chain's token, which this mint does not name.
      data = {
        kind: 'swap',
        from: { chain: parts.chain, self: true, ...side(inputMint, 'input', asString(details.inAmount)) },
        to: {
          chain: lands,
          self: true,
          minimum: true,
          asset: received.asset,
          ...(lands === parts.chain ? { assetId: received.assetId } : {}),
          ...(received.amount ? { amount: received.amount } : {}),
        },
      };
      via = asString(details.provider);
      mintRows = [
        { label: data.from!.asset!, value: inputMint, copyValue: inputMint, mono: true },
        { label: data.to!.asset!, value: outputMint, copyValue: outputMint, mono: true },
      ];
    } else if (parts.operation === 'create_account' && (!destination || destination === parts.signWith)) {
      data = { kind: 'activate_wallet' };
    } else if (parts.operation === 'change_trust' && code) {
      data = { kind: 'add_asset', to: { chain: parts.chain, self: true, asset: code, ...identity } };
      if (asset) rows.push({ label: copy.rows.asset, value: asset });
    } else if (isTransfer && destination) {
      data = {
        kind: 'send',
        from: {
          chain: parts.chain,
          self: true,
          ...(asset ? { asset, ...identity } : {}),
          ...(amount ? { amount } : {}),
          ...(parts.signWith ? { address: parts.signWith } : {}),
        },
        to: { chain: parts.chain, address: destination },
      };
      // The SDK's own payment names its asset by code and issuer: the issuer is what tells it from a look-alike.
      if (stellarAsset && stellarAsset.assetId !== 'native' && typeof details.asset === 'object') {
        const full = `${stellarAsset.code}:${stellarAsset.assetId}`;
        rows.push({ label: copy.rows.asset, value: full, copyValue: full, mono: true });
      }
    } else if (parts.operation === 'create_account' && destination) {
      data = {
        kind: 'create_account',
        from: { chain: parts.chain, self: true, ...(parts.signWith ? { address: parts.signWith } : {}) },
        to: { chain: parts.chain, address: destination, label: copy.newAccount },
      };
    } else {
      data = { kind: 'other' };
      if (asset) rows.push({ label: copy.rows.asset, value: asset });
      if (amount) rows.push({ label: copy.rows.amount, value: amount });
    }
  }

  if (parts.summary) rows.unshift({ label: copy.rows.description, value: parts.summary });
  rows.push({
    label: copy.rows.network,
    value: [copy.chains[data.from?.chain ?? parts.chain], parts.network].filter(Boolean).join(' '),
  });
  const fromRow = partyRow(copy.rows.from, data.from ?? (parts.signWith ? { address: parts.signWith } : undefined), copy);
  if (fromRow) rows.push(fromRow);
  // What an approval names is the contract the permission goes to, not someone who receives.
  const toRow = partyRow(data.kind === 'approve' ? copy.rows.contract : copy.rows.to, data.to, copy);
  if (toRow) rows.push(toRow);
  if (data.kind !== 'other' && data.from?.amount)
    rows.push({
      label: data.kind === 'swap' && data.from.maximum ? copy.rows.sendMax : copy.rows.amount,
      value: withAsset(data.from),
    });
  if (data.kind === 'swap' && data.to?.amount)
    rows.push({ label: data.to.minimum ? copy.rows.receiveMin : copy.rows.amount, value: withAsset(data.to) });
  const baseUnits = asString(details.amountBaseUnits);
  if (baseUnits) rows.push({ label: copy.rows.amountBaseUnits, value: baseUnits, mono: true });
  // A memo is `{ type, value }` on a Stellar payment; an id or a hash says which it is, since it routes the funds.
  const memo = details.memo as { type?: unknown; value?: unknown } | undefined;
  const memoValue = asString(memo?.value);
  if (memoValue) {
    const memoType = asString(memo?.type);
    rows.push({
      label: copy.rows.memo,
      value: memoType && memoType !== 'text' ? `${memoValue} (${memoType})` : memoValue,
      copyValue: memoValue,
    });
  }
  if (via) rows.push({ label: copy.rows.via, value: displayName(via) });
  rows.push(...mintRows);
  const contract = asString(details.contractId);
  if (contract) rows.push({ label: copy.rows.contract, value: contract, copyValue: contract, mono: true });
  const method = asString(details.method);
  if (method) rows.push({ label: copy.rows.method, value: method, mono: true });
  // A cross-chain swap: where it delivers, the user's own wallet on that chain.
  const destinationChain = asChain(details.destinationChain);
  const destinationAddress = asString(details.destinationAddress);
  if (destinationChain && destinationChain !== parts.chain) {
    rows.push({
      label: copy.rows.deliversTo,
      value: [copy.chains[destinationChain], destinationAddress].filter(Boolean).join(' '),
      ...(destinationAddress ? { copyValue: destinationAddress, mono: true } : {}),
    });
  }
  // An atomic batch: every call it makes, by the contract it calls.
  if (Array.isArray(details.calls)) {
    details.calls.forEach((call, index) => {
      const target = asString((call as { to?: unknown } | null)?.to);
      if (target) rows.push({ label: copy.rows.call(index + 1), value: target, copyValue: target, mono: true });
    });
  }

  if (parts.appPaysFee) rows.push({ label: copy.rows.fee, value: copy.rows.feeCovered });
  rows.push(...(parts.extraRows ?? []));
  // The account's reserve and the fee both on the app: nothing at all comes out of the user's wallet.
  const free = data.kind === 'activate_wallet' || (data.kind === 'add_asset' && details.sponsored === true) ? true : undefined;
  const lead = leadOf(data, copy);

  return {
    ...data,
    title: titleOf(data, parts.fallbackTitle, copy),
    ...(lead ? { lead } : {}),
    ...(parts.appPaysFee ? { fee: free ? { sponsored: true, free } : { sponsored: true } } : {}),
    rows,
    ...(parts.raw ? { raw: parts.raw } : {}),
    ...(parts.hash ? { hash: parts.hash } : {}),
  };
}

/** `"1.5 USDC"` into its amount and asset. */
function splitAmount(text: string | undefined): { amount: string; asset?: string } | undefined {
  if (!text) return undefined;
  const [amount, ...rest] = text.trim().split(/\s+/);
  if (!amount) return undefined;
  return rest.length ? { amount, asset: rest.join(' ') } : { amount };
}

/** The build's English line labels the review has words for; any other stays as the server wrote it. */
function buildLabel(label: string, copy: TxReviewCopy): string {
  const known: Record<string, string> = {
    From: copy.rows.from,
    To: copy.rows.to,
    Amount: copy.rows.amount,
    Asset: copy.rows.asset,
    Contract: copy.rows.contract,
    Method: copy.rows.method,
    'Receive min': copy.rows.receiveMin,
  };
  return known[label] ?? label;
}

/**
 * The assets a built Stellar transaction moves, read from the envelope itself: what leaves and, for a swap, what
 * arrives. Empty for a build with no envelope, or one that moves more than one thing.
 */
function builtAssets(build: TxBuildContent): {
  sent?: { code: string; assetId: string };
  received?: { code: string; assetId: string };
} {
  if (!('unsignedXdr' in build) || !build.unsignedXdr) return {};
  try {
    const moving = readStellarTransaction(build.unsignedXdr).operations.filter((op) => op.asset !== undefined);
    const [only] = moving;
    if (!only || moving.length !== 1) return {};
    const sent = stellarAssetOf(only.asset);
    const received = stellarAssetOf(only.receiveAsset);
    return { ...(sent ? { sent } : {}), ...(received ? { received } : {}) };
  } catch {
    return {};
  }
}

/** The party with the identity of its asset, when the envelope moves the asset the summary names. */
function identified(party: TxParty, known: { code: string; assetId: string } | undefined): TxParty {
  return known && party.asset === known.code ? { ...party, assetId: known.assetId } : party;
}

/**
 * A transaction the client built, as the review draws it. The build answers
 * its summary as `Label: value` lines; the known labels become the flow, and
 * every line stays in the details: a known label in the user's language, the
 * value and any other label as the server wrote them.
 */
export function reviewFromBuild(
  build: TxBuildContent,
  copy: TxReviewCopy,
  fallbackTitle: string,
  hash?: { value: string; explorerUrl: string | null },
  /** Who paid the fee, from the sign or submit answer; undefined before signing. */
  sponsored?: boolean,
): TxReviewData {
  const lines = new Map<string, string>();
  for (const line of build.summary.lines) {
    const at = line.indexOf(': ');
    if (at > 0) lines.set(line.slice(0, at), line.slice(at + 2));
  }
  const chain: WalletChain = asChain((build as { chain?: unknown }).chain) ?? 'STELLAR';
  let data: Pick<TxReviewData, 'kind' | 'from' | 'to'> = { kind: 'other' };
  const assets = builtAssets(build);
  const from = lines.get('From') ?? lines.get('Funder');
  if (lines.has('Send') && lines.has('Receive min')) {
    const sent = splitAmount(lines.get('Send'));
    const received = splitAmount(lines.get('Receive min'));
    data = {
      kind: 'swap',
      from: identified({ chain, self: true, ...sent, ...(from ? { address: from } : {}) }, assets.sent),
      to: identified(
        { chain, minimum: true, ...received, ...(lines.get('To') ? { address: lines.get('To')! } : {}) },
        assets.received,
      ),
    };
  } else if (lines.has('To') && lines.has('Amount')) {
    data = {
      kind: 'send',
      from: identified(
        { chain, self: true, ...splitAmount(lines.get('Amount')), ...(from ? { address: from } : {}) },
        assets.sent,
      ),
      to: { chain, address: lines.get('To')! },
    };
  } else if (lines.has('New account')) {
    data = {
      kind: 'create_account',
      from: identified(
        { chain, self: true, ...splitAmount(lines.get('Starting balance')), ...(from ? { address: from } : {}) },
        assets.sent,
      ),
      to: { chain, address: lines.get('New account')!, label: copy.newAccount },
    };
  }

  const rows: TxDetailRow[] = [
    { label: copy.rows.network, value: `${copy.chains[chain]} ${build.summary.network}` },
    ...build.summary.lines.map((line): TxDetailRow => {
      const at = line.indexOf(': ');
      if (at <= 0) return { label: '', value: line };
      const value = line.slice(at + 2);
      const label = line.slice(0, at);
      const isAddress = /^[GCM][A-Z2-7]{55,68}$/.test(value) || /^0x[0-9a-fA-F]{40}$/.test(value);
      return { label: buildLabel(label, copy), value, ...(isAddress ? { copyValue: value, mono: true } : {}) };
    }),
    { label: copy.rows.fee, value: sponsored ? copy.rows.feeCovered : build.summary.fee },
  ];

  return {
    ...data,
    title: titleOf(data, build.summary.title || fallbackTitle, copy),
    rows,
    ...('unsignedXdr' in build && build.unsignedXdr ? { raw: build.unsignedXdr } : {}),
    ...(hash ? { hash } : {}),
    ...(sponsored !== undefined ? { fee: { sponsored } } : {}),
  };
}

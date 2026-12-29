import { type EvmChain, isEvmChain } from './evm-chains';
import { readStellarTransaction } from '../cosign/stellar-transaction';
import type { ConfirmationPolicy, ConfirmationRequest } from '../types';

/** The app's dashboard setting, as `GET /applications/config` sends it. */
export interface AppSignConfirmation {
  mode: 'PROMPT' | 'WINDOW' | 'AUTO';
  windowSeconds: number;
  maxUsd: string;
}

/** A USD price, named the way a payment names its asset (`GET /prices/usd`). */
export interface UsdPrice {
  chain: 'STELLAR' | 'SOLANA' | EvmChain;
  asset: string;
  decimals?: number;
  usd: string;
}

/** The dashboard setting as a policy; no setting (or none readable) asks for every signature. */
export function policyOfApp(app: AppSignConfirmation | null | undefined): ConfirmationPolicy {
  if (!app || app.mode === 'PROMPT') return 'prompt';
  if (app.mode === 'AUTO') return 'auto';
  const maxUsd = Number(app.maxUsd);
  if (!(app.windowSeconds > 0) || !(maxUsd > 0)) return 'prompt';
  return { window: { seconds: app.windowSeconds, maxUsd } };
}

const RANK = (p: ConfirmationPolicy) => (p === 'prompt' ? 2 : p === 'auto' ? 0 : 1);

/** The stricter of two policies; between two windows, the shorter time and the lower total. */
export function stricterPolicy(a: ConfirmationPolicy, b: ConfirmationPolicy): ConfirmationPolicy {
  if (typeof a === 'object' && typeof b === 'object') {
    return {
      window: { seconds: Math.min(a.window.seconds, b.window.seconds), maxUsd: Math.min(a.window.maxUsd, b.window.maxUsd) },
    };
  }
  return RANK(a) >= RANK(b) ? a : b;
}

/**
 * The policy a signature runs under: the dashboard's when the app's code sets
 * none, the stricter of the two when it does.
 */
export function effectivePolicy(
  fromCode: ConfirmationPolicy | undefined,
  fromApp: AppSignConfirmation | null | undefined,
): ConfirmationPolicy {
  const app = policyOfApp(fromApp);
  return fromCode === undefined ? app : stricterPolicy(fromCode, app);
}

function priceOf(prices: readonly UsdPrice[], chain: UsdPrice['chain'], asset: string): UsdPrice | undefined {
  // An EVM address reads the same in either case; a Stellar issuer and a Solana mint do not.
  if (isEvmChain(chain)) return prices.find((p) => p.chain === chain && p.asset.toLowerCase() === asset.toLowerCase());
  return prices.find((p) => p.chain === chain && p.asset === asset);
}

const OP_PAYMENT = 1;
const STROOPS_PER_UNIT = 10_000_000;

/**
 * What a Stellar transaction the client built pays, read from the envelope itself: its one operation, a payment.
 * Null for anything else, a second operation included, since nothing then says the payment is all it does.
 */
function builtPaymentUsd(unsignedXdr: string, prices: readonly UsdPrice[]): number | null {
  try {
    const { operations, complete } = readStellarTransaction(unsignedXdr);
    const [payment] = operations;
    if (!complete || operations.length !== 1 || payment?.type !== OP_PAYMENT) return null;
    if (payment.asset === undefined || payment.amount === undefined || payment.amount < 0n) return null;
    const price = priceOf(prices, 'STELLAR', payment.asset === 'XLM' ? 'native' : payment.asset);
    return price ? (Number(payment.amount) / STROOPS_PER_UNIT) * Number(price.usd) : null;
  } catch {
    return null;
  }
}

/**
 * What a signature moves, in USD, or null when it cannot be read: only a
 * payment the SDK builds itself names its asset and amount (for an external
 * Stellar wallet, the built envelope it is about to sign, read here), and so does an
 * auth entry for a token transfer whose contract is a priced Stellar asset
 * (`details.assetKey`), and a card funding, which is in USDC. A Solana program call whose simulation shows the
 * wallet giving nothing (`details.walletChanges` with no loss) moves 0. Anything
 * else (a raw transaction, a swap, a contract call) is null and always asks.
 */
export function usdValueOf(
  request: Pick<ConfirmationRequest, 'kind' | 'network' | 'operation' | 'details' | 'unsignedXdr' | 'buildData'>,
  prices: readonly UsdPrice[],
): number | null {
  if (request.operation === 'program_call') {
    const changes = request.details?.walletChanges;
    if (!Array.isArray(changes)) return null;
    const gives = changes.some(
      (c) => typeof (c as { change?: unknown }).change !== 'string' || (c as { change: string }).change.startsWith('-'),
    );
    return gives ? null : 0;
  }
  if (request.kind === 'sign_auth_entry' && request.operation === 'transfer' && request.details) {
    const { amount, assetKey } = request.details as { amount?: unknown; assetKey?: unknown };
    if (typeof amount !== 'string' || !/^\d+(\.\d+)?$/.test(amount) || typeof assetKey !== 'string') return null;
    const price = priceOf(prices, 'STELLAR', assetKey);
    return price ? Number(amount) * Number(price.usd) : null;
  }
  // A card is funded in USDC, taken at one dollar each.
  if (request.operation === 'fund_card') {
    const amount = request.details?.amount;
    return typeof amount === 'string' && /^\d+(\.\d+)?$/.test(amount) ? Number(amount) : null;
  }
  if (request.kind === 'sign_and_send' && request.network === 'STELLAR' && request.buildData && request.unsignedXdr) {
    return builtPaymentUsd(request.unsignedXdr, prices);
  }
  if (request.kind !== 'build_sign_submit' || request.operation !== 'payment' || !request.details) return null;
  const { amount, asset, mint } = request.details as { amount?: unknown; asset?: unknown; mint?: unknown };
  if (typeof amount !== 'string' || !/^\d+(\.\d+)?$/.test(amount)) return null;

  if (request.network === 'STELLAR') {
    const a = asset as { type?: string; code?: string; issuer?: string } | undefined;
    const key = a?.type === 'native' ? 'native' : a?.code && a.issuer ? `${a.code}:${a.issuer}` : null;
    const price = key ? priceOf(prices, 'STELLAR', key) : undefined;
    return price ? Number(amount) * Number(price.usd) : null;
  }

  if (!/^\d+$/.test(amount)) return null;
  // No USD price is published for Hedera assets, so a Hedera payment always asks.
  if (request.network === 'HEDERA') return null;
  const price = priceOf(prices, request.network, typeof mint === 'string' && mint ? mint : 'native');
  if (!price || price.decimals === undefined) return null;
  return (Number(amount) / 10 ** price.decimals) * Number(price.usd);
}

/**
 * The window a confirmed signature opens: until it closes, signatures whose
 * USD values add up to at most the policy's total sign without asking.
 */
export class ConfirmationWindow {
  private openedAt: number | null = null;
  private spentUsd = 0;

  isOpen(seconds: number, now: number): boolean {
    return this.openedAt !== null && now - this.openedAt < seconds * 1000;
  }

  /** Counts a signature against the open window; false when it does not fit (or its value is unknown). */
  take(usd: number | null, maxUsd: number): boolean {
    if (usd === null || !Number.isFinite(usd) || usd < 0 || this.spentUsd + usd > maxUsd) return false;
    this.spentUsd += usd;
    return true;
  }

  open(now: number): void {
    this.openedAt = now;
    this.spentUsd = 0;
  }

  close(): void {
    this.openedAt = null;
    this.spentUsd = 0;
  }
}

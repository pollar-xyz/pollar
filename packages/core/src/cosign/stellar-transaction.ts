import type { CosignRequest } from '../types';
import { encodeStellarAddress, XdrReader } from './recognize';
import { transactionBodyOf } from './stellar-hash';

/**
 * What a Stellar transaction does, read from the envelope the device is asked
 * to sign, and whether that is what the request says it does. The hash alone
 * proves nothing here: the payload and its hash both come from sdk-api. Read
 * with the same reader as the setup recognizer, field by field and with no
 * Stellar library; a shape it does not know is "not read", never guessed.
 */

const OP_CREATE_ACCOUNT = 0;
const OP_PAYMENT = 1;
const OP_PATH_PAYMENT_STRICT_RECEIVE = 2;
const OP_SET_OPTIONS = 5;
const OP_CHANGE_TRUST = 6;
const OP_ACCOUNT_MERGE = 8;
const OP_MANAGE_DATA = 10;
const OP_PATH_PAYMENT_STRICT_SEND = 13;
const OP_BEGIN_SPONSORING = 16;
const OP_END_SPONSORING = 17;
const OP_INVOKE_HOST_FUNCTION = 24;

/** The operations that take value out of an account: the ones a request has to describe. */
const MOVES_VALUE = new Set([OP_CREATE_ACCOUNT, OP_PAYMENT, OP_PATH_PAYMENT_STRICT_RECEIVE, OP_PATH_PAYMENT_STRICT_SEND]);

const STROOPS_PER_UNIT = 10_000_000n;

export interface StellarOperation {
  type: number;
  /** The account that receives, as a G address: a payment, a path payment, a new account, a merge. */
  destination?: string;
  /** What is sent, as sdk-api labels it: `XLM` or `CODE:ISSUER`. */
  asset?: string;
  /** What is sent, in stroops (a path payment's send amount or its maximum). */
  amount?: bigint;
  /** A path payment: what the destination receives, labelled like `asset`. */
  receiveAsset?: string;
  /** `set_options` that changes who signs for the account: a signer, the master weight or a threshold. */
  changesSigners?: boolean;
}

export interface StellarTransactionRead {
  operations: StellarOperation[];
  /** False when the last operation is a contract call, whose body is not read. */
  complete: boolean;
}

function int64(r: XdrReader): bigint {
  const bytes = r.take(8);
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return BigInt.asIntN(64, value);
}

function assetLabel(r: XdrReader): string {
  const type = r.u32();
  if (type === 0) return 'XLM';
  if (type !== 1 && type !== 2) throw new Error('xdr: unknown asset type');
  const raw = r.take(type === 1 ? 4 : 12);
  let code = '';
  for (const byte of raw) if (byte !== 0) code += String.fromCharCode(byte);
  return `${code}:${encodeStellarAddress('account', r.accountId())}`;
}

function preconditions(r: XdrReader): void {
  const cond = r.u32();
  if (cond === 0) return;
  if (cond === 1) return r.skip(16);
  if (cond !== 2) throw new Error('xdr: unknown preconditions');
  if (r.u32() === 1) r.skip(16); // time bounds
  if (r.u32() === 1) r.skip(8); // ledger bounds
  if (r.u32() === 1) r.skip(8); // minimum sequence number
  r.skip(8 + 4); // minimum sequence age and ledger gap
  const signers = r.u32();
  for (let i = 0; i < signers; i++) {
    const type = r.u32();
    if (type > 3) throw new Error('xdr: unknown signer key type');
    r.take(32);
    if (type === 3) r.opaque();
  }
}

function memo(r: XdrReader): void {
  const type = r.u32();
  if (type === 1) r.opaque();
  else if (type === 2) r.skip(8);
  else if (type === 3 || type === 4) r.take(32);
  else if (type !== 0) throw new Error('xdr: unknown memo type');
}

function setOptions(r: XdrReader): boolean {
  if (r.u32() === 1) r.accountId(); // inflation destination
  if (r.u32() === 1) r.u32(); // clear flags
  if (r.u32() === 1) r.u32(); // set flags
  let changesSigners = false;
  // Master weight, then the low, medium and high thresholds.
  for (let i = 0; i < 4; i++) {
    if (r.u32() === 1) {
      r.u32();
      changesSigners = true;
    }
  }
  if (r.u32() === 1) r.opaque(); // home domain
  if (r.u32() === 1) {
    const type = r.u32();
    if (type > 3) throw new Error('xdr: unknown signer key type');
    r.take(32);
    if (type === 3) r.opaque();
    r.u32(); // weight
    changesSigners = true;
  }
  return changesSigners;
}

/** Reads a v1 envelope's operations; throws on an operation type or a shape this reader does not know. */
export function readStellarTransaction(envelopeXdrBase64: string): StellarTransactionRead {
  const r = new XdrReader(transactionBodyOf(envelopeXdrBase64));
  r.muxedAccount();
  r.u32(); // fee
  r.skip(8); // sequence number
  preconditions(r);
  memo(r);

  const count = r.u32();
  if (count === 0 || count > 100) throw new Error('xdr: bad operation count');
  const operations: StellarOperation[] = [];
  for (let i = 0; i < count; i++) {
    if (r.u32() === 1) r.muxedAccount();
    const type = r.u32();
    if (type === OP_CREATE_ACCOUNT) {
      const destination = encodeStellarAddress('account', r.accountId());
      operations.push({ type, destination, asset: 'XLM', amount: int64(r) });
    } else if (type === OP_PAYMENT) {
      const destination = encodeStellarAddress('account', r.muxedAccount());
      const asset = assetLabel(r);
      operations.push({ type, destination, asset, amount: int64(r) });
    } else if (type === OP_PATH_PAYMENT_STRICT_RECEIVE || type === OP_PATH_PAYMENT_STRICT_SEND) {
      const asset = assetLabel(r);
      const amount = int64(r);
      const destination = encodeStellarAddress('account', r.muxedAccount());
      const receiveAsset = assetLabel(r);
      r.skip(8);
      const hops = r.u32();
      if (hops > 5) throw new Error('xdr: path too long');
      for (let hop = 0; hop < hops; hop++) assetLabel(r);
      operations.push({ type, destination, asset, amount, receiveAsset });
    } else if (type === OP_SET_OPTIONS) {
      operations.push({ type, changesSigners: setOptions(r) });
    } else if (type === OP_CHANGE_TRUST) {
      const line = r.u32();
      if (line === 1 || line === 2) {
        r.take(line === 1 ? 4 : 12);
        r.accountId();
      } else if (line !== 0) throw new Error('xdr: unsupported change_trust asset');
      r.skip(8);
      operations.push({ type });
    } else if (type === OP_ACCOUNT_MERGE) {
      operations.push({ type, destination: encodeStellarAddress('account', r.muxedAccount()) });
    } else if (type === OP_MANAGE_DATA) {
      r.opaque();
      if (r.u32() === 1) r.opaque();
      operations.push({ type });
    } else if (type === OP_BEGIN_SPONSORING) {
      r.accountId();
      operations.push({ type });
    } else if (type === OP_END_SPONSORING) {
      operations.push({ type });
    } else if (type === OP_INVOKE_HOST_FUNCTION && i === count - 1) {
      // A contract call is the last operation of its transaction; its body is left unread.
      operations.push({ type });
      return { operations, complete: false };
    } else {
      throw new Error(`xdr: operation type ${type} is not read`);
    }
  }
  return { operations, complete: true };
}

/** A decimal amount as stroops; null when it is not one. */
function stroopsOf(value: unknown): bigint | null {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,7})?$/.test(value)) return null;
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * STROOPS_PER_UNIT + BigInt(fraction.padEnd(7, '0'));
}

export type StellarTransactionCheck =
  /** `exact`: every operation was read and the request describes all of what moves. */
  { ok: true; exact: boolean } | { ok: false; reason: string };

/**
 * Whether a Stellar transaction is the one its request describes. Refused: an
 * account merge or a change of signers the request does not name, and a payment
 * or a new account whose destination, asset or amount is not the request's.
 * A transaction this reader cannot read whole, or one that moves more than the
 * request describes, is not refused (an app may hand its own transaction to
 * sign) but is not `exact`: nothing then says the summary is all of it.
 */
export function checkStellarTransaction(
  request: Pick<CosignRequest, 'unsignedPayload' | 'operation' | 'details'>,
): StellarTransactionCheck {
  let read: StellarTransactionRead;
  try {
    read = readStellarTransaction(request.unsignedPayload);
  } catch {
    return { ok: true, exact: false };
  }
  const { operations } = read;
  // sdk-api labels an operation it has no summary for by its type's own name.
  if (request.operation !== 'accountMerge' && operations.some((op) => op.type === OP_ACCOUNT_MERGE)) {
    return { ok: false, reason: 'the transaction merges the account into another' };
  }
  const namesSigners = request.operation === 'set_options' || request.operation === 'setOptions';
  if (!namesSigners && operations.some((op) => op.changesSigners)) {
    return { ok: false, reason: 'the transaction changes who signs for the account, which the request does not say' };
  }

  const details = (request.details ?? {}) as Record<string, unknown>;
  const moving = operations.filter((op) => MOVES_VALUE.has(op.type));
  const destination = typeof details.destination === 'string' ? details.destination : null;

  if (request.operation === 'payment' && destination) {
    const amount = stroopsOf(details.amount);
    const described = operations.find(
      (op) =>
        op.type === OP_PAYMENT &&
        op.destination === destination &&
        (amount === null || op.amount === amount) &&
        (typeof details.asset !== 'string' || op.asset === details.asset),
    );
    if (!described) return { ok: false, reason: 'the transaction is not the payment the request describes' };
    return { ok: true, exact: read.complete && moving.length === 1 };
  }

  if (request.operation === 'create_account' && destination) {
    const described = operations.find((op) => op.type === OP_CREATE_ACCOUNT && op.destination === destination);
    if (!described) return { ok: false, reason: 'the transaction does not create the account the request describes' };
    return { ok: true, exact: read.complete && moving.length === 1 };
  }

  if (request.operation === 'path_payment_strict_send' && destination) {
    const amount = stroopsOf(details.sendAmount);
    const described = operations.find(
      (op) =>
        op.type === OP_PATH_PAYMENT_STRICT_SEND &&
        op.destination === destination &&
        (amount === null || op.amount === amount) &&
        (typeof details.sendAsset !== 'string' || op.asset === details.sendAsset),
    );
    if (!described) return { ok: false, reason: 'the transaction is not the swap the request describes' };
    return { ok: true, exact: read.complete && moving.length === 1 };
  }

  // Anything else is described by its summary alone: exact only when it moves nothing.
  return { ok: true, exact: read.complete && moving.length === 0 };
}

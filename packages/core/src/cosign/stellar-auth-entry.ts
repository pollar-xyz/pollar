import { sha256 } from '../lib/sha256';
import { stellarAccountBytes } from './recognize';
import { base64ToBytes, networkIdOf } from './stellar-hash';

/**
 * The hash a Stellar account signs to authorize a Soroban call
 * (`SorobanAuthorizationEntry`), computed from the entry without a full XDR
 * parser: sha256 of the authorization preimage, which is the network id, the
 * credentials' nonce and expiration, and the root invocation exactly as the
 * entry carries it. ADDRESS credentials sign ENVELOPE_TYPE_SOROBAN_AUTHORIZATION;
 * CAP-71 ADDRESS_V2 credentials, the same fields, sign
 * ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS, which also carries the
 * address between the expiration and the invocation.
 *
 * Read field by field, and only the shape a co-signed account signs: address
 * credentials for that same ed25519 account, not yet signed. Anything else is
 * refused rather than hashed.
 */

const SOROBAN_CREDENTIALS_ADDRESS = 1;
const SOROBAN_CREDENTIALS_ADDRESS_V2 = 2;
const SC_ADDRESS_TYPE_ACCOUNT = 0;
const PUBLIC_KEY_TYPE_ED25519 = 0;
const SCV_VOID = 1;
const ENVELOPE_TYPE_SOROBAN_AUTHORIZATION = 9;
const ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS = 10;

function readUint32(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) throw new Error('auth entry: unexpected end');
  return ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0;
}

/** Where `signatureExpirationLedger` sits in an entry with account credentials: after the type, the address and the nonce. */
const EXPIRATION_OFFSET = 4 + 8 + 32 + 8;

/**
 * Why the entry a request asks to sign is not the one the caller asked for, or
 * null when it is. sdk-api sets the expiration and nothing else, so every other
 * byte has to be the caller's: the account, the nonce and the whole invocation.
 */
export function authEntryMismatch(requested: string, asked: string, validUntilLedger: number): string | null {
  let a: Uint8Array;
  let b: Uint8Array;
  try {
    a = base64ToBytes(requested);
    b = base64ToBytes(asked);
  } catch {
    return 'the entry is not base64';
  }
  if (a.length !== b.length || a.length < EXPIRATION_OFFSET + 4) return 'the entry to sign is not the entry that was asked for';
  if (readUint32(a, EXPIRATION_OFFSET) !== validUntilLedger)
    return 'the entry expires at another ledger than the one asked for';
  for (let i = 0; i < a.length; i++) {
    if (i >= EXPIRATION_OFFSET && i < EXPIRATION_OFFSET + 4) continue;
    if (a[i] !== b[i]) return 'the entry to sign is not the entry that was asked for';
  }
  return null;
}

/** Hex of the 32-byte hash `account` signs for this unsigned entry on this network. */
export async function stellarAuthEntryHashHex(entryXdrBase64: string, passphrase: string, account: string): Promise<string> {
  const entry = base64ToBytes(entryXdrBase64);
  let offset = 0;
  const credentials = readUint32(entry, offset);
  if (credentials !== SOROBAN_CREDENTIALS_ADDRESS && credentials !== SOROBAN_CREDENTIALS_ADDRESS_V2) {
    throw new Error('only address credentials can be co-signed');
  }
  offset += 4;
  if (readUint32(entry, offset) !== SC_ADDRESS_TYPE_ACCOUNT || readUint32(entry, offset + 4) !== PUBLIC_KEY_TYPE_ED25519) {
    throw new Error('the entry does not authorize a Stellar account');
  }
  offset += 8;
  const expected = stellarAccountBytes(account);
  const authorized = entry.subarray(offset, offset + 32);
  if (!expected || authorized.length !== 32 || authorized.some((b, i) => b !== expected[i])) {
    throw new Error('the entry authorizes another account');
  }
  offset += 32;
  // int64 nonce, then uint32 signatureExpirationLedger: copied into the preimage as they are.
  const nonceAndExpiration = entry.subarray(offset, offset + 12);
  if (nonceAndExpiration.length !== 12) throw new Error('auth entry: unexpected end');
  offset += 12;
  if (readUint32(entry, offset) !== SCV_VOID) throw new Error('the entry already carries a signature');
  offset += 4;
  // The root invocation ends the entry; the preimage carries the same bytes.
  const invocation = entry.subarray(offset);
  if (invocation.length === 0) throw new Error('auth entry: no invocation');

  const networkId = await networkIdOf(passphrase);
  // The ScAddress as the entry carries it: account type, key type, 32 bytes.
  const address = credentials === SOROBAN_CREDENTIALS_ADDRESS_V2 ? entry.subarray(4, 44) : new Uint8Array(0);
  const preimage = new Uint8Array(4 + 32 + 12 + address.length + invocation.length);
  const envelopeType =
    credentials === SOROBAN_CREDENTIALS_ADDRESS_V2
      ? ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS
      : ENVELOPE_TYPE_SOROBAN_AUTHORIZATION;
  preimage.set([0, 0, 0, envelopeType], 0);
  preimage.set(networkId, 4);
  preimage.set(nonceAndExpiration, 36);
  preimage.set(address, 48);
  preimage.set(invocation, 48 + address.length);
  const digest = await sha256(preimage);
  let hex = '';
  for (const b of digest) hex += b.toString(16).padStart(2, '0');
  return hex;
}

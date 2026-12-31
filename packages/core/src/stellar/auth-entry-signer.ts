import { ed25519 } from '@noble/curves/ed25519';
import { stellarAccountBytes } from '../cosign/recognize';
import { base64urlEncode } from '../lib/base64url';
import { sha256 } from '../lib/sha256';
import { base64ToBytes, networkIdOf } from '../cosign/stellar-hash';
import type { SignAuthEntryOutcome } from '../types';

/**
 * A SEP-43 `signAuthEntry` over the user's Pollar wallet: what stellar-sdk's
 * contract client and x402's `ExactStellarScheme` sign Soroban auth with.
 *
 * The two speak different dialects. stellar-sdk hands the signer the entry's
 * `HashIdPreimage` and wants the raw ed25519 signature back; Pollar signs the
 * whole `SorobanAuthorizationEntry`, because the backend checks its invocation
 * tree against the app's allowlist and a hash shows it nothing. The preimage
 * carries everything the entry does but the signer's address, so the entry is
 * rebuilt from it byte for byte, signed, and the signature read back out.
 * A caller that hands an entry directly gets the signed entry back.
 *
 * The XDR is read and written here without a parser library, the same way the
 * co-sign hashes are: only the shapes below, anything else refused.
 */

export interface Sep43AuthEntrySigner {
  /** The wallet's Stellar address; read when the signer is used, so a login after creating it counts. */
  readonly address: string;
  signAuthEntry(
    authEntry: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ signedAuthEntry: string; signerAddress: string }>;
}

export interface AuthEntrySignerOptions {
  /**
   * Where a directly handed entry's signature expires: an absolute ledger. A
   * preimage needs none, since its expiration is part of what is signed.
   */
  validUntilLedger?: () => Promise<number> | number;
}

export interface AuthEntrySignerDeps {
  address: () => string | undefined;
  networkPassphrase: () => string;
  sign: (entryXdr: string, options: { validUntilLedger: number }) => Promise<SignAuthEntryOutcome>;
  /**
   * For a wallet that signs by itself (a browser extension): SEP-43 gives such a wallet the preimage, and it answers
   * the signature alone, in `signedAuthEntry`. `entryXdr` is the entry the preimage binds, for what is shown to the
   * user. Answers null when the wallet is not one of those, and `sign` takes the entry.
   */
  signPreimage?: (preimageXdr: string, entryXdr: string) => Promise<SignAuthEntryOutcome | null>;
}

const ENVELOPE_TYPE_SOROBAN_AUTHORIZATION = 9;
const ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS = 10;
const SOROBAN_CREDENTIALS_ADDRESS = 1;
// CAP-71: the same fields as ADDRESS, signed over the preimage that carries the address.
const SOROBAN_CREDENTIALS_ADDRESS_V2 = 2;
const SC_ADDRESS_TYPE_ACCOUNT = 0;
const PUBLIC_KEY_TYPE_ED25519 = 0;
const SCV_VOID = 1;
const SCV_BYTES = 13;
const SCV_SYMBOL = 15;
const SCV_VEC = 16;
const SCV_MAP = 17;

function u32(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) throw new Error('auth entry: unexpected end');
  return ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0;
}

function u32Bytes(value: number): Uint8Array {
  return Uint8Array.of((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** Standard padded base64, the encoding XDR and SEP-43 travel in. */
function bytesToBase64(bytes: Uint8Array): string {
  const b64 = base64urlEncode(bytes).replace(/-/g, '+').replace(/_/g, '/');
  return b64 + '='.repeat((4 - (b64.length % 4)) % 4);
}

/**
 * Whether the payload is a Soroban authorization preimage rather than an entry:
 * ENVELOPE_TYPE_SOROBAN_AUTHORIZATION for ADDRESS credentials, or the CAP-71
 * ..._WITH_ADDRESS one stellar-sdk builds for ADDRESS_V2.
 */
export function isAuthPreimage(payloadBase64: string): boolean {
  const bytes = base64ToBytes(payloadBase64);
  // An entry starts with its credentials type (0 to 3), never 9 or 10.
  const type = bytes.length > 48 ? u32(bytes, 0) : -1;
  return type === ENVELOPE_TYPE_SOROBAN_AUTHORIZATION || type === ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS;
}

/**
 * The unsigned address-credentials entry a preimage describes, for `account`,
 * with the network id it was built for and the expiration it binds. A
 * ..._WITH_ADDRESS preimage gives an ADDRESS_V2 entry, and the address it
 * carries must be `account`.
 */
export function entryFromAuthPreimage(
  preimageBase64: string,
  account: string,
): { entryXdr: string; networkId: Uint8Array; validUntilLedger: number } {
  const preimage = base64ToBytes(preimageBase64);
  const type = preimage.length > 48 ? u32(preimage, 0) : -1;
  const withAddress = type === ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS;
  if (type !== ENVELOPE_TYPE_SOROBAN_AUTHORIZATION && !withAddress) {
    throw new Error('not a Soroban authorization preimage');
  }
  const accountBytes = stellarAccountBytes(account);
  if (!accountBytes) throw new Error(`${account} is not a Stellar account address`);
  const networkId = preimage.subarray(4, 36);
  // int64 nonce + uint32 signatureExpirationLedger, then (V2) the address, then the invocation to the end.
  const nonceAndExpiration = preimage.subarray(36, 48);
  let invocation = preimage.subarray(48);
  if (withAddress) {
    if (
      preimage.length <= 88 ||
      u32(preimage, 48) !== SC_ADDRESS_TYPE_ACCOUNT ||
      u32(preimage, 52) !== PUBLIC_KEY_TYPE_ED25519 ||
      !sameBytes(preimage.subarray(56, 88), accountBytes)
    ) {
      throw new Error(`the auth entry authorizes another address than ${account}`);
    }
    invocation = preimage.subarray(88);
  }
  const entry = concat(
    u32Bytes(withAddress ? SOROBAN_CREDENTIALS_ADDRESS_V2 : SOROBAN_CREDENTIALS_ADDRESS),
    u32Bytes(SC_ADDRESS_TYPE_ACCOUNT),
    u32Bytes(PUBLIC_KEY_TYPE_ED25519),
    accountBytes,
    nonceAndExpiration,
    u32Bytes(SCV_VOID),
    invocation,
  );
  return { entryXdr: bytesToBase64(entry), networkId, validUntilLedger: u32(preimage, 44) };
}

/** A symbol ScVal on the wire: type, length, bytes, padding to 4. */
function readSymbol(bytes: Uint8Array, offset: number): { value: string; next: number } {
  if (u32(bytes, offset) !== SCV_SYMBOL) throw new Error('auth entry: expected a symbol');
  const n = u32(bytes, offset + 4);
  const start = offset + 8;
  if (start + n > bytes.length) throw new Error('auth entry: unexpected end');
  return { value: new TextDecoder().decode(bytes.subarray(start, start + n)), next: start + n + ((4 - (n % 4)) % 4) };
}

/** A bytes ScVal on the wire: type, length, bytes, padding to 4. */
function readBytes(bytes: Uint8Array, offset: number): { value: Uint8Array; next: number } {
  if (u32(bytes, offset) !== SCV_BYTES) throw new Error('auth entry: expected bytes');
  const n = u32(bytes, offset + 4);
  const start = offset + 8;
  if (start + n > bytes.length) throw new Error('auth entry: unexpected end');
  return { value: bytes.subarray(start, start + n), next: start + n + ((4 - (n % 4)) % 4) };
}

/**
 * The ed25519 signature out of a signed address-credentials entry, the key
 * that made it and the expiration it signed: the signature is a one-element
 * vec holding the map `{ public_key: bytes(32), signature: bytes(64) }`, the
 * shape stellar-sdk's `authorizeEntry` writes.
 */
export function signatureOfSignedEntry(signedEntryBase64: string): {
  signature: Uint8Array;
  publicKey: Uint8Array;
  validUntilLedger: number;
} {
  const entry = base64ToBytes(signedEntryBase64);
  const credentials = u32(entry, 0);
  if (credentials !== SOROBAN_CREDENTIALS_ADDRESS && credentials !== SOROBAN_CREDENTIALS_ADDRESS_V2) {
    throw new Error('the signed entry has no address credentials');
  }
  const addressType = u32(entry, 4);
  // Account: type + key type + 32 bytes. Contract: type + 32 bytes.
  let offset = addressType === SC_ADDRESS_TYPE_ACCOUNT ? 44 : 40;
  const validUntilLedger = u32(entry, offset + 8);
  offset += 12;
  if (u32(entry, offset) !== SCV_VEC || u32(entry, offset + 4) !== 1 || u32(entry, offset + 8) !== 1) {
    throw new Error('the signed entry does not carry one signature');
  }
  offset += 12;
  if (u32(entry, offset) !== SCV_MAP || u32(entry, offset + 4) !== 1) throw new Error('the signature is not a map');
  const count = u32(entry, offset + 8);
  offset += 12;
  let signature: Uint8Array | null = null;
  let publicKey: Uint8Array | null = null;
  for (let i = 0; i < count; i++) {
    const key = readSymbol(entry, offset);
    const val = readBytes(entry, key.next);
    if (key.value === 'signature') signature = val.value;
    if (key.value === 'public_key') publicKey = val.value;
    offset = val.next;
  }
  if (!signature || signature.length !== 64) throw new Error('the signed entry carries no ed25519 signature');
  if (!publicKey || publicKey.length !== 32) throw new Error('the signed entry names no ed25519 key');
  return { signature, publicKey, validUntilLedger };
}

function outcomeError(outcome: Exclude<SignAuthEntryOutcome, { status: 'signed' }>): Error {
  if (outcome.status === 'cosign_pending') {
    return new Error(`the co-signed wallet has not approved the auth entry yet (request ${outcome.request.id})`);
  }
  return new Error(`Pollar did not sign the auth entry: ${outcome.code ?? outcome.details ?? 'unknown error'}`);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * Refuses a signature that is not the account's over the preimage the caller handed in. The network refuses it
 * too, but only once the transaction is sent; here the caller learns it before building on it.
 */
async function assertSignsPreimage(signature: Uint8Array, preimageBase64: string, accountKey: Uint8Array): Promise<void> {
  const digest = await sha256(base64ToBytes(preimageBase64));
  // noble throws on bytes that are not a signature at all; that is a signature that does not verify.
  const verifies = () => {
    try {
      return ed25519.verify(signature, digest, accountKey);
    } catch {
      return false;
    }
  };
  if (signature.length !== 64 || !verifies()) {
    throw new Error("the signature returned is not this wallet's signature over the auth entry");
  }
}

/**
 * The SEP-43 `signAuthEntry` function `client.stellar.authEntrySigner()` returns, built over a wallet of the caller's
 * own (`deps`): it takes the authorization preimage a contract client hands out, checks it against `options`, and
 * answers the signature with the signer's address.
 */
export function createAuthEntrySigner(deps: AuthEntrySignerDeps, options: AuthEntrySignerOptions = {}): Sep43AuthEntrySigner {
  const address = () => {
    const a = deps.address();
    if (!a) throw new Error('no Pollar wallet is connected: log in before signing');
    return a;
  };
  return {
    get address() {
      return address();
    },
    async signAuthEntry(authEntry, opts) {
      const account = address();
      if (opts?.address && opts.address !== account) {
        throw new Error(`asked to sign for ${opts.address}, but the connected wallet is ${account}`);
      }
      const passphrase = deps.networkPassphrase();
      if (opts?.networkPassphrase && opts.networkPassphrase !== passphrase) {
        throw new Error("the auth entry is for another network than the client's");
      }

      if (isAuthPreimage(authEntry)) {
        const { entryXdr, networkId, validUntilLedger } = entryFromAuthPreimage(authEntry, account);
        if (!sameBytes(networkId, await networkIdOf(passphrase))) {
          throw new Error("the auth entry is for another network than the client's");
        }
        const accountKey = stellarAccountBytes(account);
        if (!accountKey) throw new Error(`${account} is not a Stellar account address`);
        const own = await deps.signPreimage?.(authEntry, entryXdr);
        if (own) {
          if (own.status !== 'signed') throw outcomeError(own);
          let signature: Uint8Array;
          try {
            signature = base64ToBytes(own.signedAuthEntry);
          } catch {
            signature = new Uint8Array(0);
          }
          await assertSignsPreimage(signature, authEntry, accountKey);
          return { signedAuthEntry: own.signedAuthEntry, signerAddress: account };
        }
        const outcome = await deps.sign(entryXdr, { validUntilLedger });
        if (outcome.status !== 'signed') throw outcomeError(outcome);
        const signed = signatureOfSignedEntry(outcome.signedAuthEntry);
        // The expiration is inside the hash the caller verifies: another one is a signature over something else.
        if (signed.validUntilLedger !== validUntilLedger) {
          throw new Error(`the entry was signed to expire at ledger ${signed.validUntilLedger}, not ${validUntilLedger}`);
        }
        // A wallet that moved out of Pollar's custody kept its address and
        // signs with another key. The network accepts that key, but this path hands
        // back only the signature, which stellar-sdk checks against the address.
        if (!sameBytes(signed.publicKey, accountKey)) {
          throw new Error(
            "this wallet signs with a key other than its address, and stellar-sdk's signAuthEntries only accepts the " +
              "address's own key: sign the entry with pollar.signAuthEntry() and put it in the transaction yourself",
          );
        }
        await assertSignsPreimage(signed.signature, authEntry, accountKey);
        return { signedAuthEntry: bytesToBase64(signed.signature), signerAddress: account };
      }

      if (!options.validUntilLedger) {
        throw new Error('signing an entry (not a preimage) needs the validUntilLedger option on the signer');
      }
      const outcome = await deps.sign(authEntry, { validUntilLedger: await options.validUntilLedger() });
      if (outcome.status !== 'signed') throw outcomeError(outcome);
      return { signedAuthEntry: outcome.signedAuthEntry, signerAddress: account };
    },
  };
}

import { ed25519 } from '@noble/curves/ed25519';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, hexToBytes } from './encoding';

/**
 * The device's own reading of a Solana co-sign request: the unsigned
 * transaction decoded by hand (Solana's wire format, no Solana library), and
 * the CCTP burn, the SOL / SPL transfer, the aggregator swap or the third
 * party's Earn or swap transaction it carries checked against what the request
 * says it is. A shape this reader does not
 * know is "not recognized", never guessed, and is not approved.
 */

/** Circle's CCTP V2 TokenMessengerMinter: the program a ramp's burn calls. */
export const TOKEN_MESSENGER_MINTER_V2 = 'CCTPV2vPZJS2u2BBsUoscuikbYjnpFmbFsvVuJdgUMQe';
const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111';
const SYSTEM_PROGRAM = '11111111111111111111111111111111';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
/** Token-2022: the program of USDG, PYUSD and other mints with extensions. */
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const ASSOCIATED_TOKEN_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const MEMO_PROGRAMS = new Set(['MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo']);
const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';
/**
 * The aggregator routers a swap may call: Jupiter's v6 (Metis) program and
 * Titan's router. What they do inside is not readable here; the platform
 * simulates every swap and refuses one that pays the user less than its
 * minimum before it ever reaches this device.
 */
export const SWAP_ROUTERS = new Set([
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
  'T1TANpTeScyeqVzzgNViGDNrkQ6qHz9KrSBS4aNXvGT',
]);
/** SPL Token's SyncNative and CloseAccount, one-byte discriminators. */
const TOKEN_SYNC_NATIVE = 17;
const TOKEN_CLOSE_ACCOUNT = 9;
/** What a deposit may wrap past its amount when it closes the wrapped account back to the user: 0.005 SOL. */
const WRAP_SURPLUS_LAMPORTS = 5_000_000n;
/** SystemProgram's Transfer, a little-endian u32 discriminator. */
const SYSTEM_TRANSFER = 2;
/** SPL Token's TransferChecked, a one-byte discriminator. */
const TOKEN_TRANSFER_CHECKED = 12;
/** SPL Token's plain Transfer, which names no mint: a ramp provider builds its sales with it. */
const TOKEN_TRANSFER = 3;
/**
 * A ramp provider's tracking program: a no-op that carries the order id the provider credits the sale by. Allowed only
 * in a transaction the platform marks as built by the ramp provider (`details.providerBuilt`).
 */
const PODS_TRACKING_PROGRAM = 'G7WyTTDWEFDefk7BYcqriqSdkRmXXGapUGc7CeA4GYPN';
/** sha256("global:deposit_for_burn")[0..8], from Circle's V2 IDL. */
const DEPOSIT_FOR_BURN = 'd73c3d2e723780b0';
/** sha256("global:deposit_for_burn_with_hook")[0..8]: a burn toward Stellar, paid out by Circle's forwarder. */
const DEPOSIT_FOR_BURN_WITH_HOOK = '6ff53e83cc6cdf9b';
/** Offsets in deposit_for_burn's data: discriminator, amount, domain, recipient, caller, max fee, finality. */
const DESTINATION_CALLER_OFFSET = 8 + 8 + 4 + 32;
const MAX_FEE_OFFSET = DESTINATION_CALLER_OFFSET + 32;
/** Where the params end, and the hook data of deposit_for_burn_with_hook starts. */
const HOOK_DATA_OFFSET = MAX_FEE_OFFSET + 8 + 4;
/** Positions in deposit_for_burn's account list (the IDL's order). */
const OWNER = 0;
const EVENT_RENT_PAYER = 1;

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** A 32-byte public key as its base58 address. */
export function base58Of(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) {
    out = BASE58[Number(n % 58n)]! + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
}

/** A base58 address as its 32 bytes; throws on anything that is not one. */
export function base58Decode(address: string): Uint8Array {
  let n = 0n;
  for (const ch of address) {
    const digit = BASE58.indexOf(ch);
    if (digit < 0) throw new Error('solana: not a base58 address');
    n = n * 58n + BigInt(digit);
  }
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  if (n !== 0n || base58Of(out) !== address) throw new Error('solana: not a 32-byte address');
  return out;
}

/**
 * The associated token account of `owner` for `mint` under the SPL Token
 * program: the program-derived address of [owner, token program, mint], found
 * the way the runtime does (highest bump whose hash is off the ed25519 curve).
 */
export function associatedTokenAddress(owner: string, mint: string, tokenProgram: string = TOKEN_PROGRAM): string {
  const seeds = [base58Decode(owner), base58Decode(tokenProgram), base58Decode(mint)];
  const program = base58Decode(ASSOCIATED_TOKEN_PROGRAM);
  const marker = new TextEncoder().encode('ProgramDerivedAddress');
  for (let bump = 255; bump >= 0; bump--) {
    const input = new Uint8Array(32 * 4 + 1 + marker.length);
    seeds.forEach((seed, i) => input.set(seed, 32 * i));
    input[96] = bump;
    input.set(program, 97);
    input.set(marker, 129);
    const candidate = sha256(input);
    try {
      ed25519.Point.fromHex(candidate);
    } catch {
      return base58Of(candidate);
    }
  }
  throw new Error('solana: no associated token address');
}

class Reader {
  private offset = 0;
  constructor(private readonly bytes: Uint8Array) {}

  u8(): number {
    if (this.offset >= this.bytes.length) throw new Error('solana: unexpected end');
    return this.bytes[this.offset++]!;
  }

  /** Solana's compact-u16 (shortvec) length. */
  compactU16(): number {
    let value = 0;
    for (let shift = 0; shift < 21; shift += 7) {
      const byte = this.u8();
      value |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error('solana: compact-u16 too long');
  }

  take(n: number): Uint8Array {
    if (this.offset + n > this.bytes.length) throw new Error('solana: unexpected end');
    const out = this.bytes.subarray(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }

  get done(): boolean {
    return this.offset === this.bytes.length;
  }
}

export interface DecodedSolanaInstruction {
  program: string;
  accounts: string[];
  data: Uint8Array;
}

export interface DecodedSolanaTransaction {
  /** The fee payer: the first account key. */
  feePayer: string;
  /** Signatures the message requires; each costs the base fee. */
  requiredSignatures: number;
  /** The accounts that sign, the fee payer first. */
  signers: string[];
  instructions: DecodedSolanaInstruction[];
}

/**
 * The prefix an account loaded from an address lookup table is read as:
 * `lookup:<table>:<index>`. Its address is not knowable without reading the
 * table from the chain, so it equals no address a check compares against.
 */
export const LOOKUP_ACCOUNT_PREFIX = 'lookup:';

/**
 * A serialized (unsigned) legacy or v0 transaction. Address lookup tables are
 * refused unless `allowLookupTables`; then each account a table loads is read
 * as `lookup:<table>:<index>`, and a program must still be a static key.
 */
export function decodeSolanaTransaction(hex: string, options: { allowLookupTables?: boolean } = {}): DecodedSolanaTransaction {
  const r = new Reader(hexToBytes(hex.replace(/^0x/i, '')));
  const signatures = r.compactU16();
  r.take(signatures * 64);

  const first = r.u8();
  const versioned = (first & 0x80) !== 0;
  if (versioned && (first & 0x7f) !== 0) throw new Error(`solana: message version ${first & 0x7f} is not supported`);
  const requiredSignatures = versioned ? r.u8() : first;
  r.u8(); // numReadonlySignedAccounts
  r.u8(); // numReadonlyUnsignedAccounts

  const keyCount = r.compactU16();
  const keys: string[] = [];
  for (let i = 0; i < keyCount; i++) keys.push(base58Of(r.take(32)));
  r.take(32); // recent blockhash

  // Account indexes are resolved once the lookup tables, which follow the instructions, are read.
  const raw: { programIndex: number; accounts: number[]; data: Uint8Array }[] = [];
  const count = r.compactU16();
  for (let i = 0; i < count; i++) {
    const programIndex = r.u8();
    const accountCount = r.compactU16();
    const accounts: number[] = [];
    for (let a = 0; a < accountCount; a++) accounts.push(r.u8());
    raw.push({ programIndex, accounts, data: r.take(r.compactU16()) });
  }

  // Loaded accounts follow the static keys: every table's writable ones, then every table's readonly ones.
  const writable: string[] = [];
  const readonly: string[] = [];
  const lookups = versioned ? r.compactU16() : 0;
  if (lookups !== 0 && !options.allowLookupTables) throw new Error('solana: address lookup tables are not supported');
  for (let t = 0; t < lookups; t++) {
    const table = base58Of(r.take(32));
    const writableCount = r.compactU16();
    for (let i = 0; i < writableCount; i++) writable.push(`${LOOKUP_ACCOUNT_PREFIX}${table}:${r.u8()}`);
    const readonlyCount = r.compactU16();
    for (let i = 0; i < readonlyCount; i++) readonly.push(`${LOOKUP_ACCOUNT_PREFIX}${table}:${r.u8()}`);
  }
  if (!r.done) throw new Error('solana: trailing bytes');
  const accountKeys = [...keys, ...writable, ...readonly];

  const instructions: DecodedSolanaInstruction[] = raw.map((ix) => {
    const program = keys[ix.programIndex];
    if (!program) throw new Error('solana: program index out of range');
    const accounts = ix.accounts.map((index) => {
      const key = accountKeys[index];
      if (!key) throw new Error('solana: account index out of range');
      return key;
    });
    return { program, accounts, data: ix.data };
  });
  const feePayer = keys[0];
  if (!feePayer) throw new Error('solana: no fee payer');
  if (requiredSignatures > keys.length) throw new Error('solana: more signers than account keys');
  return { feePayer, requiredSignatures, signers: keys.slice(0, requiredSignatures), instructions };
}

function u64le(bytes: Uint8Array): bigint {
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) v = v * 256n + BigInt(bytes[i]!);
  return v;
}

function u32le(bytes: Uint8Array): number {
  return (bytes[0]! | (bytes[1]! << 8) | (bytes[2]! << 16) | (bytes[3]! << 24)) >>> 0;
}

const SET_COMPUTE_UNIT_LIMIT = 2;
const SET_COMPUTE_UNIT_PRICE = 3;
const LAMPORTS_PER_SIGNATURE = 5_000n;
const DEFAULT_UNITS_PER_INSTRUCTION = 200_000n;
const MAX_COMPUTE_UNITS = 1_400_000n;
/**
 * The most a request may cost in fees: custody's own cap
 * (SOLANA_MAX_TX_FEE_LAMPORTS, 0.001 SOL). The device enforces it again because
 * the compute unit price is set by whoever builds the transaction, and an
 * inflated one would pass every other check while the fee payer pays for it.
 */
export const SOLANA_MAX_FEE_LAMPORTS = 1_000_000n;

/**
 * The highest fee the transaction can be charged: the base fee per signature
 * plus the priority fee at its compute unit limit (the runtime default when no
 * limit is set). Compute budget instructions other than the limit and the price
 * are refused, as is setting either twice.
 */
export function solanaMaxFeeLamports(
  tx: DecodedSolanaTransaction,
): { ok: true; lamports: bigint } | { ok: false; reason: string } {
  let limit: bigint | null = null;
  let price: bigint | null = null;
  let others = 0n;
  for (const ix of tx.instructions) {
    if (ix.program !== COMPUTE_BUDGET) {
      others++;
      continue;
    }
    if (ix.data[0] === SET_COMPUTE_UNIT_LIMIT && ix.data.length === 5 && limit === null) {
      limit = BigInt(u32le(ix.data.subarray(1, 5)));
    } else if (ix.data[0] === SET_COMPUTE_UNIT_PRICE && ix.data.length === 9 && price === null) {
      price = u64le(ix.data.subarray(1, 9));
    } else {
      return { ok: false, reason: 'a compute budget instruction other than one unit limit and one unit price' };
    }
  }
  const units = limit ?? others * DEFAULT_UNITS_PER_INSTRUCTION;
  const capped = units < MAX_COMPUTE_UNITS ? units : MAX_COMPUTE_UNITS;
  // The price is in micro-lamports per unit, rounded up by the runtime.
  const priority = ((price ?? 0n) * capped + 999_999n) / 1_000_000n;
  return { ok: true, lamports: BigInt(tx.requiredSignatures) * LAMPORTS_PER_SIGNATURE + priority };
}

function checkSolanaFee(tx: DecodedSolanaTransaction): { ok: true } | { ok: false; reason: string } {
  const fee = solanaMaxFeeLamports(tx);
  if (!fee.ok) return fee;
  if (fee.lamports > SOLANA_MAX_FEE_LAMPORTS) {
    return { ok: false, reason: `the fee can reach ${fee.lamports} lamports, above the ${SOLANA_MAX_FEE_LAMPORTS} cap` };
  }
  return { ok: true };
}

const hex32 = (value: unknown) => (typeof value === 'string' ? value.replace(/^0x/i, '').toLowerCase() : null);

/**
 * Check a non-burn request: the transaction moves exactly what the request
 * states (`details.destination`, `details.amount` in base units, `details.mint`
 * or null for SOL) out of the signing account, and nothing else. Beside the one
 * transfer it may only set compute budget, attach a memo and, for a token,
 * create the recipient's associated token account. A token transfer pays the
 * recipient's account for the mint, or the destination itself when the request
 * names a token account (a ramp provider's inventory). A plain Transfer names no
 * mint, so it counts only from the signer's own account for it. A transaction
 * the ramp provider built may also carry the provider's tracking instruction.
 */
function checkSolanaTransfer(
  tx: DecodedSolanaTransaction,
  sender: string,
  details: Record<string, unknown>,
): { ok: true } | { ok: false; reason: string } {
  const destination = typeof details.destination === 'string' ? details.destination : null;
  const amount = typeof details.amount === 'string' && /^\d+$/.test(details.amount) ? BigInt(details.amount) : null;
  const mint =
    details.mint === null || details.mint === undefined ? null : typeof details.mint === 'string' ? details.mint : '';
  if (destination === null || amount === null || mint === '') {
    return { ok: false, reason: 'the request does not state the transfer it carries' };
  }

  // The mint's program (SPL Token or Token-2022) is the one its transfer calls; the
  // recipient's account is derived under it. A mismatch with the mint fails on-chain.
  const tokenProgram =
    tx.instructions.find((ix) => ix.program === TOKEN_PROGRAM || ix.program === TOKEN_2022_PROGRAM)?.program ?? TOKEN_PROGRAM;
  const providerBuilt = details.providerBuilt === true;
  let destinationAccount = destination;
  let senderAccount: string | null = null;
  if (mint !== null) {
    try {
      destinationAccount = associatedTokenAddress(destination, mint, tokenProgram);
      senderAccount = associatedTokenAddress(sender, mint, tokenProgram);
    } catch {
      return { ok: false, reason: 'the request does not state the transfer it carries' };
    }
  }

  let transfers = 0;
  for (const ix of tx.instructions) {
    if (ix.program === COMPUTE_BUDGET || MEMO_PROGRAMS.has(ix.program)) continue;
    if (ix.program === PODS_TRACKING_PROGRAM && providerBuilt) continue;
    if (ix.program === ASSOCIATED_TOKEN_PROGRAM) {
      // [payer, associated account, owner, mint, system program, token program]; Create or CreateIdempotent.
      // The rent comes from the fee payer or the sender: any other payer is an account this transfer has no say over.
      const createsRecipient =
        mint !== null &&
        (ix.data.length === 0 || (ix.data.length === 1 && ix.data[0] === 1)) &&
        (ix.accounts[0] === tx.feePayer || ix.accounts[0] === sender) &&
        ix.accounts[1] === destinationAccount &&
        ix.accounts[2] === destination &&
        ix.accounts[3] === mint &&
        ix.accounts[5] === tokenProgram;
      if (!createsRecipient) return { ok: false, reason: "an account creation that is not the recipient's token account" };
      continue;
    }
    if (ix.program === SYSTEM_PROGRAM && mint === null) {
      if (ix.data.length !== 12 || u32le(ix.data.subarray(0, 4)) !== SYSTEM_TRANSFER) {
        return { ok: false, reason: 'a system instruction that is not a transfer' };
      }
      if (ix.accounts[0] !== sender) return { ok: false, reason: 'the transfer does not leave from the signing account' };
      if (ix.accounts[1] !== destination) return { ok: false, reason: 'the destination is not the one the request states' };
      if (u64le(ix.data.subarray(4, 12)) !== amount)
        return { ok: false, reason: 'the amount is not the one the request states' };
      transfers++;
      continue;
    }
    if (ix.program === tokenProgram && mint !== null && ix.data.length === 9 && ix.data[0] === TOKEN_TRANSFER) {
      // [source, destination, authority]; data: discriminator, u64 amount.
      if (ix.accounts[2] !== sender) return { ok: false, reason: 'the transfer does not leave from the signing account' };
      if (ix.accounts[0] !== senderAccount) return { ok: false, reason: 'the token is not the one the request states' };
      if (ix.accounts[1] !== destinationAccount && ix.accounts[1] !== destination) {
        return { ok: false, reason: 'the destination is not the one the request states' };
      }
      if (u64le(ix.data.subarray(1, 9)) !== amount)
        return { ok: false, reason: 'the amount is not the one the request states' };
      transfers++;
      continue;
    }
    if (ix.program === tokenProgram && mint !== null) {
      // [source, mint, destination, authority, ...a transfer hook's extra accounts];
      // data: discriminator, u64 amount, u8 decimals.
      if (ix.data.length !== 10 || ix.data[0] !== TOKEN_TRANSFER_CHECKED) {
        return { ok: false, reason: 'a token instruction that is not a transfer' };
      }
      if (ix.accounts[3] !== sender) return { ok: false, reason: 'the transfer does not leave from the signing account' };
      if (ix.accounts[1] !== mint) return { ok: false, reason: 'the token is not the one the request states' };
      if (ix.accounts[2] !== destinationAccount && ix.accounts[2] !== destination) {
        return { ok: false, reason: 'the destination is not the one the request states' };
      }
      if (u64le(ix.data.subarray(1, 9)) !== amount)
        return { ok: false, reason: 'the amount is not the one the request states' };
      if (typeof details.decimals === 'number' && ix.data[9] !== details.decimals) {
        return { ok: false, reason: 'the decimals are not the ones the request states' };
      }
      transfers++;
      continue;
    }
    return { ok: false, reason: `an instruction for ${ix.program}, which a transfer never carries` };
  }
  if (transfers !== 1) return { ok: false, reason: `expected one transfer, found ${transfers}` };
  return { ok: true };
}

/**
 * Check a swap request (`operation: 'swap'`): the transaction calls a known
 * aggregator router, the fee is paid by the account the request names
 * (`details.feePayer`), the user and that payer are its only signers, and
 * nothing at the top level moves the user's funds anywhere but into the swap:
 * beside compute budget and the router it may only create one of the user's own
 * token accounts, move SOL from the user into the user's own wrapped SOL
 * account (at most `details.inAmount`), sync it, and close one of the user's
 * token accounts back to the user. What the router does with the user's tokens
 * is not readable here (its accounts come from lookup tables); the platform's
 * simulation answers for that.
 */
function checkSolanaSwap(
  tx: DecodedSolanaTransaction,
  user: string,
  details: Record<string, unknown>,
): { ok: true } | { ok: false; reason: string } {
  const payer = typeof details.feePayer === 'string' ? details.feePayer : null;
  const inAmount = typeof details.inAmount === 'string' && /^\d+$/.test(details.inAmount) ? BigInt(details.inAmount) : null;
  if (!payer || inAmount === null) return { ok: false, reason: 'the request does not state the swap it carries' };
  if (tx.feePayer !== payer) return { ok: false, reason: 'the fee is not paid by the account the request names' };
  if (!tx.signers.includes(user)) return { ok: false, reason: 'the signing account does not sign the swap' };
  if (tx.signers.some((signer) => signer !== user && signer !== payer)) {
    return { ok: false, reason: 'the swap asks for a signer other than the user and the fee payer' };
  }

  const wrappedSol = associatedTokenAddress(user, WRAPPED_SOL_MINT);
  let routed = 0;
  let wrapped = 0n;
  for (const ix of tx.instructions) {
    if (ix.program === COMPUTE_BUDGET) continue;
    if (SWAP_ROUTERS.has(ix.program)) {
      routed++;
      continue;
    }
    if (ix.program === ASSOCIATED_TOKEN_PROGRAM) {
      // [payer, associated account, owner, mint, system program, token program]; Create or CreateIdempotent.
      const createsOwn =
        (ix.data.length === 0 || (ix.data.length === 1 && ix.data[0] === 1)) &&
        ix.accounts[2] === user &&
        (ix.accounts[0] === user || ix.accounts[0] === payer);
      if (!createsOwn) return { ok: false, reason: "an account creation that is not one of the user's token accounts" };
      continue;
    }
    if (ix.program === SYSTEM_PROGRAM) {
      const wraps =
        ix.data.length === 12 &&
        u32le(ix.data.subarray(0, 4)) === SYSTEM_TRANSFER &&
        ix.accounts[0] === user &&
        ix.accounts[1] === wrappedSol;
      if (!wraps) return { ok: false, reason: "a system instruction that is not wrapping the user's SOL" };
      wrapped += u64le(ix.data.subarray(4, 12));
      continue;
    }
    if (ix.program === TOKEN_PROGRAM) {
      if (ix.data.length === 1 && ix.data[0] === TOKEN_SYNC_NATIVE && ix.accounts[0] === wrappedSol) continue;
      // [account, destination, owner]
      if (ix.data.length === 1 && ix.data[0] === TOKEN_CLOSE_ACCOUNT && ix.accounts[1] === user && ix.accounts[2] === user) {
        continue;
      }
      return { ok: false, reason: 'a token instruction a swap never carries at the top level' };
    }
    return { ok: false, reason: `an instruction for ${ix.program}, which a swap never carries` };
  }
  if (routed === 0) return { ok: false, reason: 'the swap calls no known aggregator' };
  if (wrapped > inAmount) return { ok: false, reason: 'the swap wraps more SOL than the amount the request sells' };
  return { ok: true };
}

/** A decimal amount in base units; null when it is not a plain decimal within `decimals`. */
function decimalUnits(amount: unknown, decimals: number): bigint | null {
  if (typeof amount !== 'string' || !/^\d+(\.\d+)?$/.test(amount)) return null;
  const [whole = '0', fraction = ''] = amount.split('.');
  if (fraction.length > decimals) return null;
  return BigInt(`${whole}${fraction.padEnd(decimals, '0')}`);
}

/**
 * Check a transaction a third party compiled for the user: an Earn deposit or
 * withdrawal (`earn_deposit`, `earn_withdraw`) or a swap on the `multichain`
 * venue. The programs it calls come from the platform's allowlist, which this
 * device does not hold, and what they do inside is not readable here; custody
 * simulates the transaction and bounds what it may take from the wallet before
 * it reaches this device. What is checked is everything the top level can do:
 * the fee is paid by the account the request names (`details.feePayer`), the
 * wallet and that payer are its only signers, it burns nothing over CCTP, and
 * beside compute budget, memos and the protocol's own calls it may only create
 * one of the wallet's own token accounts, wrap at most `maxWrap` lamports of the
 * wallet's SOL into its own wrapped SOL account, sync it, and close one of the
 * wallet's token accounts back to the wallet. Nothing at the top level may move
 * SOL or tokens anywhere else.
 *
 * With `sponsoredRent` the payer also pays every account the transaction opens
 * (see {@link checkSponsoredRent}).
 */
function checkThirdPartyTransaction(
  tx: DecodedSolanaTransaction,
  user: string,
  payer: string,
  maxWrap: bigint,
  sponsoredRent = false,
): { ok: true } | { ok: false; reason: string } {
  if (tx.feePayer !== payer) return { ok: false, reason: 'the fee is not paid by the account the request names' };
  if (!tx.signers.includes(user)) return { ok: false, reason: 'the signing account does not sign the transaction' };
  if (tx.signers.some((signer) => signer !== user && signer !== payer)) {
    return { ok: false, reason: 'the transaction asks for a signer other than the user and the fee payer' };
  }
  const wrappedSol = associatedTokenAddress(user, WRAPPED_SOL_MINT);
  let protocolCalls = 0;
  let wrapped = 0n;
  let closesWrappedSol = false;
  for (const ix of tx.instructions) {
    if (ix.program === COMPUTE_BUDGET || MEMO_PROGRAMS.has(ix.program)) continue;
    if (ix.program === TOKEN_MESSENGER_MINTER_V2) return { ok: false, reason: 'a CCTP burn the request does not declare' };
    if (ix.program === ASSOCIATED_TOKEN_PROGRAM) {
      // [payer, associated account, owner, mint, system program, token program]; Create or CreateIdempotent.
      const createsOwn =
        (ix.data.length === 0 || (ix.data.length === 1 && ix.data[0] === 1)) &&
        ix.accounts[2] === user &&
        (ix.accounts[0] === user || ix.accounts[0] === payer);
      if (!createsOwn) return { ok: false, reason: "an account creation that is not one of the user's token accounts" };
      continue;
    }
    if (ix.program === SYSTEM_PROGRAM) {
      const wraps =
        ix.data.length === 12 &&
        u32le(ix.data.subarray(0, 4)) === SYSTEM_TRANSFER &&
        ix.accounts[0] === user &&
        ix.accounts[1] === wrappedSol;
      if (!wraps) return { ok: false, reason: "a system instruction that is not wrapping the user's SOL" };
      wrapped += u64le(ix.data.subarray(4, 12));
      continue;
    }
    if (ix.program === TOKEN_PROGRAM) {
      if (ix.data.length === 1 && ix.data[0] === TOKEN_SYNC_NATIVE && ix.accounts[0] === wrappedSol) continue;
      // [account, destination, owner]
      if (ix.data.length === 1 && ix.data[0] === TOKEN_CLOSE_ACCOUNT && ix.accounts[1] === user && ix.accounts[2] === user) {
        if (ix.accounts[0] === wrappedSol) closesWrappedSol = true;
        continue;
      }
      return { ok: false, reason: 'a token instruction that moves funds at the top level' };
    }
    protocolCalls++;
  }
  if (protocolCalls === 0) return { ok: false, reason: 'the transaction calls no protocol' };
  // A Kamino SOL deposit wraps the amount plus rent and closes the wrapped account back to the user
  // in the same transaction, so the surplus returns; custody's simulation bounds what the wallet loses.
  const allowedWrap = closesWrappedSol && maxWrap > 0n ? maxWrap + WRAP_SURPLUS_LAMPORTS : maxWrap;
  if (wrapped > allowedWrap) return { ok: false, reason: 'the transaction wraps more SOL than the request moves' };
  return sponsoredRent ? checkSponsoredRent(tx, user, payer) : { ok: true };
}

const LOOKUP_TABLE_PROGRAM = 'AddressLookupTab1e1111111111111111111111111';
const LOOKUP_TABLE_CREATE = 0;
const KAMINO_LEND_PROGRAM = 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD';
/** The Kamino instructions that open an account, by Anchor discriminator, and the slot of the account that pays its rent. */
const KAMINO_RENT_PAYER: Record<string, number> = {
  '75a9b045c5170fa2': 1, // init_user_metadata: [owner, fee_payer, ...]
  fb0ae74c1b0b9f60: 1, // init_obligation: [obligation_owner, fee_payer, ...]
  '883f0fbad398a8a4': 0, // init_obligation_farms_for_reserve: [payer, owner, ...]
};

/**
 * An Earn transaction the app sponsors: the sponsor pays the rent of every
 * account it opens at the top level (a token account, the lookup table, the
 * Kamino user metadata, obligation and farms user state), never the user. A
 * token account the same transaction closes back to the user may stay the
 * user's to fund, since its lamports come back to the user.
 */
function checkSponsoredRent(
  tx: DecodedSolanaTransaction,
  user: string,
  sponsor: string,
): { ok: true } | { ok: false; reason: string } {
  const closedToUser = new Set(
    tx.instructions
      .filter(
        (ix) =>
          ix.program === TOKEN_PROGRAM &&
          ix.data.length === 1 &&
          ix.data[0] === TOKEN_CLOSE_ACCOUNT &&
          ix.accounts[1] === user &&
          ix.accounts[2] === user,
      )
      .map((ix) => ix.accounts[0]),
  );
  for (const ix of tx.instructions) {
    if (ix.program === ASSOCIATED_TOKEN_PROGRAM) {
      if (ix.accounts[0] === sponsor || (ix.accounts[0] === user && closedToUser.has(ix.accounts[1]))) continue;
      return { ok: false, reason: 'a token account the sponsor does not pay for' };
    }
    if (ix.program === LOOKUP_TABLE_PROGRAM) {
      // [lookup table, authority, payer, system program]
      const creates = ix.data.length === 13 && u32le(ix.data.subarray(0, 4)) === LOOKUP_TABLE_CREATE;
      if (!creates || ix.accounts[1] !== user || ix.accounts[2] !== sponsor) {
        return { ok: false, reason: 'a lookup table instruction the sponsor does not pay for' };
      }
      continue;
    }
    if (ix.program === KAMINO_LEND_PROGRAM) {
      const slot = KAMINO_RENT_PAYER[bytesToHex(ix.data.subarray(0, 8))];
      if (slot !== undefined && ix.accounts[slot] !== sponsor) {
        return { ok: false, reason: 'a lending account the sponsor does not pay for' };
      }
    }
  }
  return { ok: true };
}

/** The Earn and `multichain` swap requests: decoded with lookup tables, fee-capped, then read as a third party's transaction. */
function checkThirdPartyRequest(
  unsignedPayload: string,
  request: { operation?: string | undefined; details?: Record<string, unknown> | undefined; signWith: string },
): { ok: true } | { ok: false; reason: string } {
  let tx: DecodedSolanaTransaction;
  try {
    tx = decodeSolanaTransaction(unsignedPayload, { allowLookupTables: true });
  } catch (err) {
    return { ok: false, reason: `the transaction is not readable: ${err instanceof Error ? err.message : String(err)}` };
  }
  const fee = checkSolanaFee(tx);
  if (!fee.ok) return fee;
  const details = request.details ?? {};
  const payer = typeof details.feePayer === 'string' ? details.feePayer : null;
  if (!payer) return { ok: false, reason: 'the request does not name who pays the fee' };
  if (request.operation === 'swap') {
    const inAmount = typeof details.inAmount === 'string' && /^\d+$/.test(details.inAmount) ? BigInt(details.inAmount) : null;
    if (inAmount === null) return { ok: false, reason: 'the request does not state the swap it carries' };
    return checkThirdPartyTransaction(tx, request.signWith, payer, inAmount);
  }
  // Earn is paid by the wallet itself, or by a sponsor only when the request says it is sponsored.
  const sponsored = payer !== request.signWith;
  if (sponsored && details.sponsored !== true) return { ok: false, reason: 'an Earn transaction paid by another account' };
  const amount =
    request.operation === 'earn_deposit' && details.mint === WRAPPED_SOL_MINT ? decimalUnits(details.amount, 9) : 0n;
  if (amount === null) return { ok: false, reason: 'the request does not state the amount it moves' };
  return checkThirdPartyTransaction(tx, request.signWith, payer, amount, sponsored);
}

/**
 * Programs a program call may never invoke at the top level, whatever the app
 * allowlisted: each moves value or rewrites accounts on its own.
 */
const PROGRAM_CALL_DENIED = new Set([
  SYSTEM_PROGRAM,
  TOKEN_PROGRAM,
  TOKEN_2022_PROGRAM,
  LOOKUP_TABLE_PROGRAM,
  TOKEN_MESSENGER_MINTER_V2,
  'BPFLoader1111111111111111111111111111111111',
  'BPFLoader2111111111111111111111111111111111',
  'BPFLoaderUpgradeab1e11111111111111111111111',
  'LoaderV411111111111111111111111111111111111',
  'Stake11111111111111111111111111111111111111',
  'Vote111111111111111111111111111111111111111',
]);

/** `CreateAssociatedTokenAccount` (or its idempotent form) of the wallet's own account, paid by the wallet. */
function isOwnTokenAccountCreation(ix: DecodedSolanaInstruction, wallet: string): boolean {
  if (ix.program !== ASSOCIATED_TOKEN_PROGRAM) return false;
  const kind = ix.data.length === 0 ? 0 : ix.data.length === 1 ? ix.data[0] : -1;
  return (kind === 0 || kind === 1) && ix.accounts[0] === wallet && ix.accounts[2] === wallet;
}

/**
 * A call to programs the app allowlisted (`program_call`). Which programs the
 * app allows is the platform's list, which this device does not hold, and
 * custody simulates the call and bounds what it takes from the wallet before
 * it reaches this device. What is checked here is what the top level can do:
 * the fee is paid by the account the request names; the wallet and that payer
 * are the only signers; every instruction beside compute budget is one the
 * request states (`details.instructions`, program and discriminator, in order)
 * and calls a program the request names, or creates the wallet's own token
 * account; and none calls System, the token programs, the loaders or CCTP,
 * which would move SOL or tokens directly.
 */
function checkSolanaProgramCall(
  tx: DecodedSolanaTransaction,
  signWith: string,
  details: Record<string, unknown>,
): { ok: true } | { ok: false; reason: string } {
  const payer = typeof details.feePayer === 'string' ? details.feePayer : null;
  if (!payer || tx.feePayer !== payer) return { ok: false, reason: 'the fee is not paid by the account the request names' };
  if (payer !== signWith && details.sponsored !== true) return { ok: false, reason: 'a call paid by another account' };
  if (!tx.signers.includes(signWith)) return { ok: false, reason: 'the wallet does not sign the call' };
  if (tx.signers.some((signer) => signer !== signWith && signer !== payer)) {
    return { ok: false, reason: 'the call asks for a signer other than the wallet and the payer' };
  }
  const programs = Array.isArray(details.programs) ? details.programs.filter((p): p is string => typeof p === 'string') : [];
  if (programs.length === 0) return { ok: false, reason: 'the request does not name the programs it calls' };
  if (programs.some((program) => PROGRAM_CALL_DENIED.has(program))) {
    return { ok: false, reason: 'the request names a program a call may not invoke' };
  }
  const stated = Array.isArray(details.instructions) ? (details.instructions as Array<Record<string, unknown>>) : null;
  if (!stated) return { ok: false, reason: 'the request does not state the instructions it carries' };

  const carried = tx.instructions.filter((ix) => ix.program !== COMPUTE_BUDGET);
  if (carried.length !== stated.length)
    return { ok: false, reason: 'the call carries instructions the request does not state' };
  for (const [index, ix] of carried.entries()) {
    const expected = stated[index]!;
    const discriminator = bytesToHex(ix.data.subarray(0, 8));
    if (ix.program !== expected.programId || discriminator !== expected.discriminator) {
      return { ok: false, reason: `instruction ${index} is not the one the request states` };
    }
    if (isOwnTokenAccountCreation(ix, signWith)) continue;
    if (PROGRAM_CALL_DENIED.has(ix.program) || ix.program === ASSOCIATED_TOKEN_PROGRAM || !programs.includes(ix.program)) {
      return { ok: false, reason: `instruction ${index} calls a program the request does not name` };
    }
  }
  return { ok: true };
}

/**
 * Check a Solana request before voting. A program call (`program_call`) is
 * read as one (see `checkSolanaProgramCall`). An Earn request (`earn_deposit`,
 * `earn_withdraw`) and a swap on the `multichain` venue are a third party's
 * transaction and read as one (see `checkThirdPartyTransaction`). Any other
 * request declared as a swap (`operation: 'swap'`) is read as one, lookup tables allowed. A request declared as a CCTP burn
 * (`operation: 'cctp_burn'`) must hold exactly one deposit_for_burn and nothing
 * but compute-budget instructions beside it, burn from the signing account,
 * have the fee and the event account's rent paid by the account the request
 * names, and burn the amount to the domain and recipient the request states,
 * for the relayer and under the fee ceiling it states. A burn whose request
 * states neither of those two is accepted as `partial`.
 * Any other request is a transfer: it must not call the token messenger (a burn
 * always says it is one), and it must move exactly what the request states.
 */
export function checkSolanaRequest(
  unsignedPayload: string,
  request: { operation?: string | undefined; details?: Record<string, unknown> | undefined; signWith: string },
): { ok: true; partial?: true } | { ok: false; reason: string } {
  if (request.operation === 'program_call') {
    let call: DecodedSolanaTransaction;
    try {
      call = decodeSolanaTransaction(unsignedPayload, { allowLookupTables: true });
    } catch (err) {
      return { ok: false, reason: `the transaction is not readable: ${err instanceof Error ? err.message : String(err)}` };
    }
    const fee = checkSolanaFee(call);
    if (!fee.ok) return fee;
    return checkSolanaProgramCall(call, request.signWith, request.details ?? {});
  }
  if (
    request.operation === 'earn_deposit' ||
    request.operation === 'earn_withdraw' ||
    (request.operation === 'swap' && request.details?.provider === 'multichain')
  ) {
    return checkThirdPartyRequest(unsignedPayload, request);
  }
  if (request.operation === 'swap') {
    let swap: DecodedSolanaTransaction;
    try {
      swap = decodeSolanaTransaction(unsignedPayload, { allowLookupTables: true });
    } catch (err) {
      return { ok: false, reason: `the transaction is not readable: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (swap.instructions.some((ix) => ix.program === TOKEN_MESSENGER_MINTER_V2)) {
      return { ok: false, reason: 'a CCTP burn the request does not declare' };
    }
    const fee = checkSolanaFee(swap);
    if (!fee.ok) return fee;
    return checkSolanaSwap(swap, request.signWith, request.details ?? {});
  }
  if (request.operation !== 'cctp_burn') {
    let transfer: DecodedSolanaTransaction;
    try {
      transfer = decodeSolanaTransaction(unsignedPayload);
    } catch (err) {
      return { ok: false, reason: `the transaction is not readable: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (transfer.instructions.some((ix) => ix.program === TOKEN_MESSENGER_MINTER_V2)) {
      return { ok: false, reason: 'a CCTP burn the request does not declare' };
    }
    const fee = checkSolanaFee(transfer);
    if (!fee.ok) return fee;
    return checkSolanaTransfer(transfer, request.signWith, request.details ?? {});
  }

  let tx: DecodedSolanaTransaction;
  try {
    tx = decodeSolanaTransaction(unsignedPayload);
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
  const burns = tx.instructions.filter((ix) => ix.program === TOKEN_MESSENGER_MINTER_V2);

  if (tx.instructions.some((ix) => ix.program !== TOKEN_MESSENGER_MINTER_V2 && ix.program !== COMPUTE_BUDGET)) {
    return { ok: false, reason: 'the burn carries an instruction for another program' };
  }
  if (burns.length !== 1) return { ok: false, reason: `expected one deposit_for_burn, found ${burns.length}` };
  const fee = checkSolanaFee(tx);
  if (!fee.ok) return fee;
  const burn = burns[0]!;
  const discriminator = bytesToHex(burn.data.subarray(0, 8));
  if (
    burn.data.length < HOOK_DATA_OFFSET ||
    (discriminator !== DEPOSIT_FOR_BURN && discriminator !== DEPOSIT_FOR_BURN_WITH_HOOK)
  ) {
    return { ok: false, reason: 'not a deposit_for_burn' };
  }
  if (burn.accounts[OWNER] !== request.signWith)
    return { ok: false, reason: 'the burn does not leave from the signing account' };

  const details = request.details ?? {};
  const payer = typeof details.feePayer === 'string' ? details.feePayer : null;
  if (!payer || tx.feePayer !== payer || burn.accounts[EVENT_RENT_PAYER] !== payer) {
    return { ok: false, reason: 'the fee or the event rent is not paid by the account the request names' };
  }
  const amount = u64le(burn.data.subarray(8, 16));
  const domain = u32le(burn.data.subarray(16, 20));
  const recipient = bytesToHex(burn.data.subarray(20, 52));
  if (String(amount) !== String(details.amount)) return { ok: false, reason: 'the amount is not the one the request states' };
  if (domain !== Number(details.destinationDomain))
    return { ok: false, reason: 'the destination domain is not the one the request states' };
  if (recipient !== hex32(details.mintRecipient))
    return { ok: false, reason: 'the mint recipient is not the one the request states' };
  // Who may relay the mint and the most the burn pays in fee are held to the request when it states
  // them. A server that predates them states neither, and one that could not read the fee back from
  // the transaction it built leaves it out: such a burn is not refused, and is reported as partly read.
  const caller = hex32(details.destinationCaller);
  const maxFee = details.maxFee === undefined || details.maxFee === null ? null : String(details.maxFee);
  if (caller !== null && bytesToHex(burn.data.subarray(DESTINATION_CALLER_OFFSET, MAX_FEE_OFFSET)) !== caller)
    return { ok: false, reason: 'the destination caller is not the one the request states' };
  if (maxFee !== null && String(u64le(burn.data.subarray(MAX_FEE_OFFSET, MAX_FEE_OFFSET + 8))) !== maxFee)
    return { ok: false, reason: 'the max fee is not the one the request states' };
  const partial = caller === null || maxFee === null;
  // Toward Stellar the recipient above is Circle's forwarder; who it pays is in the hook data.
  const stated = typeof details.hookData === 'string' ? details.hookData.replace(/^0x/, '').toLowerCase() : null;
  if (discriminator === DEPOSIT_FOR_BURN_WITH_HOOK) {
    const data = burn.data.subarray(HOOK_DATA_OFFSET);
    const length = data.length >= 4 ? u32le(data.subarray(0, 4)) : -1;
    if (length !== data.length - 4 || stated === null || bytesToHex(data.subarray(4)) !== stated)
      return { ok: false, reason: 'the hook data is not the one the request states' };
  } else if (stated !== null) return { ok: false, reason: 'the request states hook data the burn does not carry' };
  return partial ? { ok: true, partial } : { ok: true };
}

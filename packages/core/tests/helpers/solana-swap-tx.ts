// Solana swap transactions serialized by hand in the wire format (compact-u16
// lengths, v0 message, one lookup table), as the platform's builders compile
// them, for the tests that put one in front of the device.
import { associatedTokenAddress, base58Of, LOOKUP_ACCOUNT_PREFIX } from '../../src/cosign/solana';

export const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Decode(address: string): Uint8Array {
  let n = 0n;
  for (const ch of address) n = n * 58n + BigInt(BASE58.indexOf(ch));
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

export const key = (seed: number) => base58Of(Uint8Array.from({ length: 32 }, (_, i) => (seed * 7 + i) % 256));

export const USER = key(1);
export const GAS = key(2);
export const SYSTEM = '11111111111111111111111111111111';
export const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111';
export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

export function le(value: bigint, bytes: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < bytes; i++) out.push(Number((value >> BigInt(8 * i)) & 0xffn));
  return out;
}

export interface Ix {
  program: string;
  accounts: string[];
  data: number[];
}

export const JUPITER = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
export const TITAN = 'T1TANpTeScyeqVzzgNViGDNrkQ6qHz9KrSBS4aNXvGT';
export const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
export const WSOL = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = key(20);
export const TABLE = key(21);
/** An account the router loads from the lookup table, by its index there. */
export const loaded = (index: number) => `${LOOKUP_ACCOUNT_PREFIX}${TABLE}:${index}`;

/**
 * A v0 swap transaction: the signers first (fee payer, then the user unless it
 * is the payer), every other account static unless it is `loaded(n)`, which
 * comes from one lookup table (writable entries in the order first used).
 */
export function serializeSwap(opts: { payer: string; user?: string; extraSigner?: string; instructions: Ix[] }): string {
  const user = opts.user ?? USER;
  const signerKeys = [opts.payer, ...(user !== opts.payer ? [user] : []), ...(opts.extraSigner ? [opts.extraSigner] : [])];
  const keys = [...signerKeys];
  const lookups: number[] = [];
  for (const ix of opts.instructions) {
    for (const k of [...ix.accounts, ix.program]) {
      if (k.startsWith(LOOKUP_ACCOUNT_PREFIX)) {
        const index = Number(k.split(':').pop());
        if (!lookups.includes(index)) lookups.push(index);
      } else if (!keys.includes(k)) keys.push(k);
    }
  }
  const indexOf = (k: string) =>
    k.startsWith(LOOKUP_ACCOUNT_PREFIX) ? keys.length + lookups.indexOf(Number(k.split(':').pop())) : keys.indexOf(k);
  const bytes: number[] = [signerKeys.length, ...new Array(64 * signerKeys.length).fill(0)];
  bytes.push(0x80, signerKeys.length, 0, 0);
  bytes.push(keys.length);
  for (const k of keys) bytes.push(...base58Decode(k));
  bytes.push(...new Array(32).fill(5));
  bytes.push(opts.instructions.length);
  for (const ix of opts.instructions) {
    bytes.push(indexOf(ix.program), ix.accounts.length, ...ix.accounts.map(indexOf));
    bytes.push(ix.data.length, ...ix.data);
  }
  if (lookups.length) {
    bytes.push(1, ...base58Decode(TABLE), lookups.length, ...lookups, 0);
  } else {
    bytes.push(0);
  }
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const swapLimitIx: Ix = { program: COMPUTE_BUDGET, accounts: [], data: [2, ...le(400_000n, 4)] };
export const createOwnAta = (payer: string, mint = USDC_MINT): Ix => ({
  program: ATA,
  accounts: [payer, associatedTokenAddress(USER, mint), USER, mint, SYSTEM, TOKEN],
  data: [1],
});
export const routerIx = (program = JUPITER): Ix => ({
  program,
  accounts: [USER, loaded(0), loaded(1), loaded(2)],
  data: [9, 9, 9],
});
export const wrapIx = (lamports: bigint, to = associatedTokenAddress(USER, WSOL)): Ix => ({
  program: SYSTEM,
  accounts: [USER, to],
  data: [...le(2n, 4), ...le(lamports, 8)],
});
export const syncIx: Ix = { program: TOKEN, accounts: [associatedTokenAddress(USER, WSOL)], data: [17] };
export const closeIx = (destination = USER): Ix => ({
  program: TOKEN,
  accounts: [associatedTokenAddress(USER, WSOL), destination, USER],
  data: [9],
});

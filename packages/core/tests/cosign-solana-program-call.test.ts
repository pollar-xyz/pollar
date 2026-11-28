// The device's reading of a program call (`program_call`): a call to programs
// the app allowlisted, compiled by the platform. Pure: no network, no keys. The
// transactions are serialized here by hand in Solana's wire format.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { base58Of, checkSolanaRequest } from '../src/cosign/solana';

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function base58Decode(address: string): Uint8Array {
  let n = 0n;
  for (const ch of address) n = n * 58n + BigInt(BASE58.indexOf(ch));
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

const key = (seed: number) => base58Of(Uint8Array.from({ length: 32 }, (_, i) => (seed * 7 + i) % 256));

const USER = key(1);
const GAS = key(2);
const PACT = key(3);
const PDA = key(4);
const STRANGER = key(5);
const SYSTEM = '11111111111111111111111111111111';
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111';
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const JOIN = [0x9a, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07];
const JOIN_HEX = JOIN.map((b) => b.toString(16).padStart(2, '0')).join('');

interface Ix {
  program: string;
  accounts: string[];
  data: number[];
}

/** A v0 transaction: the first `signers` keys sign; no lookup tables. */
function serialize(opts: { payer: string; instructions: Ix[]; signerKeys: string[] }): string {
  const keys = [opts.payer, ...opts.signerKeys.filter((k) => k !== opts.payer)];
  const signers = keys.length;
  for (const ix of opts.instructions) for (const k of [...ix.accounts, ix.program]) if (!keys.includes(k)) keys.push(k);
  const bytes: number[] = [signers, ...new Array(64 * signers).fill(0)];
  bytes.push(0x80, signers, 0, 1);
  bytes.push(keys.length);
  for (const k of keys) bytes.push(...base58Decode(k));
  bytes.push(...new Array(32).fill(5));
  bytes.push(opts.instructions.length);
  for (const ix of opts.instructions) {
    bytes.push(keys.indexOf(ix.program), ix.accounts.length, ...ix.accounts.map((a) => keys.indexOf(a)));
    bytes.push(ix.data.length, ...ix.data);
  }
  bytes.push(0);
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

const budget: Ix = { program: COMPUTE_BUDGET, accounts: [], data: [2, 0x40, 0x0d, 0x03, 0x00] };
const join: Ix = { program: PACT, accounts: [USER, PDA], data: [...JOIN, 7] };
const details = (overrides: Record<string, unknown> = {}) => ({
  feePayer: GAS,
  sponsored: true,
  programs: [PACT],
  instructions: [{ programId: PACT, discriminator: JOIN_HEX }],
  ...overrides,
});
const check = (payload: string, d: Record<string, unknown> = details()) =>
  checkSolanaRequest(payload, { operation: 'program_call', details: d, signWith: USER });

test('a sponsored call to an allowlisted program, as stated, is approved', () => {
  const payload = serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, join] });
  assert.deepEqual(check(payload), { ok: true });
});

test('an unsponsored call is paid by the wallet itself', () => {
  const payload = serialize({ payer: USER, signerKeys: [], instructions: [budget, join] });
  assert.deepEqual(check(payload, details({ feePayer: USER, sponsored: false })), { ok: true });
  // Paid by another account without saying it is sponsored.
  const paid = serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, join] });
  assert.equal(check(paid, details({ sponsored: false })).ok, false);
});

test('a direct System or token transfer next to the call is refused', () => {
  const transfer: Ix = { program: SYSTEM, accounts: [USER, STRANGER], data: [2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] };
  const withTransfer = serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, join, transfer] });
  assert.equal(
    check(
      withTransfer,
      details({ instructions: [...details().instructions, { programId: SYSTEM, discriminator: '0200000001000000' }] }),
    ).ok,
    false,
  );
  const approve: Ix = { program: TOKEN, accounts: [PDA, STRANGER, USER], data: [4, 1, 0, 0, 0, 0, 0, 0, 0] };
  const withApprove = serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, approve] });
  assert.equal(
    check(withApprove, details({ programs: [TOKEN], instructions: [{ programId: TOKEN, discriminator: '0401000000000000' }] }))
      .ok,
    false,
  );
});

test('an instruction the request does not state, or a program it does not name, is refused', () => {
  const extra = serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, join, join] });
  assert.equal(check(extra).ok, false);
  const other: Ix = { program: STRANGER, accounts: [USER], data: [...JOIN] };
  const swapped = serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, other] });
  assert.equal(check(swapped, details({ instructions: [{ programId: STRANGER, discriminator: JOIN_HEX }] })).ok, false);
  const otherData = serialize({
    payer: GAS,
    signerKeys: [USER],
    instructions: [budget, { ...join, data: [9, 9, 9, 9, 9, 9, 9, 9] }],
  });
  assert.equal(check(otherData).ok, false);
});

test('a signer other than the wallet and the payer is refused', () => {
  const payload = serialize({ payer: GAS, signerKeys: [USER, STRANGER], instructions: [budget, join] });
  assert.match(String((check(payload) as { reason?: string }).reason), /signer other than the wallet/);
});

test("the wallet's own token account may be created next to the call, never someone else's", () => {
  const own: Ix = { program: ATA_PROGRAM, accounts: [USER, key(9), USER, key(10), SYSTEM, TOKEN], data: [1] };
  const stated = details({
    instructions: [{ programId: ATA_PROGRAM, discriminator: '01' }, ...details().instructions],
  });
  assert.deepEqual(check(serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, own, join] }), stated), {
    ok: true,
  });
  const theirs: Ix = { ...own, accounts: [USER, key(9), STRANGER, key(10), SYSTEM, TOKEN] };
  assert.equal(check(serialize({ payer: GAS, signerKeys: [USER], instructions: [budget, theirs, join] }), stated).ok, false);
});

test('under a confirmation window, a program call that takes nothing from the wallet moves $0; one that takes anything asks', async () => {
  const { usdValueOf } = await import('../src/lib/confirmation');
  const request = (walletChanges?: unknown) => ({
    kind: 'build_sign_submit' as const,
    network: 'SOLANA' as const,
    operation: 'program_call',
    details: walletChanges === undefined ? {} : { walletChanges },
  });
  assert.equal(usdValueOf(request([]), []), 0);
  assert.equal(usdValueOf(request([{ mint: 'SOL', change: '1500' }]), []), 0);
  assert.equal(usdValueOf(request([{ mint: 'SOL', change: '-1500' }]), []), null);
  assert.equal(usdValueOf(request(), []), null);
});

test('the placeholder payer is the address the platform replaces: sha256("pollar:solana:fee-payer")', async () => {
  const { SOLANA_FEE_PAYER } = await import('../src/lib/solana-program');
  const { sha256 } = await import('@noble/hashes/sha2');
  assert.equal(SOLANA_FEE_PAYER, base58Of(sha256(new TextEncoder().encode('pollar:solana:fee-payer'))));
});

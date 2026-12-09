/**
 * The EVM address of a Hedera account, from its id: `0.0.N` -> `0x` + N in hex,
 * left-padded to 20 bytes (the "long-zero" address). Hedera routes a transfer to
 * this address to the account whether or not it also has an alias, so an EVM
 * wallet such as MetaMask can pay a Pollar Hedera wallet through it. Null when
 * `accountId` is not a `0.0.N` id.
 */
export function hederaEvmAddress(accountId: string): string | null {
  const match = /^0\.0\.(\d{1,19})$/.exec(accountId);
  if (!match) return null;
  const num = BigInt(match[1]!);
  if (num >= 1n << 64n) return null;
  return `0x${num.toString(16).padStart(40, '0')}`;
}

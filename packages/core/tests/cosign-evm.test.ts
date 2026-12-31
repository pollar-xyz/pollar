// The device's reading of a Polygon co-sign request. Pure: no network, no keys.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root):
//   node --import tsx --test tests/*.test.ts
// The vectors were serialized with viem's serializeTransaction.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkEvmRequest, decodeUnsignedEip1559, recognizeEvmCall } from '../src/cosign/evm';
import { EVM_CHAIN_INFO, EVM_CHAINS } from '../src/lib/evm-chains';
import { hexToBytes } from '../src/cosign/encoding';

const USDC = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359';
const TOKEN_MESSENGER = '0x28b5a0e9c621a5badaa536219b3a228c8168cf5d';
// approve(TokenMessengerV2, 996000) on Polygon USDC, chain 137, nonce 7.
const APPROVE_DATA =
  '0x095ea7b300000000000000000000000028b5a0e9c621a5badaa536219b3a228c8168cf5d00000000000000000000000000000000000000000000000000000000000f32a0';
const APPROVE_TX =
  '0x02f86f8189078506fc23ac00850df847580082fde8943c499c542cef5e3811e1192ce70d8cc03d5c335980b844' + APPROVE_DATA.slice(2) + 'c0';
// 1000 wei of POL to 0x4444..., chain 137, nonce 0.
const NATIVE_TX = '0x02e281898001028252089444444444444444444444444444444444444444448203e880c0';
const MAINNET = 'Public Global Stellar Network ; September 2015';

test('an unsigned EIP-1559 transaction decodes field by field, with or without 0x', () => {
  for (const hex of [APPROVE_TX, APPROVE_TX.slice(2)]) {
    const tx = decodeUnsignedEip1559(hex);
    assert.equal(tx.chainId, 137n);
    assert.equal(tx.nonce, 7n);
    assert.equal(tx.maxPriorityFeePerGas, 30_000_000_000n);
    assert.equal(tx.maxFeePerGas, 60_000_000_000n);
    assert.equal(tx.gas, 65_000n);
    assert.equal(tx.to, USDC);
    assert.equal(tx.value, 0n);
    assert.equal(tx.data, APPROVE_DATA);
    assert.equal(tx.accessListLength, 0);
  }
  const native = decodeUnsignedEip1559(NATIVE_TX);
  assert.equal(native.value, 1000n);
  assert.equal(native.data, '0x');
});

test('anything that is not an unsigned type-2 transaction is refused', () => {
  assert.throws(() => decodeUnsignedEip1559('0x01' + APPROVE_TX.slice(4)), /type-2/);
  assert.throws(() => decodeUnsignedEip1559(APPROVE_TX + '00'), /trailing/);
  assert.throws(() => decodeUnsignedEip1559(APPROVE_TX.slice(0, 40)), /past the end|unexpected end/);
});

test('only the calls the platform asks for are recognized', () => {
  assert.deepEqual(recognizeEvmCall({ to: USDC, value: 0n, data: APPROVE_DATA }), { ok: true, kind: 'erc20_approve' });
  assert.deepEqual(recognizeEvmCall({ to: USDC, value: 5n, data: '0x' }), { ok: true, kind: 'native_transfer' });
  assert.equal(recognizeEvmCall({ to: USDC, value: 0n, data: '0xdeadbeef' + '00'.repeat(64) }).ok, false);
  assert.equal(recognizeEvmCall({ to: USDC, value: 1n, data: APPROVE_DATA }).ok, false, 'a call that also sends POL');
  assert.equal(recognizeEvmCall({ to: null, value: 0n, data: APPROVE_DATA }).ok, false, 'a contract creation');
  assert.equal(recognizeEvmCall({ to: USDC, value: 0n, data: APPROVE_DATA.slice(0, -2) }).ok, false, 'truncated arguments');
});

test('a request is approved only when its payload makes exactly the call it describes, on this network', () => {
  const details = { to: USDC, value: '0', data: APPROVE_DATA };
  const ok = checkEvmRequest(APPROVE_TX.slice(2), details, 'POLYGON', MAINNET);
  assert.equal(ok.ok, true);

  assert.equal(
    checkEvmRequest(APPROVE_TX, { ...details, to: TOKEN_MESSENGER }, 'POLYGON', MAINNET).ok,
    false,
    'another destination',
  );
  assert.equal(checkEvmRequest(APPROVE_TX, { ...details, value: '1' }, 'POLYGON', MAINNET).ok, false, 'another value');
  assert.equal(
    checkEvmRequest(APPROVE_TX, { ...details, data: APPROVE_DATA.replace('f32a0', 'f32a1') }, 'POLYGON', MAINNET).ok,
    false,
  );
  assert.equal(checkEvmRequest(APPROVE_TX, {}, 'POLYGON', MAINNET).ok, false, 'a request that states no call');
  assert.equal(checkEvmRequest(APPROVE_TX, details, 'POLYGON', 'Test SDF Network ; September 2015').ok, false);
});

/** An unsigned EIP-1559 transfer of 1000 wei, with the gas limit and the fee cap given. */
function nativeTransfer(gas: bigint, maxFeePerGas: bigint, chainId = 137n): string {
  const uint = (value: bigint) => {
    if (value === 0n) return '80';
    const hex = value.toString(16);
    const even = hex.length % 2 ? `0${hex}` : hex;
    return even.length === 2 && parseInt(even, 16) < 0x80 ? even : (0x80 + even.length / 2).toString(16) + even;
  };
  const fields = [
    uint(chainId),
    uint(0n),
    uint(1n),
    uint(maxFeePerGas),
    uint(gas),
    `94${'44'.repeat(20)}`,
    uint(1000n),
    '80',
    'c0',
  ].join('');
  const length = fields.length / 2;
  const head = length < 56 ? (0xc0 + length).toString(16) : `f8${length.toString(16).padStart(2, '0')}`;
  return `0x02${head}${fields}`;
}

test('a fee above the device ceiling is refused, whatever the request says', () => {
  const CAP = EVM_CHAIN_INFO.POLYGON.maxFeeWei;
  const details = { to: `0x${'44'.repeat(20)}`, value: '1000', data: '0x' };
  // 21000 gas at 500 gwei: 0.0105 POL.
  assert.equal(checkEvmRequest(nativeTransfer(21_000n, 500_000_000_000n), details, 'POLYGON', MAINNET).ok, true);
  // The ceiling itself passes; one wei of gas price more does not.
  const gas = 1_000_000n;
  assert.equal(checkEvmRequest(nativeTransfer(gas, CAP / gas), details, 'POLYGON', MAINNET).ok, true);
  const above = checkEvmRequest(nativeTransfer(gas, CAP / gas + 1n), details, 'POLYGON', MAINNET);
  assert.equal(above.ok, false);
  // Custody's own cap (EVM_MAX_TX_FEE_WEI): 0.5 POL.
  assert.equal(CAP, 500_000_000_000_000_000n);
  assert.match((above as { reason: string }).reason, /above the 500000000000000000 cap/);
  // A gas limit that would burn the whole balance at an ordinary price.
  assert.equal(checkEvmRequest(nativeTransfer(900_000_000n, 60_000_000_000n), details, 'POLYGON', MAINNET).ok, false);
});

test('each EVM chain signs only its own chain id, on the network of the app', () => {
  const details = { to: `0x${'44'.repeat(20)}`, value: '1000', data: '0x' };
  const signedFor = (chainId: bigint) => nativeTransfer(21_000n, 1_000_000_000n, chainId);
  const TESTNET = 'Test SDF Network ; September 2015';
  for (const chain of EVM_CHAINS) {
    const { mainnet, testnet } = EVM_CHAIN_INFO[chain].chainId;
    assert.equal(checkEvmRequest(signedFor(BigInt(mainnet)), details, chain, MAINNET).ok, true, chain);
    assert.equal(checkEvmRequest(signedFor(BigInt(testnet)), details, chain, TESTNET).ok, true, chain);
    // The same address holds funds on every EVM chain, so a request must never carry another chain's transaction.
    for (const other of EVM_CHAINS.filter((c) => c !== chain)) {
      assert.equal(
        checkEvmRequest(signedFor(BigInt(EVM_CHAIN_INFO[other].chainId.mainnet)), details, chain, MAINNET).ok,
        false,
      );
    }
    assert.equal(checkEvmRequest(signedFor(BigInt(testnet)), details, chain, MAINNET).ok, false, `${chain} testnet on mainnet`);
  }
});

test('a fee that is cents in POL is refused in ETH', () => {
  const details = { to: `0x${'44'.repeat(20)}`, value: '1000', data: '0x' };
  // 0.1 of the native token.
  const costly = (chainId: bigint) => nativeTransfer(1_000_000n, 100_000_000_000n, chainId);
  assert.equal(checkEvmRequest(costly(137n), details, 'POLYGON', MAINNET).ok, true);
  assert.equal(checkEvmRequest(costly(8453n), details, 'BASE', MAINNET).ok, false);
});

test('a string that is not hex is refused, not read as zeros', () => {
  assert.deepEqual([...hexToBytes('00ff10')], [0, 255, 16]);
  assert.deepEqual([...hexToBytes('')], []);
  assert.throws(() => hexToBytes('zz01'), /not hex/);
  assert.throws(() => hexToBytes('0x01'), /not hex/);
  assert.throws(() => hexToBytes('abc'), /odd length/);
});

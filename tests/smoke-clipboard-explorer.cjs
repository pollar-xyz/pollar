// Two web helpers the modals share, transpiled from source: the clipboard
// write that takes a card number or a CVC off again after its time, and the
// explorer a transaction hash opens.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, scope = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = { exports: {}, setTimeout, clearTimeout, require: () => ({}), ...scope };
  vm.runInNewContext(output, context);
  return context.exports;
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  // --- The clipboard ---
  const clipboardOf = ({ read }) => {
    const state = { held: '', reads: 0 };
    const navigator = {
      clipboard: {
        writeText: async (text) => {
          state.held = text;
        },
        readText: async () => {
          state.reads++;
          return state.held;
        },
      },
      permissions: {
        query: async ({ name }) => {
          assert.equal(name, 'clipboard-read');
          return { state: read };
        },
      },
    };
    return { state, ...load('packages/react/src/clipboard.ts', { navigator }) };
  };

  {
    const { state, writeClipboard, SECRET_CLIPBOARD_MS } = clipboardOf({ read: 'granted' });
    assert.equal(SECRET_CLIPBOARD_MS, 60_000, 'a secret stays 60 seconds');
    await writeClipboard('4111111111111111', { clearAfterMs: 20 });
    assert.equal(state.held, '4111111111111111');
    await wait(60);
    assert.equal(state.held, '', 'the card number is taken off after its time');

    await writeClipboard('123', { clearAfterMs: 20 });
    state.held = 'copied in another tab';
    await wait(60);
    assert.equal(state.held, 'copied in another tab', 'a clipboard that holds something else is left alone');

    await writeClipboard('GADDRESS');
    await wait(40);
    assert.equal(state.held, 'GADDRESS', 'a plain copy is never cleared');
  }

  {
    // Reading would ask the user for permission: it is not read, and the SDK's own last write decides.
    const { state, writeClipboard } = clipboardOf({ read: 'prompt' });
    await writeClipboard('4111111111111111', { clearAfterMs: 20 });
    await wait(60);
    assert.equal(state.reads, 0, 'no read without a granted permission');
    assert.equal(state.held, '', 'cleared while it is the last value the SDK wrote');

    await writeClipboard('123', { clearAfterMs: 20 });
    await writeClipboard('GADDRESS');
    await wait(60);
    assert.equal(state.held, 'GADDRESS', 'a later copy from a modal is left alone');
  }

  {
    // A browser that refuses the clear (an unfocused document) throws nothing.
    let writes = 0;
    const navigator = {
      clipboard: {
        writeText: async () => {
          if (++writes > 1) throw new Error('Document is not focused.');
        },
      },
    };
    const rejections = [];
    const onRejection = (reason) => rejections.push(reason);
    process.on('unhandledRejection', onRejection);
    const { writeClipboard } = load('packages/react/src/clipboard.ts', { navigator });
    await writeClipboard('123', { clearAfterMs: 10 });
    await wait(50);
    process.off('unhandledRejection', onRejection);
    assert.equal(writes, 2, 'the clear was tried');
    assert.deepEqual(rejections, [], 'a refused clear rejects nothing');
    await assert.rejects(load('packages/react/src/clipboard.ts', { navigator: {} }).writeClipboard('x'), /clipboard/);
  }

  // --- The explorer of a hash ---
  {
    const React = require('react');
    const core = require('../packages/core');
    const { chainOfTxHash, explorerTxUrl } = load('packages/react/src/components/commons.tsx', {
      require: (id) =>
        id === 'react' ? React : id === 'react/jsx-runtime' ? require('react/jsx-runtime') : id === '@pollar/core' ? core : {},
    });
    const stellar = 'ab'.repeat(32);
    const solana = '5'.repeat(87);
    assert.equal(chainOfTxHash(stellar), 'STELLAR');
    assert.equal(chainOfTxHash(`0x${stellar}`), 'POLYGON');
    assert.equal(chainOfTxHash(solana), 'SOLANA');
    assert.equal(chainOfTxHash('0.0.1234@1700000000.123456789'), 'HEDERA');
    assert.equal(chainOfTxHash('something else'), 'STELLAR', 'an unknown shape reads as Stellar');
    assert.equal(
      explorerTxUrl(chainOfTxHash(solana), solana, 'testnet'),
      `https://explorer.solana.com/tx/${solana}?cluster=devnet`,
    );
    assert.equal(
      explorerTxUrl(chainOfTxHash(`0x${stellar}`), `0x${stellar}`, 'mainnet'),
      `https://polygonscan.com/tx/0x${stellar}`,
    );
    assert.equal(
      explorerTxUrl('BASE', `0x${stellar}`, 'testnet'),
      `https://sepolia.basescan.org/tx/0x${stellar}`,
      'an EVM hash opens on the chain its caller names',
    );
    assert.equal(
      explorerTxUrl(chainOfTxHash('0.0.1234@1700000000.123456789'), '0.0.1234@1700000000.123456789', 'testnet'),
      'https://hashscan.io/testnet/transaction/0.0.1234-1700000000-123456789',
    );
    assert.equal(
      explorerTxUrl(chainOfTxHash(stellar), stellar, 'mainnet'),
      `https://stellar.expert/explorer/public/tx/${stellar}`,
    );
  }

  console.log('web clipboard (timed clear of a secret) and the explorer of a transaction hash passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

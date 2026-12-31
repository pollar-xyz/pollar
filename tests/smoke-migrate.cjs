const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { migrate, TARGET_VERSION } = require('../packages/migrate/dist/index.js');

const CLI = path.join(__dirname, '..', 'packages/migrate/dist/cli.js');

// The list of 0.12 exports the CLI checks imports against matches the build.
execFileSync(process.execPath, [path.join(__dirname, '..', 'packages/migrate/scripts/generate-exports.cjs'), '--check'], {
  stdio: 'inherit',
});

// The release the tool upgrades to is the one this checkout builds. A release candidate
// carries its `-rc.N` in the manifests only.
for (const name of ['core', 'migrate']) {
  const { version } = require(`../packages/${name}/package.json`);
  assert.equal(version.split('-')[0], TARGET_VERSION, `packages/${name} is ${version}, the tool targets ${TARGET_VERSION}`);
}

const roots = [];
process.on('exit', () => {
  for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true });
});

function project(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pollar-migrate-'));
  roots.push(root);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}

const PACKAGE_053 = `{
  "name": "app",
  "dependencies": {
    "@pollar/core": "^0.5.3",
    "@pollar/react": "^0.5.3",
    "@pollar/privy-adapter": "^0.7.0",
    "react": "^19.0.0"
  }
}
`;

const APP_053 = `import { PollarProvider, usePollar } from '@pollar/react';
import type { EscrowAdapter, RampsQuoteQuery } from '@pollar/core';
import { stellarWalletsKit } from '@pollar/stellar-wallets-kit-adapter';

const escrow: EscrowAdapter = {};

export function App() {
  return (
    <PollarProvider config={{ apiKey: 'pub_x', baseUrl: 'https://sdk.api.pollar.xyz/v1', walletAdapter: stellarWalletsKit() }}>
      <Wallet />
    </PollarProvider>
  );
}

function Wallet() {
  const {
    walletAddress,
    transaction,
    getClient,
  } = usePollar();
  const pollar = usePollar();
  const client = getClient();
  client.getRampsQuote({} as RampsQuoteQuery);
  client.loginWallet('freighter');
  client.setTrustline(asset, { sponsored: true });
  const pk = client.getAuthState().session.wallet.publicKey;
  const mail = session.data.mail;
  pollar.openRampWidget();
  return <p>{walletAddress}{transaction.step}{pk}{mail}{String(escrow)}</p>;
}
`;

const APP_FIXED = `import { PollarProvider, usePollar } from '@pollar/react';
import type { PollarAdapter, RampsQuoteQuery } from '@pollar/core';
import { stellarWalletsKitAdapters } from '@pollar/stellar-wallets-kit-adapter';

const escrow: PollarAdapter = {};

export function App() {
  return (
    <PollarProvider client={{ apiKey: 'pub_x', baseUrl: 'https://sdk.api.pollar.xyz', walletAdapters: stellarWalletsKitAdapters() }}>
      <Wallet />
    </PollarProvider>
  );
}

function Wallet() {
  const {
    tx: transaction,
    getClient,
    wallet,
  } = usePollar();
  const walletAddress = wallet?.address ?? '';
  const pollar = usePollar();
  const client = getClient();
  client.getRampsQuote({} as RampsQuoteQuery);
  client.login({ provider: 'freighter' });
  client.setTrustline(asset);
  const pk = client.getAuthState().session.wallet.address;
  const mail = session.data.mail;
  pollar.openRampModal();
  return <p>{walletAddress}{transaction.step}{pk}{mail}{String(escrow)}</p>;
}
`;

// An internal @pollar/* workspace is not the SDK, and a baseUrl outside the
// Pollar client configuration belongs to another service.
const UNRELATED = `import { Page } from '@pollar/web-kit/ui';
const providers = { STEREUM: { baseUrl: 'https://api.stereum.tech/api/v1' } };
const name = session.data.first_name;
`;

const UNRELATED_IN_SDK_FILE = `import { PollarClient } from '@pollar/core';
const stereum = { baseUrl: 'https://api.stereum.tech/api/v1' };
const client = new PollarClient({ apiKey: 'pub_x' });
const ok = info.balance !== null && Number(info.balance) > 0;
`;

const root = project({
  'package.json': PACKAGE_053,
  'src/App.tsx': APP_053,
  'src/unrelated.ts': UNRELATED,
  'src/headless.ts': UNRELATED_IN_SDK_FILE,
  'node_modules/ignored/index.ts': "import { loginWallet } from '@pollar/core';",
});

const report = migrate({ root });
assert.equal(report.from, '0.5.3', 'the release is read from package.json without node_modules');
const rules = new Set(report.findings.map((f) => f.rule));
for (const id of [
  'package-versions',
  'package-unsupported',
  'adapter-type-renames',
  'ramps-v3',
  'stellar-wallets-kit-factory',
  'provider-config-prop',
  'base-url-version',
  'wallet-adapter-array',
  'stellar-wallets-kit-network',
  'context-wallet-fields',
  'login-wallet',
  'trustline-sponsored-flag',
  'session-wallet-public-key',
  'session-profile-data',
  'react-context-renames',
]) {
  assert.ok(rules.has(id), `expected a ${id} finding`);
}
assert.ok(
  report.findings.every((f) => f.file !== path.join('src', 'unrelated.ts')),
  'a file that imports no SDK package yields no finding',
);
assert.ok(
  !report.findings.some((f) => f.file === path.join('src', 'headless.ts') && f.rule !== 'confirmation-handler'),
  "another service's baseUrl and a null-checked balance are left alone",
);
assert.ok(
  report.findings.every((f) => !f.file.startsWith('node_modules')),
  'node_modules is not scanned',
);
assert.equal(fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8'), APP_053, 'a report without fix writes nothing');

const fixed = migrate({ root, fix: true });
assert.equal(fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8'), APP_FIXED);
assert.match(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), /"@pollar\/core": "\^0\.12\.1"/);
assert.match(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), /"@pollar\/privy-adapter": "\^0\.7\.0"/);
assert.equal(fs.readFileSync(path.join(root, 'src/unrelated.ts'), 'utf8'), UNRELATED);
assert.equal(fs.readFileSync(path.join(root, 'src/headless.ts'), 'utf8'), UNRELATED_IN_SDK_FILE);
assert.ok(fixed.findings.some((f) => f.status === 'fixed'));

// Running it again finds nothing left to fix: the fixes are idempotent.
const again = migrate({ root, from: '0.5.3', fix: true });
assert.equal(again.findings.filter((f) => f.status !== 'manual').length, 0);
assert.equal(fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8'), APP_FIXED);

// Rules are gated by the release: with `from` on 0.12 no code rule applies, whatever the
// code says. What is left is the package that has no 0.12 release.
assert.deepEqual(
  migrate({ root, from: '0.12.0' }).findings.map((f) => f.rule),
  ['package-unsupported'],
);
fs.writeFileSync(path.join(root, 'src/App.tsx'), APP_053);
assert.deepEqual(
  migrate({ root, from: '0.12.0' }).findings.map((f) => f.rule),
  ['package-unsupported'],
  'the unfixed code yields no code finding either once the release is 0.12',
);

// The demo scaffolding left @pollar/react-native in 0.12.1: an app on 0.12.0 that imports it is told so,
// name by name, and what the package still exports is not reported.
const NATIVE_DEMO_APP = `import { AppShell, FeatureCatalog, FeaturePanel, WalletButton, type AuthModalProps } from '@pollar/react-native';
export const Shell = AppShell;
`;
const nativeDemo = project({
  'package.json': '{ "dependencies": { "@pollar/core": "^0.12.0", "@pollar/react-native": "^0.12.0" } }',
  'src/Shell.tsx': NATIVE_DEMO_APP,
});
const nativeDemoFindings = migrate({ root: nativeDemo }).findings.filter((f) => f.file === path.join('src', 'Shell.tsx'));
assert.deepEqual(
  nativeDemoFindings.map((f) => [f.rule, f.status, f.message.split('`')[1]]),
  [
    ['react-native-demo-removed', 'manual', 'AppShell'],
    ['react-native-demo-removed', 'manual', 'FeatureCatalog'],
    ['react-native-demo-removed', 'manual', 'AuthModalProps'],
  ],
);
assert.match(nativeDemoFindings[0].message, /openSendModal\(\)/);
assert.ok(
  !migrate({ root: nativeDemo, from: '0.12.1' }).findings.some((f) => f.rule === 'react-native-demo-removed'),
  'an app already on 0.12.1 has made the change',
);

// `awaiting_cosign` came in 0.11.5: an app between 0.7.2 and 0.11.4 already handles the 0.7.2 steps and is
// told about that one alone; a switch that has the case, or a default, is left alone.
const TX_SWITCH_APP = `import { usePollar } from '@pollar/react';
export function label(tx: ReturnType<typeof usePollar>['tx']) {
  switch (tx.step) {
    case 'building':
      return 'Building';
    case 'signing':
      return 'Signing';
  }
  switch (tx.step) {
    case 'building':
      return 'Building';
    case 'awaiting_cosign':
      return 'Approve on your device';
  }
  switch (tx.step) {
    case 'signing':
      return 'Signing';
    default:
      return '';
  }
}
`;
const txSwitch = project({
  'package.json': '{ "dependencies": { "@pollar/core": "^0.11.4", "@pollar/react": "^0.11.4" } }',
  'src/label.ts': TX_SWITCH_APP,
});
const stepFindings = (from) =>
  migrate({ root: txSwitch, ...(from ? { from } : {}) })
    .findings.filter((f) => f.rule.startsWith('transaction-state'))
    .map((f) => [f.rule, f.line]);
assert.deepEqual(stepFindings(), [['transaction-state-awaiting-cosign', 3]], 'an app on 0.11.4 hears about awaiting_cosign');
assert.deepEqual(stepFindings('0.8.0'), [['transaction-state-awaiting-cosign', 3]]);
assert.deepEqual(stepFindings('0.11.5'), [], 'an app on 0.11.5 has the step');
assert.deepEqual(
  stepFindings('0.7.0'),
  [
    ['transaction-state-steps', 3],
    ['transaction-state-awaiting-cosign', 3],
    ['transaction-state-steps', 9],
  ],
  'an app before 0.7.2 hears about both, each once',
);

// A headless app (no provider to render the prompt) is told to answer confirmations.
const headless = project({
  'package.json': '{ "dependencies": { "@pollar/core": "^0.11.5" } }',
  'src/headless.ts': UNRELATED_IN_SDK_FILE,
});
const headlessReport = migrate({ root: headless });
assert.equal(headlessReport.from, '0.11.5');
assert.deepEqual(headlessReport.findings.map((f) => f.rule).sort(), ['confirmation-handler', 'package-versions']);
fs.writeFileSync(path.join(headless, 'src/prompt.ts'), 'client.onConfirmationRequest(() => {});');
assert.ok(!migrate({ root: headless }).findings.some((f) => f.rule === 'confirmation-handler'));

// `wallet.publicKey` is the SDK's only on a session. Anchor's provider and a wallet
// adapter's hook name a wallet's key the same way and are left as they are.
const SOLANA_APP = `import { PollarClient } from '@pollar/core';
import { AnchorProvider } from '@coral-xyz/anchor';
const provider = new AnchorProvider(connection, anchorWallet, {});
const payer = provider.wallet.publicKey;
const other = anchorWallet.wallet.publicKey;
const mine = state.session.wallet.publicKey;
const also = session!.wallet.publicKey;
`;
const solana = project({
  'package.json': '{ "dependencies": { "@pollar/core": "^0.8.0" } }',
  'src/anchor.ts': SOLANA_APP,
});
const publicKeyFindings = migrate({ root: solana, fix: true }).findings.filter((f) => f.rule === 'session-wallet-public-key');
assert.deepEqual(
  publicKeyFindings.map((f) => f.line),
  [6, 7],
  'only the session lines are reported',
);
assert.equal(
  fs.readFileSync(path.join(solana, 'src/anchor.ts'), 'utf8'),
  SOLANA_APP.replace('state.session.wallet.publicKey', 'state.session.wallet.address').replace(
    'session!.wallet.publicKey',
    'session!.wallet.address',
  ),
);

// A range that already accepts the target is left alone, in any dependency field, and a
// peer range that does not is reported for its author and never rewritten.
const LIBRARY = `{
  "name": "my-adapter",
  "dependencies": {
    "@pollar/react": "^0.12.0"
  },
  "devDependencies": {
    "@pollar/core": ">=0.10.0"
  },
  "peerDependencies": {
    "@pollar/core": "^0.11.2 || ^0.12.0",
    "@pollar/react-native": "0.12.x",
    "@pollar/stellar-wallets-kit-adapter": "^0.11.2"
  }
}
`;
const library = project({ 'package.json': LIBRARY });
const libraryReport = migrate({ root: library, fix: true });
assert.deepEqual(
  libraryReport.findings.map((f) => [f.rule, f.status, f.line]),
  [['package-versions', 'manual', 12]],
  'only the peer range that stops at 0.11 is reported, as manual',
);
assert.equal(fs.readFileSync(path.join(library, 'package.json'), 'utf8'), LIBRARY, 'no range is rewritten');
assert.deepEqual(libraryReport.changedFiles, []);

// A package left behind is reported after core moved: the package rules do not depend on
// the release detected.
const behind = project({
  'package.json':
    '{ "dependencies": { "@pollar/core": "^0.12.0-rc.1", "@pollar/stellar-wallets-kit-adapter": "^0.10.0", "@pollar/accesly-adapter": "^0.10.1" } }',
});
const behindReport = migrate({ root: behind });
assert.equal(behindReport.from, '0.12.0');
assert.deepEqual(
  behindReport.findings.map((f) => [f.rule, f.status]),
  [
    ['package-versions', 'fixable'],
    ['package-unsupported', 'manual'],
  ],
);
assert.match(behindReport.findings[0].message, /stellar-wallets-kit-adapter/);

// The command line: 0 when the report ran, 1 with --check while something is left, 2 when
// there is nothing to read.
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
assert.equal(cli(behind).status, 0, 'a report with findings exits 0 without --check');
assert.equal(cli(behind, '--check').status, 1);
const checked = cli(behind, '--check', '--json');
assert.equal(checked.status, 1);
assert.equal(JSON.parse(checked.stdout).to, TARGET_VERSION);
const missing = cli(path.join(behind, 'no-such-dir'));
assert.equal(missing.status, 2);
assert.match(missing.stderr, /is not a directory/);
const empty = project({ 'src/index.ts': 'export {};' });
assert.equal(cli(empty).status, 2, 'a directory without a package.json is not an app');
const current = project({ 'package.json': '{ "dependencies": { "@pollar/core": "^0.12.1", "@pollar/react": "^0.12.0" } }' });
assert.equal(cli(current, '--check').status, 0, 'nothing left exits 0');
assert.equal(cli(current, '--from', 'latest').status, 2);

console.log('pollar-migrate: 0.5.3 app reported, fixed idempotently, unrelated code untouched.');

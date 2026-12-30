// Runs every smoke test in order and stops at the first one that fails, with its
// exit code. `npm run test:smoke` builds the packages first (`pretest:smoke`).
// tests/README.md says what each file covers.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const STEPS = [
  ['node', 'tests/smoke-keys.cjs'],
  ['node', 'tests/smoke-client.cjs'],
  ['node', 'tests/smoke-api-v3.cjs'],
  ['node', 'tests/smoke-wallet-less.cjs'],
  ['node', 'tests/smoke-rail-wallets.cjs'],
  ['node', 'tests/smoke-send-payment.cjs'],
  ['node', 'tests/smoke-solana-swap.cjs'],
  ['node', 'tests/smoke-solana-earn-swap.cjs'],
  ['node', 'tests/smoke-earn-review.cjs'],
  ['node', 'tests/smoke-tx-review.cjs'],
  ['node', 'tests/smoke-card-funding-solana.cjs'],
  ['node', 'tests/smoke-bridge.cjs'],
  ['node', 'tests/smoke-bridge-modal.cjs'],
  ['node', 'tests/smoke-rn-bridge-modal.cjs'],
  ['node', 'tests/smoke-send-create-account.cjs'],
  ['node', 'tests/smoke-cosign.cjs'],
  ['node', 'tests/smoke-cosign-third-party.cjs'],
  ['node', 'tests/smoke-cosign-modal.cjs'],
  ['node', 'tests/smoke-providers.cjs'],
  ['node', 'tests/smoke-session-races.cjs'],
  ['node', 'tests/smoke-resume.cjs'],
  ['node', '--expose-gc', 'tests/smoke-lifecycle.cjs'],
  ['node', 'tests/smoke-invariants.cjs'],
  ['node', 'tests/smoke-cross-document.cjs'],
  ['node', 'tests/smoke-react.cjs'],
  ['node', 'tests/smoke-react-suspense.cjs'],
  ['node', 'tests/smoke-card-secrets.cjs'],
  ['node', 'tests/smoke-card-stage.cjs'],
  ['node', 'tests/smoke-registration-fix.cjs'],
  ['node', 'tests/smoke-provider-registration.cjs'],
  ['node', 'tests/smoke-form-fields.cjs'],
  ['node', 'tests/smoke-kyc.cjs'],
  ['node', 'tests/smoke-kyc-modal.cjs'],
  ['node', 'tests/smoke-email-code-input.cjs'],
  ['node', 'tests/smoke-login-modal.cjs'],
  ['node', 'tests/smoke-passkey.cjs'],
  ['node', 'tests/smoke-rn-kyc.cjs'],
  ['node', 'tests/smoke-rn-adapters.cjs'],
  ['node', 'tests/smoke-wallet-adapters.cjs'],
  ['node', 'tests/smoke-rn-ramp.cjs'],
  ['node', 'tests/smoke-rn-modal-options.cjs'],
  ['node', 'tests/smoke-ramp-chain-types.cjs'],
  ['node', 'tests/smoke-template-props.cjs'],
  ['node', 'tests/smoke-ramp-client.cjs'],
  ['node', 'tests/smoke-ramp-stellar-signing.cjs'],
  ['node', 'tests/smoke-ramp-widget.cjs'],
  ['node', 'tests/smoke-modal-options.cjs'],
  ['node', 'tests/smoke-host-modal-portal.cjs'],
  ['node', 'tests/smoke-modal-keyboard.cjs'],
  ['node', 'tests/smoke-modal-details.cjs'],
  ['node', 'tests/smoke-clipboard-explorer.cjs'],
  ['node', 'tests/smoke-custom-ramp.cjs'],
  ['npm', 'run', 'test:custom-ramp-example'],
  ['node', 'tests/smoke-migrate.cjs'],
  ['node', 'tests/check-comment-ascii.cjs'],
];

const root = path.join(__dirname, '..');
for (const [command, ...args] of STEPS) {
  const options = { cwd: root, stdio: 'inherit' };
  const result =
    command === 'node'
      ? spawnSync(process.execPath, args, options)
      : spawnSync([command, ...args].join(' '), { ...options, shell: true });
  if (result.status !== 0) {
    console.error(`\ntest:smoke stopped at: ${command} ${args.join(' ')}`);
    process.exit(result.status ?? 1);
  }
}
console.log(`\ntest:smoke: ${STEPS.length} steps passed.`);

# @pollar/migrate

Upgrades an app on any `@pollar` release from 0.5 onwards to 0.12. It reads your code, reports every change the upgrade needs file by file, and applies the mechanical ones for you.

```bash
npx @pollar/migrate            # report only, nothing is written
npx @pollar/migrate --fix      # apply the mechanical changes
```

Each finding links to the section of the [upgrade guide](https://docs.pollar.xyz/docs/guides/upgrade-to-0-12) that explains it.

## What it does

1. Finds every `package.json` and source file (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts`, `.cts`; not `.d.ts`) under the directory, skipping `node_modules`, build output and native folders. Monorepos are covered.
2. Reads the release the app is on from what is installed in `node_modules`, or from the ranges in `package.json`. Pass `--from` to set it yourself.
3. Checks only the files that import an SDK package (`@pollar/core`, `@pollar/react`, `@pollar/react-native` and the adapters), and reports only the changes made after your release. A direct call to SDK API v1 or v2 is looked for in every source file, with or without such an import.

With `--fix` it applies the changes it can make safely:

| Change                                                                                                                                                                                          | Since  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `usePollar()` renames: `transaction` -> `tx`, `openTransactionModal` -> `openTxModal`, `config` -> `appConfig`, `openRampWidget` -> `openRampModal`, `refreshBalance` -> `refreshWalletBalance` | 0.6    |
| `EscrowFn` -> `AdapterFn`, `EscrowAdapter` -> `PollarAdapter`                                                                                                                                   | 0.7    |
| `<PollarProvider config>` -> `client`                                                                                                                                                           | 0.8    |
| `session.wallet.publicKey` -> `session.wallet.address` (only on a `session`: another library's `wallet.publicKey` is left alone)                                                                | 0.9    |
| `usePollar().walletAddress` / `walletType` -> read from `wallet`                                                                                                                                | 0.10   |
| `loginWallet(id)` -> `login({ provider: id })`                                                                                                                                                  | 0.10   |
| `stellarWalletsKit()` -> `stellarWalletsKitAdapters()`, `walletAdapter` -> `walletAdapters`                                                                                                     | 0.10   |
| A `baseUrl` ending in `/v1` or `/v2` -> the origin                                                                                                                                              | 0.11   |
| `setTrustline(asset, { sponsored: true })` -> `setTrustline(asset)`                                                                                                                             | 0.11.1 |
| `@pollar/core`, `react`, `react-native` and the two wallet-adapter ranges in `package.json` that do not accept 0.12.1 -> `^0.12.1`                                                              | 0.12   |

Everything else is reported as **to do**, with what to write instead: removed ramp methods, the user profile that left the session, `styles` on the provider, a missing `network`, nullable balances, a headless app with no confirmation handler, direct calls to SDK API v1 or v2, imports of names 0.12 does not export, a `peerDependencies` range that does not accept 0.12.1 (a library decides how to widen it), and `@pollar/privy-adapter` / `@pollar/accesly-adapter`, which have no 0.12 release. The `package.json` checks run on any release, so a package left behind is reported after the others moved.

The files are written only after every file was read, so a file that cannot be read leaves the project untouched. Commit or stash your work first, so you can review the diff.

## After running it

1. Install the new versions (`npm install`).
2. Make the changes listed as **to do**.
3. Run your type check (`tsc --noEmit`): what is left surfaces there.
4. Test sign-in and a transaction, then deploy.

## Options

| Option             |                                                                     |
| ------------------ | ------------------------------------------------------------------- |
| `[dir]`            | Directory to scan. Defaults to the current one.                     |
| `--fix`            | Write the fixable changes.                                          |
| `--from <version>` | The release the app is on, when it cannot be read from the project. |
| `--json`           | Print the result as JSON, for scripts and coding agents.            |
| `--check`          | Exit with `1` while a fixable or to-do change is left, for CI.      |
| `-h`, `--help`     | Show the help.                                                      |

The exit code is `0` when the report ran, `1` with `--check` while something is left, and `2` when the arguments are wrong, the directory does not exist or it holds no `package.json`.

Once the new versions are installed the detected release is 0.12, and the changes made before it are no longer reported. To check the code again after installing, pass the release the app came from: `npx @pollar/migrate --from 0.5.3`.

## JSON output

```json
{
  "root": "/path/to/app",
  "from": "0.5.3",
  "to": "0.12.1",
  "findings": [
    {
      "rule": "react-context-renames",
      "since": "0.6.0",
      "severity": "error",
      "status": "fixable",
      "file": "src/Wallet.tsx",
      "line": 12,
      "column": 9,
      "message": "In `usePollar()`: `transaction` is `tx` (0.6).",
      "docs": "https://docs.pollar.xyz/docs/guides/upgrade-to-0-12#react-context-renames"
    }
  ],
  "changedFiles": [],
  "notes": ["..."]
}
```

`status` is `fixable` (run with `--fix`), `fixed` or `manual`. The same result is available from code:

```ts
import { migrate } from '@pollar/migrate';

const result = migrate({ root: process.cwd(), fix: false });
```

## License

Apache-2.0. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).

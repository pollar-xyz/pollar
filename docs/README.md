# Docs

The API reference lives with each package, next to the code it documents:

- [`@pollar/core`](../packages/core/README.md) - `PollarClient`, auth flows, transactions, balances, swaps, earn, ramps
- [`@pollar/react`](../packages/react/README.md) - `PollarProvider`, `usePollar()`, components and templates
- [`@pollar/react-native`](../packages/react-native/README.md) - `PollarProvider`, `usePollar()` and modals for React Native
- [`@pollar/privy-adapter`](../packages/privy-adapter/README.md)
- [`@pollar/privy-server-adapter`](../packages/privy-server-adapter/README.md) (discontinued)
- [`@pollar/accesly-adapter`](../packages/accesly-adapter/README.md)
- [`@pollar/stellar-wallets-kit-adapter`](../packages/stellar-wallets-kit-adapter/README.md)
- [`@pollar/solana-wallet-standard-adapter`](../packages/solana-wallet-standard-adapter/README.md)
- [`@pollar/migrate`](../packages/migrate/README.md) - the upgrade CLI

Version history is in [CHANGELOG.md](../CHANGELOG.md); migration steps between
breaking versions are in [UPGRADE.md](../UPGRADE.md). The package READMEs are the
single source of truth for the API.

Development guides:

- [Build a ramp provider with core and run it in Pollar](development/custom-ramp-adapters.md) - the `@pollar/core/ramps` server adapter contract, with the runnable [`examples/custom-ramp`](../examples/custom-ramp)

Architecture decision records (the reasoning behind a design, not a description of the released API):

- [ADR 0001: Ramp API, adapter contract, and transaction lifecycle](adr/0001-ramp-api-and-lifecycle.md) - the proposal the v3 ramp orders API grew from.

Product and integration design records (documentation only):

- [DEV-8: Generic Ramp Adapter and User Experience Design](design/dev-8-ramp-adapter-and-user-experience.md) - frontend journeys, backend responsibilities, adapter contribution model, and review scenarios.

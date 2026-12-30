# Upgrade guide

## 0.12.0 -> 0.12.1

### Passkeys

- Smart wallets are retired. Replace `loginSmartWallet()` with `loginWithPasskey()`
  and `createSmartWallet()` with `signUpWithPasskey()`: they open an account with
  the app's ordinary wallets, not a `C...` contract. In `LoginModalTemplate`,
  `smartWallet`, `onLoginSmartWallet` and `onCreateSmartWallet` are ignored; use
  `passkeyLogin`, `onLoginWithPasskey` and `onSignUpWithPasskey`.
- A user can confirm signatures with a passkey, from the wallet menu or because
  the app requires it (dashboard, Wallets > Settings). From then on they cannot
  sign from an app on an older SDK: upgrade the web and the mobile app together.
- A headless app shows `confirmation.passkey` as "a passkey prompt comes next",
  handles `SDK_PASSKEY_CANCELLED`, and subscribes with `onPasskeySetupRequired`.
- React Native: install `react-native-passkey` and spread `createNativePasskeys({ rpId })`,
  from `@pollar/core/adapters/react-native-passkey`, into the client config.
- `RecoveryPasskeyCeremony.get` receives `userVerification: 'required'` for a
  signature. A ceremony of your own has to pass it on: the server refuses a
  signature made without it.
- `PollarAuthMethod` gains `'passkey'`.

  0.12.1 is mostly additive on 0.12.0: x402 signing with the Pollar wallet
  (`client.stellar.authEntrySigner()`, the auth-entry adapter step), hash memos,
  swaps on Solana (and toward Polygon), Earn on Solana, USDC between the user's
  own wallets (`client.bridge`, `<BridgeModal>`), card funding from Solana and
  from co-signed wallets, modals in English, Spanish and Portuguese that open on
  options, one transaction review in every approval and status screen, and the
  sign-in and KYC inline in a page (`<LoginFlow>`, `<KycFlow>`). The
  [CHANGELOG](./CHANGELOG.md#0121) lists everything. Upgrade `@pollar/core`, `@pollar/react` and
  `@pollar/react-native` together: `@pollar/react@0.12.1` and
  `@pollar/react-native@0.12.1` require `@pollar/core@^0.12.1`. Upgrade the wallet adapters with them:
  `@pollar/stellar-wallets-kit-adapter@0.12.1` and
  `@pollar/solana-wallet-standard-adapter@0.12.1` require `@pollar/core@^0.12.1`
  (their 0.12.0 releases accept core 0.12.1 too), and the kit adapter requires
  `@creit.tech/stellar-wallets-kit@^2.2.0`: an app on kit 2.0 or 2.1 updates the
  kit in the same install.
  `@pollar/privy-adapter` has no 0.12 release yet, and `@pollar/accesly-adapter`
  is deprecated and has no 0.12 release.

Closed unions gain a member, and code that covers every case of one stops
compiling until it handles the new one:

- `WalletChain`, `RampChain` and `RampAdapterChain` gain `HEDERA` (testnet), and
  `WalletChain` also gains `ARBITRUM`, `BASE` and `ARC`. A
  `Record` keyed by one of them needs the fourth key.
- `client.stellar.sep10.sign` and `client.stellar.sep53.signMessage` can answer
  `{ status: 'cosign_pending', request }` on a co-signed wallet
  (`StellarMessageProof`, `Sep10Proof`), as `signAuthEntry`
  (`SignAuthEntryOutcome`) and `fundCard` (`CardFundingOutcome`) do. Read
  `status` before `signature` or `signedXdr`.
- A send memo can be `'hash'` (`SendMemoType` in the Send template).

`fundCard` now passes the signature confirmation, like every other call that
moves funds: once, before any funding is created. With the provider mounted the
prompt appears by itself (the card modal shows it in place). A headless client
under `'prompt'` with nothing subscribed to `client.onConfirmationRequest()`
gets a thrown `SDK_CONFIRMATION_UNAVAILABLE`; an app that funds cards
unattended sets `AUTO` in the dashboard, or `WINDOW` with a USD cap. When the
user says no the outcome is `{ status: 'cancelled' }` without `funding`
(`CardFundingOutcome`), so read `funding` only after checking it.

`fundCard` answers `{ status: 'cancelled' }` only when the user declined: at
the confirmation, in their own wallet, or by rejecting the co-sign request. Any
other failure to sign or send the payment throws, a `PollarApiError` with the
failure's `code` when it has one and an `Error` otherwise. On an external
Stellar wallet those failures used to come back as `cancelled`, so an app that
treated `cancelled` as "try again later" for them now catches the error; the
co-signed and bridge paths, which threw an `Error` whose message was the code,
throw a `PollarApiError` with that code.

Two more calls ask the user before they act. `client.stellar.sep53.signMessage`
passes the signature confirmation with the message shown, and
`client.cosign.recovery.exportWallet()` asks before it reveals the recovery
phrase, under every policy, `'auto'` included. With the provider mounted the
prompt appears by itself. A headless client shows it from
`client.onConfirmationRequest()`: `ConfirmationRequest.kind` gains
`'sign_message'` (the text is in `message`) and `'export_wallet'`, so a
`switch` over `kind` needs both. With nothing subscribed `signMessage` answers
`{ status: 'error', code: 'SDK_CONFIRMATION_UNAVAILABLE' }` under `'prompt'`
and `exportWallet` throws that code under any policy; a no is
`SDK_CONFIRMATION_DECLINED` in both. Two signatures do not pass through the
confirmation: a smart (passkey) wallet's send, which the passkey prompt of the
device confirms, and a SEP-10 challenge (`client.stellar.sep10.sign`), which
proves the account and moves nothing.

`client.cosign.relay()`, `relayStamped()` and `stamp()` are no longer public.
They let any caller have the device stamp an arbitrary activity. Use the
method for what you were relaying: `cosign.approve()` and `reject()` for a
request, `cosign.recovery.*` for passkeys, email, devices and the export,
`cosign.revokeDevice()`, `cosign.switchCustody()` and `cosign.inspectQuorum()`.

`cosign.recovery.status()`, `requestDeviceEnrollment()` and `rejectDevice()`
throw the code the server answered with when it sent one (for example
`RATE_LIMITED`); code that matched `SDK_COSIGN_UPSTREAM_ERROR` or
`SDK_COSIGN_REQUEST_NOT_FOUND` on them keeps those as the fallback when the
answer carries no code.

`sendPayment` takes an optional `idempotencyKey` on every chain (on Stellar,
for a wallet Pollar signs for; `buildAndSignAndSubmitTx` and `runTx` take it as
a fourth argument, `{ idempotencyKey }`). An app that retries a payment after a
timeout passes the same key on the retry, and the backend answers with the
transfer it already sent. Nothing changes for a call without it.

On a co-signed wallet the device now reads a Stellar transaction and refuses
one that is not what its request describes, and a signing call refuses a
request that is not what it asked for: both end in
`SDK_COSIGN_VERIFICATION_FAILED`, with the reason in `details`. An app that
calls `client.cosign.verify()` itself can read the new `partial` on a passing
result: the payload matches its hash, but its summary may not be all it does.
A request is also held to the kind of call that opened it (a transfer cannot
be answered with a request labelled as a swap or a program call), a Polygon
request to a fee of at most 0.5 POL, and `recognizedSetupRequest()` answers
`ok: false` for a `change_trust` that removes a trustline. An app that votes
requests itself under `cosignManual` sees those as a failed `verify()`.

`swap()` can answer `cosign_pending` for the trustline it needs first, under
`cosignManual`: approve that request, then swap again.

The session check at start (`/auth/session/resume`) ends the session on a 401
only. A 403 (an origin, IP or API key the server refuses) and a 410 (a retired
API version) keep it: the state stays `authenticated` with `verified: false`
and the check runs again when the app comes back to the foreground. An app that
relied on a 403 to send the user to the login screen reads `verified` instead.

In React Native the send modal takes a decimal amount on every chain, where
off Stellar it took integer base units. An app that opens it with a seeded
amount on Solana, Polygon or Hedera (`openSendModal({ chain: 'SOLANA', amount })`,
`<SendModal initial={...}>`) passes the decimal amount now: `'1.5'` for 1.5
SOL, not `'1500000000'`. The one exception is a token whose decimals the
client does not know: its field is labelled "Amount in base units" and still
takes an integer.

The React Native login modal no longer lists Freighter and Albedo. Those
adapters are the web's (a browser extension and a popup). An app that
registered its own adapters under those ids through `walletAdapters` signs in
with them by calling `login({ provider: WalletType.FREIGHTER })` from its own
button. `LoginModalTemplate` keeps `embeddedWallets`, `onFreighterConnect` and
`onAlbedoConnect` as optional props that do nothing.

In React Native, copying goes through `platform.copyText`; pass
`platform.readText` too, so a card number or CVC is taken off the clipboard
after 60 seconds only while the clipboard still holds it.

`@pollar/react-native` no longer exports its demo scaffolding: `AppShell`
(`AppShellProps`, `AppShellGroup`), `FeatureCatalog` (`CatalogSection`),
`FeatureExample`, `PaymentForm`, `BalanceLookup`, `SignTransactionForm`,
`PaymentRequestForm` (`PaymentRequest`, `PaymentRequestParser`),
`AccountOnboarding` (`AccountOnboardingProps`, `ApplicationSummary`) and
`KycPreview`. An import of one stops compiling. An app builds its own shell,
navigation and onboarding screen, and opens the SDK's modals from them:
`openSendModal()`, `openReceiveModal()`, `openSwapModal()`, `openRampModal()`,
`openKycModal()`, `openTxHistoryModal()` and the rest of `usePollar()`, with
`<WalletButton>` for the wallet. The panels the modals render stay exported
(`FeaturePanel`, `SendPanel`, `SwapPanel`, `RampPanel` and the others) for an
app that mounts one in a screen of its own. The types `AuthProviderProps`,
`AuthContextValue`, `LoginButtonProps` and `AuthModalProps`, which no
component of the package took, are removed too: an app that used one declares
it. `npx @pollar/migrate` lists every such import
(`react-native-demo-removed`).

The client takes its network from the API key: `pub_mainnet_...` starts on
mainnet, `pub_testnet_...` on testnet, and the application config confirms it
when it loads. Remove `stellarNetwork` from the client config: it is
deprecated and no longer needed. A value left there still wins, so an app that
passes the network of its key sees no change. An app with a mainnet key that
never passed it read `'testnet'` from `getNetwork()` and `usePollar().network`
and now reads `'mainnet'`: explorer links and the network handed to an
external wallet follow. Code that compared `network` with `'testnet'` to tell
that case apart can go.

`useCosign().loaded` (web) is true only after a read of the pending requests
that succeeded; a failed read sets the new `loadFailed` and leaves `loaded`
false. An app that waited on `loaded` to hide a spinner also reads
`loadFailed`, and calls `refresh()` to read again.

The web modals close on Escape, hold focus inside while they are open and
stop the page behind from scrolling (`overflow: hidden` on `body`, put back as
it was when the last one closes). An app with its own Escape handler on
`document` that should not run for a key a Pollar modal used can read
`event.defaultPrevented`.

An app that funds its wallets itself (funding mode `DEFERRED`) and draws its
own wallet UI reads `wallet.unfunded`: `provisioning` is `'FAILED'` on a wallet
that only waits for the app's server to fund it, and `unfunded: true` tells it
from a creation that failed. Show that it waits, do not offer to sign in
again, and call `client.refreshWalletState()` once the server funded it (the
next session resume does too). A transaction outcome with code
`SDK_WALLET_NOT_READY` and `details: 'unfunded'` is the same case. The React
Native `WalletButtonTemplate` takes an optional `notReadyReason`.

An app with its own consent screen for a route's provider registration passes
the fields it showed: `client.submitProviderRegistration(corridorId,
registration.fields)`. The argument is optional; with it a registration that
would share another list answers `KYC_REGISTRATION_CONSENT_INVALID`, and the
screen reads `getProviderRegistration` again before asking the user again.

`<KycModal>` assumes no country, where it sent `MX`. Without `country` the
list of options is every option the app offers, and an option starts in its
own country. An option that serves more than one country answers
`VALIDATION_ERROR` with `reason: 'country_required'` to a start without one,
and the modal then asks the user for their country and starts again with it.
An app that knows the user's country passes `country` (or
`openKycModal({ country })`) and the user is not asked; an app that relied on
the Mexican list passes `country="MX"`. A custom container around
`KycModalTemplate` handles the new `'country'` value of `KycStep`: it passes
`pickedCountry`, `onPickCountry` and `onConfirmCountry`, or never sets that
step. `client.getKycProviders()` takes the country as optional.

In `@pollar/react`, `copied` and `onCopyHash` on `TxStatusView`,
`SendModalTemplate`, `SwapModalTemplate` and `TransactionModalTemplate` are
optional and deprecated: the hash copies from the transaction's details, so a
custom container can stop passing them. A custom template can import
`AmountField`, `useWalletAvailable`, `ConfirmModal`, `TxReview` and the props
types of every built-in template from the package instead of copying them.

`<TxReview>` draws a token's known logo by the chain and the token's identity
on it, not by its code. An app that builds a `TxReviewData` itself sets the new
`assetId` on the party (`TxParty`): `'native'`, the Stellar issuer, the Solana
mint or the EVM contract. A party with an `asset` code and no `assetId` shows
the code's initial where it showed the logo of that code.

A failed email code now ends in the bucket that names it. An app that switches
on `authState.errorCode` gets `EMAIL_CODE_INVALID` for a wrong code and
`EMAIL_CODE_EXPIRED` for an expired one, where both arrived as
`EMAIL_VERIFY_FAILED`; too many wrong codes stay `EMAIL_VERIFY_FAILED`, with
`code: 'EMAIL_CODE_LOCKED'`. A custom login screen can show
`authStateErrorMessage(authState, language)` for any `error` state.

A store listener that throws no longer throws out of the call that emitted
(`logout()`, a login, `setNetwork()`, the subscribe call itself): the error is
logged with the name of the subscription. Code that caught it there reads the
log instead.

On React Native, `login({ provider: 'google' | 'github' })` needs `openAuthUrl`
and `oauthRedirectUri`; without them the state goes to `error` at once and the
log says which one is missing.

The React Native adapters (`@pollar/core/adapters/expo`,
`adapters/react-native-keychain`, `adapters/react-native-appstate`) import
their peer statically. The factories are still async, but an app that imports
an adapter without its peer installed fails when it is bundled, not when the
factory runs: import only the adapters whose peer the app installs.

The KYC flow (`openKycModal()`, `<KycFlow>`) shows a notice when the app's
steps cannot be read, where it listed the app's enabled options. An app whose
KYC steps name an option that is disabled or out of credits now shows
"Verification is not available right now." until the steps are fixed in the
dashboard.

A transaction refused with `SDK_WALLET_NOT_READY` because the wallet's creation
failed returns `details: 'failed'` (`WALLET_FAILED_REASON`) where it returned
the server's English sentence, as `'unfunded'` already does for a wallet its
app has not funded. Code that showed `details` as text for that code shows
`transactionErrorMessage(code, details, language)` instead.

A custom `KeyManager` can implement the optional `storedKeyUnread()`: return
`true` while the key in use was generated because the stored one could not be
read. The client then keeps a session bound to another key in storage for the
next start, where it removes it. `client.ready()` resolves within about
twelve seconds on a storage or key manager that never answers, logged out,
where it never resolved.

A card provider registration waits up to 60 seconds, where it waited 30.
`issueCard`, `submitCardKyc`, `revealCardSecrets`, `retryRampOrder`,
`setUpRampWallet` and `bridge` wait up to 30 seconds, `createCardHolder` 60 and
`cosign.migrateWallet` 90, where each failed with `SDK_NETWORK_TIMEOUT` at 10
(`requestTimeoutMs`). An app that shows its own spinner for them keeps it up
that long. After an `issueCard` that throws a timeout or a network error, read
`getCards()` before issuing again, and pass the same `idempotencyKey` to both
calls: the server then returns the card the first one issued, or throws
`SDK_CARDS_ISSUE_IN_PROGRESS` while that first one has no card yet. A call
without a key issues a card every time.

Custom templates: `CosignModalTemplate` takes `explorerUrlOf(request)` in
place of `explorerUrl` in `@pollar/react`, and in place of `copied` and
`onCopyHash` in `@pollar/react-native`. `EnabledAssetsModalTemplate` takes
`outcome` in place of `actionError`.

An app that shows what `describeRampAction`, `rampNoRouteText` or
`rampResolutionText` return gets new texts: a verification step carries its
`note` beside its link, a route that is down reads as unavailable instead of
asking for another amount, and a failed, refunded or held order has its own
title.

While an order waits for its fiat payment, `<RampWidget>` asks the provider
once when the user comes back to the page or the app (at most every 10
seconds). Nothing to change; an app that counts requests sees the
`checkRampOrder` calls.

`signAuthEntry` now passes the signature confirmation, like every other
signature, so an x402 payment asks the user on an app that says to ask. An
agent that pays unattended sets the app to `AUTO` in the dashboard, or
`WINDOW` with a USD cap; a headless client under `'prompt'` with nothing
subscribed to `client.onConfirmationRequest()` gets
`SDK_CONFIRMATION_UNAVAILABLE`. See
[Signature confirmation](#signature-confirmation).

The modals now follow the language set in the dashboard (Branding > Language)
or the browser's. To keep them in the language of your app, pass it as
`locale` when you create the client (`new PollarClient({ apiKey, locale })`); a
language pinned in the dashboard wins over it.

`CosignRequest` has a required `appPaysFee: boolean`. A test mock or fixture
that builds a `CosignRequest` literal sets it (`false` keeps the fee badge for
after the signature).

An app that calls `fundCard` itself passes an `idempotencyKey`, one per funding
the user means to make, and sends the same key when it retries that funding;
without it a retry after a lost response can pay twice. `<CardModal>` already
does this.

`fetchTxHistory` asks for the user's ramp orders too (`includeRamps: 'true'`),
so `txHistory` carries `kind: 'ramp'` rows (`operation` `onramp` or `offramp`,
`id` the order id) next to the transactions, counted in `total`. A ramp row may
have no hash yet, so key rows by `id`. An app that renders the history itself
and wants transactions only passes
`fetchTxHistory({ includeRamps: 'false', includeBridges: 'false' })`: the user's
bridge transfers between their own wallets come too, as `kind: 'bridge'` rows
(`operation` `bridge`, `id` the transfer id), in the history of both chains.
With `chain`, a row's `hash` is the transaction on that chain.

A refused email on `sendEmailCode` ends in the new `EMAIL_NOT_ALLOWED` auth
error code (with the backend `code`, `EMAIL_DISPOSABLE_NOT_ALLOWED` or
`EMAIL_BLOCKED`) instead of `EMAIL_SEND_FAILED`. A `switch` over the auth error
codes that checks it covers every case needs the new one.

The React and React Native providers open the recovery modal by themselves:
once per session, right after sign-in, while a co-signed wallet has no recovery
method (there is no option to turn this off), and on two outcomes:
`SDK_WALLET_RECOVERY_REQUIRED` (a co-signed wallet without a recovery method,
asked to sign) and `SDK_COSIGN_DEVICE_NOT_ENROLLED` (this browser origin or app
install is not one of the wallet's devices). An app that already opens its own
recovery screen on those codes drops it, or the user sees two. A headless app
listens with `client.onWalletRecoveryRequired(cb)` and
`client.onCosignDeviceNotEnrolled(cb)`, and can ask
`client.cosign.isDeviceEnrolled()` before it offers to sign.

A transaction that answers `pending` (no ledger confirmation after about 40
seconds) is now read on in the background until it reaches `success` or
`error` by itself. Meanwhile the state is `{ step: 'submitted', hash, slow: true }`,
and past ten minutes it ends as `error` with the new code `TX_NOT_CONFIRMED`,
or with `TX_SUBMIT_UNCONFIRMED` when it could not be read: only the first says
nothing moved.
An app that polled `getTxStatus` after a `pending` outcome can listen to
`onTransactionStateChange` instead. Code that maps the transaction error codes
to its own texts meets a new value; `transactionErrorMessage` already words it
in English, Spanish and Portuguese.

When a ramp order stops and asks the user to contact support, the widget links
to the app's support contact: `support: { url, email }` passed to the client,
or else the contact in the dashboard (Settings > General), which is Pollar's
support email when the app set none. Set one of the two so your users reach
your own support.

## 0.11.5 -> 0.12.0

Use `@pollar/core`, `@pollar/react` and `@pollar/react-native` at matching
versions: `@pollar/react@0.12.0` and `@pollar/react-native@0.12.0` require
`@pollar/core@^0.12.0`. A caret range on 0.11.x (`^0.11.5`) does not reach
0.12, so change it by hand.

Upgrade `@pollar/stellar-wallets-kit-adapter` and
`@pollar/solana-wallet-standard-adapter` to `0.12.0` too: their core range is
`^0.11.2 || ^0.12.0`, while the releases before it (`^0.11.2`) refuse core 0.12.
`@pollar/privy-adapter` and `@pollar/accesly-adapter` have no 0.12 release;
their published ranges do not accept core 0.12.

### API v3

Every request goes to `/v3` of sdk-api. `baseUrl` stays an origin
(`https://sdk.api.pollar.xyz`); the SDK appends the version, so a `baseUrl`
that carried `/v2` must drop it. `/v3` serves the endpoints 0.11.x used on
`/v2` with the same handlers, ramps excepted: Pollar v3 redefines the ramps
API, and the ramps entries of this release describe what changed there. A
custom `fetch`, a proxy allow-list or a test mock that matched `/v2/...` paths
must match `/v3/...`.

`@pollar/core` 0.11.x keeps calling `/v2`, which stays frozen. Releases before
0.11.0 call `/v1`, which retires on 2026-11-30 (planned brownouts before that
date answer `410`).
A client that receives the `Deprecation` header logs one warning naming the
`Sunset` date and the migration guide, whatever the version it is on.

### Ramps on API v3

The ramp methods of 0.11.x called endpoints `/v3` does not serve, and they are
gone: `getRampsQuote`, `getRampCountries`, `createOnRamp`, `createOffRamp`,
`completeWithdraw`, `submitRampSignature`, `getRampTransaction`,
`retryRampTransaction`, `pollRampTransaction`, `continueRamp`,
`continueRampTransaction`, `signRampAction`, `getRampLiquidity`,
`getRampKycStatus` and `decodePixQr`, with their `Ramps*` types,
`describeRampAction(snapshot)`, `mergeRampSnapshot`, `mergeRampCountries` and
the `RampWorkflow*` types. A ramp is now an order of one or more legs (the
provider, a swap, a bridge) that Pollar runs server-side:

| 0.11.x                                       | 0.12.0                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| `getRampRoutes()`                            | `getRampRoutes(direction)`: fiat and asset pairs, with the legs of each              |
| `getRampCountries()`                         | `rampCountries(routes)`                                                              |
| `getRampsQuote(query)`                       | `quoteRamp({ direction, fiat, asset, amount: { value, denomination } })`, best first |
| quote `requiredFields`                       | `rampQuoteFields(quote)`; send the answers as `payee`                                |
| `createOnRamp` / `createOffRamp`             | `createRampOrder({ quoteId, payee })`                                                |
| `getRampTransaction` / `pollRampTransaction` | `getRampOrder(id)` / `pollRampOrder(id, { onUpdate, signal })`                       |
| `nextAction`                                 | `order.pendingAction`: `FIAT_PAYMENT`, `SIGNATURE`, `COSIGN_APPROVAL`, `KYC`         |
| `signRampAction(txId, snapshot)`             | `signRampLeg(orderId, actionId)`                                                     |
| saved transactions in session storage        | `listRampOrders({ open: 'true' })`                                                   |

- A payee the provider would refuse answers `400 VALIDATION_ERROR` with the
  reason in `body.message`, before anything moves.
- A `FIAT_PAYMENT` QR carries its code already rendered in
  `instructions.scannable`, as `depositInstructions.scannable` did.
- A co-signed step is a `COSIGN_APPROVAL`: the user votes on it like any other
  co-sign request (`<CosignModal>`).
- A failure carries `resolutionAction`; `rampResolutionText(failure)` says what
  the user can do. `rampLegTitle(leg)` and `rampLegStatus(leg)` describe each
  leg for a progress list.
- Provider registration, Pix decoding, liquidity and provider KYC status are no
  longer ramp calls: what a provider needs from the user reaches the order as
  its `pendingAction`.

The widgets (`<RampWidget>` in React and React Native) are rebuilt on these
calls. `RampWidgetTemplate` takes the order and the quotes instead of the
0.11.x transaction fields, `RouteDisplay` renders a v3 quote,
`RejectedRouteDisplay` shows a route that was dropped, and `RampWorkflow` is
removed. In React Native the saved ramp in `usePollar()` is
`{ direction, order }`.

### Ramp adapter contract version 2

A server adapter built with `@pollar/core/ramps` keeps working as is: every
field version 2 adds is optional, and a registration without `contractVersion`
is treated as version 1. Declare `contractVersion: 2` in
`defineRampAdapterRegistration` to opt in, then:

- Read `user.actor` to tell a session user (`SDK_USER`) from a user the
  application's backend manages (`APP_USER`); `user.sdkUserId` stays set for both.
- Read `user.wallet.signingMode` (`COSIGNED`, `SELF_CUSTODY`, `EXTERNAL`,
  `APP_CUSTODY`) instead of inferring it from `custody`.
- Return `prebuiltPayload` in a `RampAdapterPayment` when the provider builds
  the transaction itself; Pollar validates it, has it signed and asks for a
  fresh one if it expires first.
- Call `dependencies.recorder.record(...)` around each provider call; Pollar
  stores it as an attempt of the leg. Put personal data only in `sensitive`.
- Throw `RampAdapterError` with `{ providerCode, detail }` so the operator sees
  the provider's own code.
- Break `terms.feeAmount` down in `offer.fees` and declare `validity` on the
  adapter.
- Keep `configurationId` to the account the provider is configured under, and
  put what rotates (a credential hash, a corridor snapshot) in
  `configurationRevision`. Pollar saves `configurationId` with every
  transaction and compares it on each later call; a value that changes on
  rotation strands the transactions in flight.

`capabilities().routes` of a version 2 adapter are the provider's native rails:
the asset and chain the provider itself delivers or takes, not what the end user
receives. Pollar's planner adds the swap and bridge legs.

### Native provider and context

- Children render after the provider effect creates its owned client. Put startup
  UI outside the provider if it must display during that initialization.
- Changing client configuration, `platform.storage`, `platform.visibilityProvider`,
  `platform.openAuthUrl` or `privyAdapter` cancels login, destroys the previous client
  and resets provider state before mounting children with the replacement client.
  Equivalent inline scalar configuration does not restart it. Memoize object-valued
  configuration, wallet adapter arrays and platform adapters to avoid restarts.
  Theme, application configuration and clipboard callback updates remain live.
- `buildTx` opens the transaction modal. Other transaction methods operate through
  core state without automatically opening it; call `openTransactionModal()` when
  your flow requires that presentation.
- `refreshBalance(publicKey)` accepts only the connected address (or no argument).
  Use `getClient().getWalletBalance(publicKey)` to look up another address.
- A null or malformed `getAppConfig()` response produces `configStatus: 'error'`
  with `configError` and `retryConfig()` instead of displaying default configuration.
  Supply `appConfig` for an application that does not fetch remote configuration.
- Import the exported `PollarContextValue` for custom native integrations. It now
  includes configuration status/retry, platform clipboard actions and saved ramp
  state, alongside the bound core methods and modal actions. Update manually
  constructed context mocks to match this shape.

### Ramp chain catalog

`RampChain` is a closed enum with `STELLAR`, `POLYGON` and `SOLANA` (0.12.1 adds `HEDERA`), exported as
both a type and a runtime constant from `@pollar/core`. It is independent of
`WalletChain` / backend `WalletNetwork`. Quotes, route assets, terms,
transactions and signing handlers use this same catalog. Lowercase values,
typos and CAIP-2 identifiers are rejected rather than normalized, including at
runtime for JavaScript callers and API responses. Network remains a separate
field; derive a CAIP-2 identifier from the chain and network when needed.

Use `RampChain.SOLANA` or the literal `'SOLANA'`. Adding a new chain requires a
backend enum migration and an updated SDK contract. Provider, asset and payload
encoding registration stays extensible within the catalog's chains. Exact amount
strings retain their precision and formatting.

### Ramp rails

`RampAdapterRail` and the v3 `fiat.rail` are the enum `SPEI`, `PIX`, `PSE`,
`ACH`, `BREB`, `QR`, `BANK_TRANSFER`, `CASH`, `CARD`, `HOSTED`. `BANK_TRANSFER`
is a domestic transfer to an account number, `CASH` a payment at a cash point,
`CARD` a card, and `HOSTED` a route whose method the user picks inside the
provider's own flow: Pollar does not know it in advance, so there are no
payment details to show before the provider's page opens.

A `switch` or `Record` over `RampAdapterRail` or `RampFiat['rail']` that is
exhaustive stops compiling until it handles the four new values. Code that
shows a rail can use `rampRailLabel(rail, { language: 'es', provider })`, which
keeps the named schemes as they are, labels the generic ones, and returns any
rail it does not know unchanged.

### Ramp signing

Every chain/encoding pair, including `STELLAR`/`xdr`, requires an explicitly
registered signer through `registerRampSigningHandler(chain, encoding, handler)`.
Remove it with the returned cleanup function. Core has no built-in ramp signer
and includes no XDR library. An unregistered pair fails before signing.

The registered integration must validate the requested payload against the
authorized wallet account, chain and network before signing, reject cancellation,
and return the signed payload without broadcasting. Call `signRampLeg` only
from an explicit user action; it reads the order again, signs only the action
the user saw and delegates to that handler. Polling an order does not sign.

`<RampWidget>` (React and React Native) signs a leg with the user's connected
wallet when the app registered no signer for it, and checks it first:

- A Stellar XDR is read with `assertRampStellarSigner(action, address)`: every
  operation of a payment or contract call must run as the connected account
  (inside the app's fee bump too); a SEP-10 login must be the anchor's challenge
  with its first data entry from that account. The wallet is asked only then,
  through `signTx`.
- A Solana transfer (`solana-v0-json`) must be built from the connected external
  Solana wallet, and is signed through the new `signSolanaTransaction(base64)`.
- If the connected wallet changes while it signs, the signature is not sent.

The widget lends these signers to core only while the user authorizes. An app
signer registered before Authorize is used instead; an app that registers its
own Stellar signer can call `assertRampStellarSigner` in it.

For example, with your application's existing chain-specific wallet integration:

```ts
const removeSigner = client.registerRampSigningHandler('STELLAR', 'xdr', async (action) => {
  await walletIntegration.validateRampAction(action);
  return walletIntegration.signRampAction(action);
});
```

UI helpers exported from core are `describeRampAction(order)`,
`rampCountries`, `rampQuoteFields`, `rampLegTitle`, `rampLegStatus`,
`rampRailLabel`, `rampResolutionText` and `rampNoRouteText(rejected)` (the fix
every rejected route shares, else a change of amount), `rampRequirementCopy`
and `rampTrustlineAsset` for a route the user can unblock, with
`isRampOrderSettled(order)`, the `RampSigningHandler` type, and
`assertRampStellarSigner` for a Stellar signer; registry and URL internals are
private.

### Co-sign approval groups removed

Every co-signed transaction now asks the user for itself, ramp steps included;
a ramp no longer groups its steps under one approval, and the device no longer
votes a later step on a stored consent. Wallet setup (account creation,
trustlines, a new chain) asks the user too: `<CosignModal>` opens for it, and a
headless app approves it through `client.cosign.approve(request)` from a user
action.

`cosignGroupOf`, `cosignStepKeyOf`, `stepInGroup` and the `CosignGroup` type are
no longer exported, and the cosign modal no longer lists a group's steps.
A request's `stepKey` stays on the request itself. A device that stored group
consents under 0.11.5 drops them on its first start with this version.

### Co-signed activity proposed by the device

sdk-api no longer opens the signing activity of a co-signed request: the device
reads the unsigned payload, builds the signing request from the values it
checked and proposes it, and Pollar's approver votes second. The hosted sdk-api
serves this relay. An app that uses the built-in
`<CosignModal>` or `client.cosign.approve(request)` changes nothing. Code that
drives the verification itself:

- `client.cosign.verify(request)` returns `proposal` (the signing request the
  device will relay) instead of `turnkeyPayload`.
- `client.cosign.approve(request)` has no `verify` option: it always verifies.
- `readActivityIntent()` and `readActivityPayload()` are removed; read what the
  user approves from the verification result.
- `client.cosign.reject(request)` closes the request on the server.

### Recovery and custody migration in the provider

No code change is needed, but the provider shows two new screens when the
server asks for them. When sdk-api reports that the user's custodial wallets
must move to a co-signed wallet, `<CustodyMigrationModal>` opens after login, before
anything else, and the user can leave it for later. When the wallet requires a
recovery method and has none, `recoveryLocked` is true: the wallet menu shows
the lock with a way to fix it and the receive modal hides the address until
`<RecoveryModal>` adds one. A headless app reads the same state from
`client.cosign.custodyMigration()` and `client.cosign.recovery.status()`.

### Branding and the wallet button template

In `@pollar/react`, the dashboard's Branding no longer outranks the host page:
a rule the app writes on a Pollar root for a public `--pollar-*` variable wins
over the dashboard, which wins over the theme defaults. An app that relied on
the dashboard overriding its own CSS removes that CSS. `html.dark` switches to
the dark defaults only while Branding leaves the palette unpinned.
`--pollar-font-family` and `--pollar-font-family-mono` set the fonts; without
them the components use the page's font instead of Geist.

A custom wallet button template (`WalletButtonTemplateProps`) receives `theme`,
`accentColor` and `styleOverrides` instead of `dropdownBg`, `dropdownBorder` and
`itemColor`. Pass them to `buildModalCssVars` for the same colors the built-in
template uses.

### Signature confirmation

The default is now `'prompt'`: every signing call waits for the user, whoever
holds the key, unless the app's dashboard says otherwise. From 0.12.1 that
includes `signAuthEntry` (and with it every x402 payment), `fundCard` and a
SEP-53 `signMessage`. Two signatures do not pass through it: a smart (passkey)
wallet's send, which the passkey prompt of the device confirms, and a SEP-10
challenge, which proves the account and moves nothing. A headless
app with nothing subscribed to `client.onConfirmationRequest()` gets
`SDK_CONFIRMATION_UNAVAILABLE` on every signature: subscribe, or mount the
provider, which renders `<ConfirmModal>`.

The dashboard (Wallet settings > Signature confirmation) sets the app's
policy: always ask, ask once and then sign for a window (5 minutes and 50 USD
by default), or never ask. With `confirmation` unset the SDK follows it. Set,
the stricter of the two applies: `'auto'` in code no longer skips the prompt
unless the dashboard says `AUTO` too.

```ts
// confirmation: 'prompt' | 'auto' | { window: { seconds, maxUsd } }
new PollarClient({ apiKey: 'pk_...', confirmation: { window: { seconds: 300, maxUsd: 50 } } });
```

Inside a window, a signature signs without asking while the USD total of the
window stays within `maxUsd`. The SDK reads a value from a payment it builds
itself (`sendPayment`, `buildAndSignAndSubmitTx('payment', ...)`), from an auth
entry for a transfer of a priced Stellar asset and from a card funding; any
other signature (a raw `signTx`, a swap, a contract call) always asks, and so
does an asset with no price. A ramp leg always asks, whatever the
policy. The window closes on logout.

## 0.11.4 -> 0.11.5

No code change is needed. `@pollar/react@0.11.5` and `@pollar/react-native@0.11.5`
require `@pollar/core@^0.11.5`; if you pin the packages to exact versions, keep
them on the same version. The privy, accesly and stellar-wallets-kit adapters
stay at 0.11.2: their `@pollar/core@^0.11.2` range already accepts 0.11.5.
`@pollar/solana-wallet-standard-adapter` is published for the first time, as
`0.11.5`, with the same `^0.11.2` range.

### Co-signed wallets

No code change is needed. Under the default `confirmation: 'auto'` a co-signed
wallet's device verifies each request against the signing provider and votes on its own, so
`signTx`, `signAndSubmitTx` and `buildAndSignAndSubmitTx` end in `signed` /
`success` or an error, exactly as for a custodial wallet. A request the device
does not settle (a setup it does not recognize) opens `<CosignModal>`.

Two types still gain a member, so an exhaustive `switch` needs the new case to
compile, although only `cosignManual: true` ever produces it:

- `SignOutcome`, `SubmitOutcome` and `TrustlineOutcome` include
  `{ status: 'cosign_pending', request }`.
- `TransactionState` includes `{ step: 'awaiting_cosign', request }`.

With `cosignManual: true` the app approves through `client.cosign.approve(request)`
from an explicit user action, or waits for `onCosignStateChange`.

A mainnet app switched to `COSIGNED` custody needs an sdk-api that serves the
`/cosign` routes, and its users need this SDK version: the login sends the
device key that becomes their half of the quorum.

### Showing every signature first

`confirmation: 'prompt'` makes every signing call wait for the user, whatever
the wallet's custody. `@pollar/react` and `@pollar/react-native` render the
prompt (`<ConfirmModal>`); a headless app subscribes with
`client.onConfirmationRequest()` and answers each pending confirmation with
`confirm()` or `reject()`. Leave it at `'auto'` to keep today's behaviour.

### Templates

Only for apps that mount the templates themselves: `RampWidgetTemplateProps`
and `SendModalTemplateProps` gain optional props (the settlement chain and
`fundsInTransit` with its retry; the Stellar memo), so a custom template written
before this keeps compiling.

## 0.11.3 -> 0.11.4

No migration steps for an app that uses the built-in components. The wallet
reports where its on-chain Stellar account stands, the client watches it until
the account lands, a DPoP proof rejected over clock skew is re-signed instead of
clearing the session, every request carries an `x-pollar-sdk` build header,
ramp quotes report the requirement steps a route still needs, the wallet
modals follow the new design, apps can offer cards, and an app can create its
users' wallets on demand. `@pollar/react@0.11.4` and
`@pollar/react-native@0.11.4` require `@pollar/core@^0.11.4`; if you pin the
packages to exact versions, keep them on the same version.

**Adapters.** They are not part of this release. On npm,
`@pollar/stellar-wallets-kit-adapter@0.11.2` (`@pollar/core@^0.11.2`) and
`@pollar/privy-adapter@0.11.1` (`^0.11.1`) already accept core 0.11.4.
`@pollar/accesly-adapter@0.10.1` asks for `@pollar/core@^0.10.1`, which does
not: npm 7+ refuses that install unless you pass `--legacy-peer-deps`.

**`@pollar/react-native` joins the SDK's version line,** from `0.1.1` to
`0.11.4`. A `^0.1.1` range does not pick it up: install
`@pollar/react-native@^0.11.4` with `@pollar/core@^0.11.4`.

**License.** From 0.11.4 the packages are licensed under Apache-2.0 (earlier
versions stay MIT). Both are permissive; Apache-2.0 adds an explicit patent
grant and asks that the `NOTICE` file each package now ships travels with
redistributions.

### KYC and ramps

- **`pollKycStatus()` returns when the decision settles.** It used to keep
  polling until `approved` or `rejected`. It now also returns `'pending'` for a
  session held for manual review and `'expired'` for one that expired. If you
  loop on it, treat `'pending'` as "under review, stop polling", and use
  `pollKycDecision()` when you need the `reviewReason`.
- **`KycStatus` includes `'expired'`.** An exhaustive `switch` over it needs the
  new case.
- **KYC endpoints throw `PollarApiError`.** `getKycStatus`, `getKycProviders`
  and `startKyc` throw it with the backend code instead of a plain `Error`. The
  message is still the code; prefer `isPollarApiError(err) && err.code`.
- **A ramp quote may come back with no quotes and a non-empty
  `requirementsRequired`.** If you build your own route list, show those routes
  as locked and open the pending step (`type` and `optionId`); then quote again
  instead of reusing the quote you held. `<RampWidget>` does this for you. This
  needs an sdk-api that serves `/v2/requirements`.

### Wallet modal templates

Only for apps that mount the templates themselves:

| Template                          | Change                                                                                                                                    |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `SendModalTemplateProps`          | new required `onMax`, `onPaste`; `chains`, `walletAddress`, `onSelectChain` optional (pass `chains` + `onSelectChain` to show the picker) |
| `SwapModalTemplateProps`          | new required `onReverse`, `onMax`                                                                                                         |
| `SessionsModalTemplateProps`      | new required `revokeError` (`string \| null`)                                                                                             |
| `RampWidgetTemplateProps`         | new required `kycRequired` (`RampQuoteRequirement[]`), `onVerifyRoute`                                                                    |
| `ReceiveModalTemplateProps`       | `chains`, `onSelectChain` optional (pass both to show the picker)                                                                         |
| `WalletBalanceModalTemplateProps` | `chains`, `onSelectChain` optional (pass both to show the picker); new optional `assetMetadata`                                           |
| `KycModalTemplateProps`           | new optional `reviewReason`, `processing`, `error`, `onStartAgain`                                                                        |

The built-in Send, Receive and Wallet balance modals keep the network picker:
it renders when the app has two or more chains, so a single-chain app shows
none. A template you mount yourself shows it only when you pass both `chains`
and `onSelectChain`.

### Wallet provisioning

**One behaviour change to be aware of even if you change no code.** The platform
now creates the end-user's Stellar account in the background instead of inside
`POST /auth/login`, so a login returns before the account is on the ledger. An
on-chain operation attempted in that window comes back as `SDK_WALLET_NOT_READY`
(409) rather than succeeding. It is a few seconds on a healthy path, and it is
the same window whether or not you upgrade - the SDK is what makes it visible.

If you built your own send/receive UI, gate it:

```ts
import { isWalletNotReady } from '@pollar/core';

// Ask before offering the operation...
const wallet = client.getWallet();
if (wallet?.provisioning === 'CREATING') {
  // show "preparing your account", and wait for the transition below
}

// ...and recognize the server's refusal if one slips through. Wait for
// onWalletStateChange - do NOT retry in a loop.
const outcome = await client.signAndSubmitTx(xdr);
if (isWalletNotReady(outcome)) {
  /* ... */
}

const off = client.onWalletStateChange((provisioning) => {
  if (provisioning === 'READY') enableSending();
  if (provisioning === 'FAILED') showSupportPath();
});
```

`@pollar/react`'s built-in Send, Receive and wallet-button templates already do
this. These provisioning props are optional on a template you mount yourself:
`notReadyReason` on `SendModalTemplateProps` / `ReceiveModalTemplateProps` /
`WalletButtonTemplateProps`, and `onboardingStatus` on
`RampWidgetTemplateProps` (the redesign's required props are listed in the
table above). Render `notReadyReason` when it is
present to phrase the wait the way the built-ins do, or call the exported
`walletNotReadyReason(wallet, chain)` yourself.

`wallet.provisioning` is absent on a session minted before this release, so read
it as "not reported" rather than as a problem - `undefined` is not `CREATING`.

**Server requirement.** `x-pollar-sdk` is a non-safelisted request header, so an
sdk-api that does not list it in its CORS `allowHeaders` fails the preflight and
takes down every browser app on that origin. Pollar's hosted sdk-api allows it.
If you run sdk-api yourself, deploy the allowlist change **before** upgrading
the SDK.

### Wallets created on demand

Nothing changes for an app that creates wallets at login, the default. If you
set wallet creation to **on demand** (or **never**) in the dashboard, a user
signs in without a wallet:

- `WalletProvisioning` includes `'NONE'`. An exhaustive `switch` over it needs
  the new case.
- Signed in means having a session, not having an address: `getWallet()` can be
  `null` for a signed-in user. Check `client.hasWallet()` (or `hasWallet` from
  `usePollar()`), which counts a wallet on any chain.
- Create the wallet with `client.createWallet()` (or `createWallet` from
  `usePollar()`) when your app needs it. `<WalletButton>` offers it on its own.
- A signing call made without a wallet returns `SDK_WALLET_REQUIRED`; recognize
  it with `isWalletRequired()`.

Turn on demand on only once your app runs 0.11.4: an older SDK cannot create
the wallet after the login.

### Cards

Additive: nothing to change unless you enable a card provider in the dashboard.
Then open `<CardModal>` with `openCardModal()` from `usePollar()`, or build your
own flow on the card methods of `PollarClient`. The card number from
`revealCardSecrets()` is decrypted on the device: show it and drop it, never
store or log it.

See the [CHANGELOG](./CHANGELOG.md) for the details.

## 0.11.2 -> 0.11.3

No breaking changes. 0.11.3 is a patch: sessions survive reloads when the DPoP
keypair fails to persist, `logout()` no longer races an in-flight or newer
login, cross-tab session writes are serialized and ownership-gated, and a
consumer-built `PollarClient` passed to `PollarProvider` keeps passkey login.

One packaging change: `@pollar/core` moved from `dependencies` to
`peerDependencies` in `@pollar/react`. The old `dependencies` entry could
install a second, package-local copy of core, which broke `instanceof`, split
the live-client registry, and let two clients share one persisted session row.
On npm 7+ there is nothing to do - peer dependencies install automatically. On
npm 6, Yarn 1, or with `--legacy-peer-deps`, add `@pollar/core` to your own
dependencies. `@pollar/react@0.11.3` requires `@pollar/core@^0.11.3`; if you
pin both packages to exact versions, keep them on the same version.

One type-level removal in `@pollar/react`: `WalletButtonTemplateProps` no
longer carries `walletType`. The default template never rendered it (the
wallet-logo mapping lives in the transaction modal, which derives its own
value). If a custom wallet-button template of yours read `props.walletType`,
reconstruct it from the wallet exposed by `usePollar()`:

```tsx
const { wallet } = usePollar();
const walletType = wallet?.custody === 'external' ? wallet.provider : null;
```

See the [CHANGELOG](./CHANGELOG.md) for the details.

## 0.11.1 -> 0.11.2

No breaking changes and no migration steps. 0.11.2 is additive: the
`client.stellar` namespace (SEP-53 message + SEP-10 challenge ownership
proofs), a multichain Transaction History modal in `@pollar/react`, and the
Freighter adapter migrated to `@stellar/freighter-api` 6.0.0. Existing call
sites compile and behave unchanged. See the [CHANGELOG](./CHANGELOG.md) for
the details.

## 0.11.0 -> 0.11.1

0.11.1 reworks the multichain wallet responses. The wire format moved to a
`chains` envelope and an unreadable chain is now represented explicitly instead
of being flattened away, which changes two public types.

### 1. `balance` and `available` are now `string | null`

`WalletBalanceRecord.balance` and `.available` were `string`. They are now
nullable: `null` means **the chain could not be read** (an unreachable RPC), not
an empty wallet. It is never coerced to `'0'`, precisely so the UI can tell the
two apart.

```ts
// BEFORE (0.11.0) — always a string
const n = parseFloat(record.balance);

// AFTER (0.11.1) — null is "unavailable", not zero
const n = record.balance === null ? null : parseFloat(record.balance);
```

Render `null` as a dash or an "unavailable" state. Rendering it as `0` tells the
user their funds are gone.

### 2. Every chain reports a full asset list

At 0.11.0 the non-Stellar chains reported only their native token. Now every
chain returns its native coin **plus each token the app enabled**, so one loop
handles Stellar, Polygon and Solana alike. If you special-cased "Solana only has
SOL", drop that branch.

### 3. New balance fields

`decimals?: number`, `limit?: string` and `sponsored?: boolean` join the record,
and `type` gained `'token'` alongside the Stellar classic values. Format amounts
against each token's own `decimals` (Stellar stays at 7) rather than assuming 7
everywhere. An exhaustive `switch` on `type` needs a `'token'` arm.

### 4. `@pollar/react`: templates require the chain props

`WalletBalanceModalTemplate`, `EnabledAssetsModalTemplate`, `SendModalTemplate`
and `ReceiveModalTemplate` now take `chains`, `selectedChain` and
`onSelectChain`. If you mount a template yourself, build them with the newly
exported helpers:

```tsx
import type { WalletChain } from '@pollar/core';
import { useEffect, useState } from 'react';
import { ChainSelect, addressForChain, useChains, usePollar } from '@pollar/react';

const { wallets } = usePollar();
// useChains() applies the app's configured chain order from /config; prefer it
// over chainsOf(wallets) alone, which cannot know that order.
const { chains } = useChains();

// Start at null and settle on the first configured chain in an effect - the
// same thing the built-in modals do. Seeding with useState(primaryChain) would
// pin the picker to null forever: /config is still in flight on the first
// render, primaryChain is null until it resolves, and useState only reads its
// argument once.
const [selectedChain, setSelectedChain] = useState<WalletChain | null>(null);
useEffect(() => {
  if (selectedChain === null && chains.length > 0) setSelectedChain(chains[0]!);
}, [chains, selectedChain]);

const walletAddress = addressForChain(wallets, selectedChain);
```

The wrapper components (`<WalletBalanceModal>` and friends) do this for you — no
change needed if you use those.

### 5. `setTrustline` drops the `sponsored` opt-in flag

`setTrustline(asset, { sponsored: true })` no longer type-checks. Who pays is now
decided server-side from the app config, not by a caller flag: embedded wallets
hit `POST /wallet/assets/trustline` (the server sponsors or self-pays, then
submits) and external wallets co-sign whichever XDR the build endpoint returns.
The only knob left is the opt-out `skipSponsorship`, which forces a self-pay
`change_trust` — the same shape as `skipSponsorship` on `signTx` / payments.

```ts
// BEFORE (0.11.0)
await setTrustline(asset, { sponsored: true });

// AFTER (0.11.1) — drop the flag; the app config decides
await setTrustline(asset);
// ...or force the user to pay their own reserve + fee:
await setTrustline(asset, { skipSponsorship: true });
```

### 6. `TxBuildSignSubmitBody` / `TxBuildSignSubmitContent` became unions (types only)

`POST /v2/tx/build-sign-submit` gained a `chain` field (absent = `STELLAR`) and
answers per-chain, so both generated types now carry a non-Stellar member. Reading
a Stellar-only field (`resultCode`, `estimatedFee`, `options`, the `operation`
union) off the bare type no longer compiles — narrow first:

```ts
const resultCode = 'resultCode' in content ? content.resultCode : undefined;
```

No runtime behaviour changed and the request stays backward-compatible (omit
`chain` and the endpoint behaves exactly as before); only the static types are
stricter.

### 7. New exported types

`WalletAssetsContent`, `EnabledAssetRecord`, `PollarPersistedWallet` and
`SendPaymentParams` are now public.

## 0.10.x -> 0.11.0

0.11.0 is the multichain release: Solana joins Stellar, and **every SDK request
moved from `/v1` to `/v2`**.

### 1. The SDK now calls `/v2`

`basePath` is built as `${baseUrl}/v2`. If you pass a custom `baseUrl`, keep
passing the **origin only** (`https://sdk.api.example.com`) — the SDK appends the
version prefix itself. Your backend must serve the `/v2` routes; an sdk-api that
only has `/v1` will 404 across the board.

### 2. Balances are multichain

`WalletBalanceRecord` gained `chain` (`'STELLAR' | 'POLYGON' | 'SOLANA'`), and
the balance response gained `multichain`, set when more than one chain came back.
Records minted before multichain carry no `chain`; treat absent as `'STELLAR'`
rather than as unknown.

### 3. The `WalletAdapter` contract is chain-aware

Adapters may declare `chain`. **Absent means `'STELLAR'`**, so existing Stellar
adapters need no change. A single `walletAdapters` array can now carry Stellar
and Solana adapters side by side. `signTransaction` and `signAuthEntry` became
**optional** on the contract, because non-Stellar adapters do not implement them
— if you consume an adapter directly, guard those calls.

### 4. Sign In With Solana (SIWS)

New types `SolanaSignInInput` / `SolanaSignInOutput` (with a raw `signMessage`
fallback) and `signSolanaTransaction`. An adapter declaring `chain: 'SOLANA'` is
routed through SIWS instead of Stellar's SEP-10 challenge. Connect
user-controlled Solana wallets with `@pollar/solana-wallet-standard-adapter`.

## 0.9.x -> 0.10.0

0.10.0 unifies external wallets into a single `walletAdapters: WalletAdapter[]`
array and removes the old singular `walletAdapter` resolver, the `loginWallet()`
method, and the 0.8-era `ui.renderWallets` slot / `/picker` bundle. The login
modal now renders one login entry per registered adapter automatically.

### 1. `walletAdapter` (singular resolver) -> `walletAdapters` (array)

`PollarClientConfig.walletAdapter` is replaced by `walletAdapters?: WalletAdapter[]`.
Built-in `FreighterAdapter` / `AlbedoAdapter` still auto-register; pass any extra
adapters as array entries (an entry overrides a built-in with the same `type`).

```ts
// BEFORE (0.9.x)
new PollarClient({ apiKey, walletAdapter: stellarWalletsKit({ network }) });

// AFTER (0.10.0)
new PollarClient({ apiKey, walletAdapters: stellarWalletsKitAdapters({ network }) });
```

### 2. `stellarWalletsKit(...)` -> `stellarWalletsKitAdapters(...)`

`@pollar/stellar-wallets-kit-adapter` now exports `stellarWalletsKitAdapters()`,
which returns a `WalletAdapter[]` (one per module) instead of a resolver. It is
also SSR-safe: it returns `[]` when there is no `window` and builds the real list
when it re-runs on the client. Requires `@pollar/core@^0.10.0` /
`@pollar/react@^0.10.0`.

### 3. `loginWallet(id)` -> `login({ provider: id })`

The dedicated wallet-login method is gone. Enter any wallet through the unified
login entry point, using the adapter's `type` as the provider id.

```ts
// BEFORE
client.loginWallet('xbull');
// AFTER
client.login({ provider: 'xbull' });
```

### 4. `ui.renderWallets` / `/picker` bundle removed

The 0.8 `ui.renderWallets` slot and the `@pollar/stellar-wallets-kit-adapter/picker`
bundle (`createStellarWalletsKitBundle`) no longer exist. The login modal builds
the wallet list from the registered `walletAdapters`, so you just pass them:

```tsx
// BEFORE (0.8/0.9)
<PollarProvider
  client={{ apiKey: '…', walletAdapter: bundle.walletAdapter }}
  ui={{ renderWallets: bundle.renderWallets }}
>

// AFTER (0.10.0)
<PollarProvider client={{ apiKey: '…', walletAdapters: stellarWalletsKitAdapters({ network }) }}>
```

### 5. Custom `WalletAdapter` authors

Adapters now carry display metadata: the constructor / factory takes a
`meta: WalletAdapterMeta` (at least `{ label }`) so the adapter can render its own
login entry. For example `new StellarWalletsKitAdapter('freighter', { label: 'Freighter' })`.

### 6. `@pollar/react`: `usePollar().walletAddress` / `walletType` -> `wallet`

The context no longer exposes `walletAddress` or `walletType`. Read the wallet
through `wallet: WalletInfo | null` instead.

```tsx
// BEFORE
const { walletAddress, walletType } = usePollar();
// AFTER
const { wallet } = usePollar();
const address = wallet?.address;
const custody = wallet?.custody; // 'internal' | 'smart' | 'external'
```

### 7. One-time re-login (SDK only)

The local storage namespace was widened (the apiKey hash went from 8 to 32 hex
chars), which orphans sessions persisted by older builds. Every user
re-authenticates once after the host app ships 0.10.0. No backend change, no
migration, no action required.

## 0.8.x → 0.9.0

The SDK surface drops the legacy wallet `publicKey` alias in favor of `address`,
and surfaces the internal wallet type as `'internal'` instead of `'custodial'`.
**The `sdk-api` wire is unchanged** — it still emits `'custodial'` and
`publicKey`, and `@pollar/core` ≥0.9.0 remaps both at the client boundary. So
SDKs ≤0.8.x keep working, sessions persisted by older SDKs are migrated
transparently on read, and no coordinated backend deploy is required.

### Most consumers — no change

If you read the wallet address through `usePollar().walletAddress`
(`@pollar/react`), nothing changes — it's resolved internally from
`session.wallet.address`.

### Required changes

#### 1. Reading the wallet address (headless `@pollar/core`)

`session.wallet.publicKey` is removed; read `session.wallet.address` (it always
held the same value).

```ts
client.onAuthStateChange((s) => {
  if (s.step !== 'authenticated') return;
  // BEFORE (≤0.8.x): s.session.wallet.publicKey
  // AFTER  (0.9.0):  s.session.wallet.address
  const addr = s.session.wallet.address;
});
```

#### 2. `wallet.type` `'custodial'` → `'internal'`

The developer-facing union is now `'internal' | 'smart' | 'external'`. Code
branching on `wallet.type === 'custodial'` must switch to `'internal'`.

#### 3. Custom `WalletAdapter` authors

`ConnectWalletResponse` is now `{ address }` only — drop the duplicate
`publicKey`.

```ts
// BEFORE
async connect(): Promise<ConnectWalletResponse> {
  return { address: pubkey, publicKey: pubkey };
}
// AFTER
async connect(): Promise<ConnectWalletResponse> {
  return { address: pubkey };
}
```

### Deploy ordering

`@pollar/core` 0.9.0 sends `address` (preferred) on `/tx/*` request bodies. The
`sdk-api` accepts **either `address` or `publicKey`** (`address` wins), so ship
the matching `sdk-api` change before/with `@pollar/core` 0.9.0.

### `@pollar/stellar-wallets-kit-adapter`

`connect()` now returns `{ address }` only. Requires `@pollar/core@^0.9.0` /
`@pollar/react@^0.9.0` (peer ranges pinned).

## 0.7.x → 0.8.0

`<PollarProvider>` is reshaped to make the wallet picker pluggable and to give
the consumer explicit control over the remote `/applications/config` fetch.
All changes are mechanical renames; nothing in `@pollar/core` moves.

### Required changes

#### 1. `config` → `client`

The provider's first prop is renamed from `config` to `client`. It now accepts
**either a `PollarClientConfig` (the current shape) or a pre-built
`PollarClient` instance**. The provider constructs the client at first render
in both cases.

```tsx
// BEFORE
<PollarProvider config={{ apiKey: '…', walletAdapter }}>

// AFTER (no behavior change beyond the rename)
<PollarProvider client={{ apiKey: '…', walletAdapter }}>
```

The pre-built form is useful if you want to keep a reference to the client
outside React (tests, server actions, jobs):

```tsx
const client = new PollarClient({ apiKey: '…', walletAdapter });
<PollarProvider client={client}>
```

> **Note**: the client is locked at first render. Changing the prop afterwards
> is ignored. To swap clients, unmount and remount the provider. This already
> matched the 0.7.x behavior — it's just now explicit.

#### 2. `styles` → `appConfig.styles`

The top-level `styles` prop moves under a new `appConfig` block whose shape
mirrors what `/applications/config` returns.

```tsx
// BEFORE
<PollarProvider config={{…}} styles={{ theme: 'dark' }}>

// AFTER
<PollarProvider client={{…}} appConfig={{ styles: { theme: 'dark' } }}>
```

#### 3. The remote-config fetch is now opt-out

If you pass `appConfig` (even as `{}`), the provider **skips** the `GET
/applications/config` call entirely. Missing fields fall back to the defaults
already baked into `LoginModalTemplate` (light theme, Pollar logo, no social
providers, etc.).

If you **don't** pass `appConfig`, the SDK fetches `/applications/config` on
mount exactly like 0.7.x did. The previous 3-level styles merge
(`remote.styles + propStyles + providers merge`) is removed: you now either get
the remote config or your local one, not a hybrid.

```tsx
// Force defaults, no network call:
<PollarProvider client={{…}} appConfig={{}}>

// Keep the existing remote-config behavior:
<PollarProvider client={{…}}>

// Local override of styles, no network call:
<PollarProvider client={{…}} appConfig={{ styles: { theme: 'dark' } }}>
```

#### 4. Remote-config errors now log to `console.error`

Previously, a failed `/applications/config` fetch was silently swallowed. It
now logs via `console.error('[PollarProvider] getAppConfig failed', err)`,
matching how the rest of `@pollar/core` reports unexpected failures.

### New: `renderWallets` slot

> **Removed in 0.10.0.** The `ui.renderWallets` slot and the `/picker` bundle
> below were superseded by the `walletAdapters[]` model. See the 0.9.x -> 0.10.0
> section above. The rest of this section applies only to 0.8.x / 0.9.x.

`<PollarProvider>` accepts a new optional `ui.renderWallets` slot that
replaces the hardcoded Freighter+Albedo list inside the LoginModal wallet
picker. If you don't pass it, the default Freighter+Albedo list is shown
exactly as before.

```tsx
import type { RenderWalletsSlot } from '@pollar/react';

const renderWallets: RenderWalletsSlot = ({ onConnect, authState }) => (
  <MyCustomWalletGrid onPick={onConnect} disabled={authState.step !== 'idle'} />
);

<PollarProvider client={{…}} ui={{ renderWallets }}>
```

For the common case of "drop in the Stellar Wallets Kit picker", the new
`@pollar/stellar-wallets-kit-adapter/picker` subpath ships a ready-made
bundle:

```tsx
import { createStellarWalletsKitBundle } from '@pollar/stellar-wallets-kit-adapter/picker';
import { Networks } from '@creit.tech/stellar-wallets-kit';

const bundle = createStellarWalletsKitBundle({
  network: Networks.PUBLIC,
  picker: { wallets: ['xbull', 'lobstr', 'freighter'] },
});

<PollarProvider
  client={{ apiKey: '…', walletAdapter: bundle.walletAdapter }}
  ui={{ renderWallets: bundle.renderWallets }}
>
```

### `@pollar/stellar-wallets-kit-adapter` — no required changes

If you already consume `stellarWalletsKit({ network })` for `walletAdapter`,
nothing changes. The root export stays the same callable
`WalletAdapterResolver`. React only enters the picture if you import from
`@pollar/stellar-wallets-kit-adapter/picker`, and is declared as an optional
peer dependency — headless consumers don't pull it in.

### Why the breaking change

- The previous `config: PollarClientConfig` prop leaked SDK plumbing
  (`storage`, `keyManager`, …) into the React API. `client` is a cleaner
  contract that also lets you reuse the constructed client outside React.
- The previous 3-way style merge was implicit and hard to reason about
  (props sometimes won, sometimes the remote did). The new "presence =
  opt-out" rule is one line and predictable.
- The wallet picker was hardcoded to Freighter+Albedo, which forced
  `@pollar/react` to bundle wallet-specific logos and labels. The
  `renderWallets` slot decouples the modal from any particular wallet
  ecosystem.

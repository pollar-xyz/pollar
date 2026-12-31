# Changelog

## 0.12.1

> `@pollar/core`, `@pollar/react`, `@pollar/react-native`,
> `@pollar/stellar-wallets-kit-adapter` and
> `@pollar/solana-wallet-standard-adapter`. Mostly additive on
> top of 0.12.0: Soroban auth entries signed by the Pollar wallet for x402 and other
> sponsored-fee flows, co-signed wallets signing those entries, hash memos,
> swaps on Solana, every modal in English, Spanish and Portuguese, conditional
> KYC form fields, ramp texts that name a route's limit, card funding from
> Solana and from co-signed wallets, Earn on Solana, USDC between the user's own
> wallets, a transaction review with a fee badge in every approval and status
> screen, the sign-in and KYC inline in a page (`<LoginFlow>`, `<KycFlow>`),
> swaps and ramps inline in a page (`<SwapModal inline>`, `<RampWidget inline>`),
> Hedera as a wallet chain on testnet, Arbitrum, Base and Arc as wallet chains, and
> fixes. The Stellar Wallets Kit and
> Solana Wallet Standard adapters are released as `0.12.1` with the SDK and
> require `@pollar/core@^0.12.1`; the kit adapter requires
> `@creit.tech/stellar-wallets-kit@^2.2.0`. `@pollar/privy-adapter` has no 0.12 release yet, and
> `@pollar/accesly-adapter` is deprecated and has no 0.12 release.
>
> **Passkey sign-in.** `client.loginWithPasskey()` and `client.signUpWithPasskey()`
> sign a user in with a fingerprint, a face or a PIN, and the login creates the
> app's wallets as any other does; the login modal shows the option when the
> dashboard turns it on (`styles.passkeyLogin`). The same passkey recovers a
> co-signed or self-custody wallet, with no second prompt. `client.signInMethods`
> and `openSignInMethodsModal()` (`<SignInMethodsModal>`) add a passkey, an
> email, Google or GitHub to an account that signs in another way, and remove one. On React Native, spread
> `createNativePasskeys({ rpId })` from `@pollar/core/adapters/react-native-passkey`
> into the client config; it needs `react-native-passkey` 3 and the app's domain.
>
> **Signing with a passkey.** A user can confirm every signature with a
> fingerprint, a face or a PIN instead of a click, and an app can require it or
> turn it off from the dashboard. Who signs up with a passkey starts with it on;
> `signInMethods.signWithPasskey(id)` and `signWithClick()` change it. The server
> refuses a signature that comes without it (`SDK_PASSKEY_SIGNATURE_REQUIRED`), a
> closed prompt ends in `SDK_PASSKEY_CANCELLED`, and
> `onPasskeySetupRequired(cb)` says when the user has to create one.
>
> **Arbitrum, Base and Arc.** An app that enables them gives each user a wallet
> there, with balances, `sendPayment({ chain: 'BASE', ... })`, history and USDC
> to and from every other chain (`client.bridge()`, `<BridgeModal>`). A co-signed
> or self-custody wallet has one 0x address on every EVM chain, so read an
> address next to its wallet's `chain`. On Arc the gas token is USDC. Swaps,
> ramps, cards, Earn and signing in with an EVM wallet are not on them. The
> links of `<BridgeModal>` open the explorer of the app's network.
>
> What an app on 0.12.0 can notice, each with its step in
> [UPGRADE.md](./UPGRADE.md#0120---0121):
>
> - `signAuthEntry` passes the signature confirmation, and so does `fundCard`:
>   a headless app under `'prompt'` with nothing subscribed gets
>   `SDK_CONFIRMATION_UNAVAILABLE`, and a `cancelled` funding outcome may carry
>   no `funding`. `fundCard` throws for a failed signature where it answered
>   `cancelled`.
> - `client.stellar.sep53.signMessage` and `cosign.recovery.exportWallet` ask
>   the user first; `cosign.relay`, `relayStamped` and `stamp` are private;
>   `ConfirmationRequest.kind` gains `sign_message` and `export_wallet`.
> - A user who signs with a passkey cannot sign from an app on an older SDK, nor
>   from React Native without `createNativePasskeys`. For them the
>   confirmation always shows, `'auto'` included, where something can show it.
> - Smart wallets are retired: `loginSmartWallet()` and `createSmartWallet()` end
>   in `SDK_SMART_WALLET_RETIRED`, and the login modal has no Smart Wallet button.
> - Closed unions gain a member, so an exhaustive `switch` or a `Record` over
>   them needs the new case: `WalletChain`, `RampChain` and `RampAdapterChain`
>   gain `HEDERA`, and `WalletChain` also `ARBITRUM`, `BASE` and `ARC`; `StellarMessageProof`, `Sep10Proof`, `SignAuthEntryOutcome`
>   and `CardFundingOutcome` gain `cosign_pending`; the send memo type gains
>   `hash`; the transaction and auth error codes gain values.
> - The React Native adapters import their peers statically: a missing peer
>   fails when the bundler resolves the adapter, not when its factory runs.
> - The providers open the recovery modal by themselves, once per session right
>   after sign-in, while a co-signed wallet has no recovery method.
> - A transaction past its confirmation window settles its state by itself.
> - The ramp widget asks the provider about a payment when the user comes back
>   to the page or the app.
> - Texts the ramp helpers return changed (`describeRampAction`,
>   `rampNoRouteText`, `rampResolutionText`), and a card provider registration
>   waits up to 60s.
> - Template props: `CosignModalTemplate` takes `explorerUrlOf` in place of
>   `explorerUrl` (in React Native, in place of `copied` and `onCopyHash`), and
>   `EnabledAssetsModalTemplate` takes `outcome` in place of `actionError`.
> - A 403 or a 410 on the session check at start keeps the session,
>   unverified, where it logged the user out.
> - A wrong or expired email code ends in `EMAIL_CODE_INVALID` or
>   `EMAIL_CODE_EXPIRED`, where every refusal ended in `EMAIL_VERIFY_FAILED`.
> - React Native: the send modal (and `openSendModal({ amount })`) takes a
>   decimal amount off Stellar where it took base units, and the login modal
>   offers no Freighter or Albedo.
> - React Native: the demo scaffolding (`AppShell`, `FeatureCatalog`,
>   `FeatureExample` and its forms, `AccountOnboarding`, `KycPreview`) and four
>   unused auth types are removed.
> - A card number or a CVC copied from the card modal leaves the clipboard
>   after 60 seconds.
> - A wallet that waits for its app to fund it carries `unfunded: true` and
>   reads "waiting for the app to activate it" where it read "could not be
>   created".
> - `<KycModal>` without `country` lists every option the app offers, where it
>   listed the ones for `MX`, and asks the user for their country when an
>   option needs one; `KycStep` gains `country`.
> - The client's network is the API key's: an app with a `pub_mainnet_` key
>   and no `stellarNetwork` reads `mainnet` from `getNetwork()` and
>   `usePollar().network`, where it read `testnet`. `stellarNetwork` is
>   deprecated.
> - `useCosign().loaded` stays false after a failed read (`loadFailed` says
>   so), and the co-sign prompt stays open on one.
> - The wallet adapters at `0.12.1` require `@pollar/core@^0.12.1`, and the kit
>   adapter `@creit.tech/stellar-wallets-kit@^2.2.0`.
> - A transaction outcome with `code: 'SDK_WALLET_NOT_READY'` for a wallet whose
>   creation failed carries `details: 'failed'`, where it carried the server's
>   sentence.
> - The card calls that wait on the provider, a ramp retry, a ramp wallet
>   set-up, a bridge and a custody migration wait 30 to 90 seconds for their
>   answer, where they failed at 10.

- **"Never ask" covers the setup of a co-signed or self-custody wallet.** Under
  `confirmation: 'auto'` (the dashboard's **Never ask**), the account's creation
  and the trustlines the app enables and pays for are approved on the device
  without a prompt, one after the other. The device reads the transaction again
  after it is rebuilt and votes only on that. A ramp step, a trustline the user
  pays for, an account on a new chain and anything that fails still show the
  prompt, and so does every other policy.
- **A refused auth-entry signature keeps its reason, and three modals show the
  server's sentence.** `signAuthEntry` on a wallet its app has not funded
  answers `details: 'unfunded'` like `signTx`, where it answered the server's
  English sentence and read "still being set up". The recovery,
  custody-migration and co-sign modals, web and React Native, show the
  sentence the server sent with an error whose code has no text of its own
  ("This wallet has nothing to move."), where they showed "Something went
  wrong". `failureText` and `thrownText` are exported from `@pollar/core`, and
  `thrownText` reads the `message` of the error's body when it has no
  `details`. The `logout()` documentation says an access token lasts 10
  minutes by default and 5 to 60 by the app's setting.
- **The app's KYC flow no longer lists every option when it cannot read the
  app's steps.** `openKycModal()`, `<KycFlow>` and the React Native flow read
  the steps the app requires and, on any error, listed the app's enabled
  options as if it had none, so a failed read let a user verify with an option
  the app's steps did not name. When the server answers
  `SDK_KYC_NOT_CONFIGURED` (the app's steps point at an option that cannot
  serve) the flow says "Verification is not available right now."; any other
  failed read is a load error whose refresh reads the steps again. Both are in
  English, Spanish and Portuguese, and the options are listed only when the
  read succeeded and the app has no steps.
- **`<FeaturePanel feature="kyc" />` in React Native opens the KYC flow.** It
  rendered a card that called identity verification "a preview in this demo"
  and did nothing. It is now a panel with a title, one line and "Verify my
  identity", which opens the flow `openKycModal()` opens; like the other
  panels it asks for a session first, where the placeholder showed signed
  out. `<FeatureModal feature="kyc">` renders the flow itself, where it showed
  the placeholder in a sheet. The three texts change in English, Spanish and
  Portuguese.
- **React Native stops a Stellar wallet that is still being created, or whose
  creation failed, before the server does.** The send panel, the receive panel
  and the wallet button of `@pollar/react-native` held back only a wallet
  waiting for its app to fund it: with one `CREATING` or `FAILED`, Send let the
  user review and confirm a payment the server then refused, and Receive showed
  the address with no warning. They now say what the web modals say and Send
  offers no payment. `walletNotReadyReason(wallet, chain, language)` moves to
  `@pollar/core` (still exported from `@pollar/react`). A transaction refused
  with `SDK_WALLET_NOT_READY` for a wallet whose creation failed reads "Your
  wallet could not be created on the network. Sign in again to retry." in
  English, Spanish and Portuguese, where it read "still being set up, try again
  in a moment": its outcome carries `details: 'failed'`
  (`WALLET_FAILED_REASON`) in place of the server's sentence.
- **A store that never answers no longer holds the client forever.**
  `client.ready()` waited on the app's storage and key manager with no limit,
  so a `localStorage`, Keychain or IndexedDB call that never settled left it
  pending: no request went out, a login stayed on its first step and nothing
  was logged. Each step of the start now waits its own time and logs which one
  ran out: the web key manager's IndexedDB open counts as a failed read after
  3s or when it is blocked, the two reads that only save a rejected first
  request (the DPoP nonce and the clock offset) wait 1s, the session read 5s
  and a key manager's `init()` 5s, and the removal of an old row is not waited
  for. A session read that answers late is restored if nothing happened
  meanwhile. A device key that could not be read (a slow or failed store, a
  locked Keychain) no longer ends the session bound to it: the client starts
  logged out and leaves the session in storage, and the next start restores it
  when the key is still there, where the session was removed for good.
  `KeyManager` gains the optional `storedKeyUnread()`, which the two built-in
  managers implement.
- **`<PollarProvider client={{ ... }}>` builds one client when React discards a
  render.** In `@pollar/react` the provider builds its client while rendering
  and told a repeated render from a new provider by the identity of the config
  object, which an inline `client={{ apiKey }}` (the README's form) changes on
  every render. When a child suspended under a Suspense boundary above the
  component that renders the provider, React threw the first render away and
  the second built another client: two clients on one API key, two session
  resumes racing over one refresh token, and a `storage` listener and a refresh
  loop nothing ever removed. A client now waits for the provider that mounts
  with it, a later render whose config has the same fields takes the waiting
  one (plain values by content; a storage, key manager, logger, `fetch` or
  adapter by reference), and one no provider mounts with is destroyed after
  five seconds. Providers with different keys still get a client each, and two
  that end up on one client no longer destroy it under each other.
  `@pollar/react-native` builds its client after mount and was not affected.
- **A wallet login started before `logout()` finishes keeps its wallet and its
  session.** Apps fire `logout()` without awaiting it and offer the login at
  once (the login modal and the wallet button of `@pollar/react` do). The
  registered adapters are one instance per wallet and the device key is one per
  origin, so the logout, when its revoke came back, disconnected the adapter
  the new login was signing with (`WALLET_CONNECT_FAILED`, or a session that
  could not sign), dropped the adapter and the stored wallet type the login had
  just saved, so `getWalletType()` read `null` and the wallet was not restored
  after a reload, and rotated the key the new session was bound to, which ended
  it on its next request. A logout now leaves the adapter and the key alone
  while a login it did not abort is running or has landed, the new session
  writes its wallet type again, and a session that lands while the old row is
  being removed stays `authenticated`. A logout with no login behind it
  disconnects the provider and rotates the key as before.
- **Eight calls the server answers slowly are no longer cut at 10 seconds, and
  the card and custody-migration modals read what happened after a request
  with no answer.** `issueCard`, `submitCardKyc`, the card secrets read behind
  `revealCardSecrets`, `retryRampOrder` and `setUpRampWallet` wait 30s,
  `bridge` waits the submit budget (`submitTimeoutMs`, 30s by default),
  `createCardHolder` 60s and `cosign.migrateWallet` 90s. They sent no budget,
  so the client gave up at the 10s default with `SDK_NETWORK_TIMEOUT` while
  the server went on and finished, and a second tap was a second request. In
  the card modal, web and React Native, an issue that ends in a timeout or a
  network error reads the cards before "Issue my card" is offered again: a
  card there means the issue went through, and when the cards cannot be read
  the modal offers "Check again" in its place. `issueCard` takes an
  `idempotencyKey` and sends it in the body of `POST /cards`: a repeat of the
  key returns the card it issued, and while its first request has no card yet
  the server answers 409 `SDK_CARDS_ISSUE_IN_PROGRESS`
  (`CARD_ISSUE_IN_PROGRESS_CODE`). Without a key every call issues a card, as
  before. The card modal makes one key per card the user asks for and sends it
  again on every retry of that ask; a success, a refusal or another card name
  starts a new one. On that 409 it reads the cards, and with none there sends
  the same key again every 4 seconds, five times at most, before the next tap
  becomes a new issue. A server without the field ignores it. In the
  custody-migration modal a timeout or a network error, and the server's 409
  `SDK_CUSTODY_MIGRATION_IN_PROGRESS` for a wallet it is already moving, keep
  "Move my wallets" disabled while the migration state is read every 5
  seconds: the modal closes when the wallets moved, the button returns
  with a plain sentence when the move failed, and it returns after 3 minutes
  when the state shows neither. Meanwhile it says the funds may still be
  moving, in English, Spanish and Portuguese, where it showed "Request timed
  out after 10000ms". `watchCustodyMove` and
  `CUSTODY_MIGRATION_IN_PROGRESS_CODE` of `@pollar/core` give an app with its
  own screen the same wait.
- **A Stellar swap shows what is sold and the least that arrives, before the
  confirmation and after it.** The swap modal of `@pollar/react` and the swap
  panel of `@pollar/react-native` draw the review from the quote the user
  accepted, whichever venue priced it: the asset and amount sold, the asset and
  minimum received, the venue and each issuer in the details. A venue answers a
  path payment, a contract call or a transaction of its own, and the
  confirmation was drawn from that alone, with no assets and no amounts, and the
  outcome was titled "Transaction" with only the hash. A trustline the swap adds
  first still asks as itself. A `path_payment_strict_send` or
  `path_payment_strict_receive` confirmed anywhere else (the provider's prompt,
  a headless `onConfirmationRequest`) is reviewed as a swap too, with decimal
  amounts.
- **The web pickers close on a pick, the bridge modal has a width, and assets
  with one code are told apart when sending.** In `@pollar/react`: a
  `PollarSelect` inside a `<label>` (the ramp's country, fiat, asset and route,
  the swap's assets, network and route, the bridge's chains) stayed open after a
  mouse click on an option, because the browser passes that click on to the
  label's field, which opened the list again; the list cancels it. The bridge
  modal is 420px wide like its siblings, where it took the whole window; it
  reads the balance when it opens, where "Balance" stayed a dash until another
  modal had read it, and shows the USDC of the known issuer when the wallet
  holds several assets with that code (React Native too); a click on its
  "Amount" label focuses the amount, where it pressed Max. The Send modal's
  asset list and field show a cropped issuer (`USDC · GA5Z...KZVN`) for assets
  that share a code, as the swap does. A cancelled ramp order is titled "The
  order was cancelled." in place of the step it never reached.
- **A retried request keeps its budget, the card modal tells "no steps" from
  "could not read", and Earn does not deposit against a balance it could not
  read.** The request the client sends again by itself after a DPoP nonce
  challenge or a refused proof waits as long as the first attempt was allowed
  to: a login, a ramp quote or order, a registry check, a registration or a
  co-sign vote fell back to the 10s default there, and only a submit, a KYC
  start and a ramp signature kept theirs. Starting a card funding has 30s, as
  the server reads the wallet, builds and sends before it answers. In the
  card modal, web and React Native, a failed read of the provider's steps is
  a load error with "Try again", where any failure read as "no steps" and the
  sign-up went on without them; only a server without the steps route (a 404
  that names no code) means none, and the error
  `client.getCardRequirements()` throws carries `body.httpStatus`.
  `<EarnModal>` blocks a deposit while the asset's balance could not be read
  and says "Balance unavailable"; a balance not read yet still blocks nothing.
- **The network comes from the API key; `stellarNetwork` is deprecated.** The
  client starts on the network its key names (`pub_mainnet_...` is mainnet,
  `pub_testnet_...` is testnet), which is the one the server uses for that key,
  and follows `application.network` when the application config loads and
  says otherwise. An app with a mainnet key that did not pass
  `stellarNetwork` was on `testnet` on the client: `usePollar().network`, the
  explorer links, the passphrase handed to an external wallet and the Solana
  chain handed to a wallet adapter were testnet's while the server worked on
  mainnet. `stellarNetwork` stays in `PollarClientConfig` as an optional
  deprecated field, and a value passed there, or a `setNetwork()` call, still
  wins over the key and the config. A key without one of the two prefixes
  starts on `testnet`, as before.
- **Texts: a fee the network refuses says so, and the history names its
  operations in English.** `TX_INSUFFICIENT_FEE` reads "The network fee was
  too low for the network right now. Please try again." in the three
  languages wherever the SDK resolves it; one of its two catalogs said the
  wallet lacked XLM, which is another failure (`TX_INSUFFICIENT_BALANCE`).
  The transaction history labels an operation in English the way it does in
  Spanish and Portuguese ("trustline", "contract call", "buy") instead of
  showing its id (`change_trust`). `createAccount()` on an embedded wallet
  answers "Embedded wallets are created on the server". On React Native the
  spinner shown while the client starts is announced as "Loading" in the
  user's language. The finding `@pollar/migrate` prints for
  `TransactionState` dates `awaiting_cosign` at 0.11.5.
- **Web modals: errors read as sentences, every card is a dialog, and one
  explorer per chain.** A failure with a code the catalog does not know shows
  the modal's own text, never the bare code (the swap quote, distribution
  rules, a card funding, a trustline in the assets and Earn modals), and a
  failed Create account in the wallet button says so under the item. Every
  modal card has `role="dialog"`, `aria-modal` and a name (a region when it is
  shown in the page). Send, Swap, Earn and the bridge build their explorer
  links with the shared `explorerTxUrl`, so a Solana transaction opens on
  `explorer.solana.com` from any modal, and a sent transaction shows View on
  explorer without unfolding its details. The swap shows no rate while a quote
  loads and tells two assets with the same code apart by their issuer; the
  send asset list answers the arrow keys, Home, End and Escape, and its Send
  button and its submit read the typed amount the same way. The history of an
  app with no network says there is nothing to show (`chainsStatus` on
  `TxHistoryModalTemplate`), `<AppKycFlow>` shows the KYC card with a spinner
  while it reads the first step, and the ramp widget does not ask for the
  balance twice on open. Amounts and dates follow the modal's language
  (balances, swap, Earn, distribution rules, history, sessions, card
  activity), Earn's Solana cards say their APY is after fees, the Spanish
  review says "Intercambiar" as the swap modal does, "1 of 1 step done" is
  singular, and the ramp texts use three plain dots. A co-signed card funding
  left waiting says "The payment waits for your approval on this device".
  `WalletButtonTemplate` takes `createAccountError`. The KYC status badge and
  the wallet button's spinner take the theme's colours, and the wallet
  button's base rules live in its own stylesheet.
- **React Native.** A copy the device refuses says "Could not copy" in a
  review's copy button, `<AppKycFlow>` shows the KYC card while it loads, a
  co-signed card funding left waiting says so, the bridge and the Earn panel
  link to the same explorers as the rest, the ramp's support link opens
  through the https-only opener, and a payment that expires more than 24 days
  away no longer re-renders at once (web too: a timer cannot wait longer than
  2^31 - 1 ms).
- **Core: a retry keeps its login, a bridge step waits like a submit, and a
  Stellar payment can be named.** A login started right after a `logout()` that
  was not awaited (the login modal's Retry does this) keeps its own steps:
  `idle` is not written over it. `listSessions()` and `revokeSession()` wait for
  the client to finish starting, so a call made before `ready()` reads the
  session being restored and a start that failed rejects with its own cause.
  `signBridgeStep()` sends the signature with the submit timeout
  (`submitTimeoutMs`), and when the call gets no answer it reads the transfer
  again and returns it if it moved past that step, as `signRampLeg()` does.
  `fundCard()` on a co-signed wallet refuses, with
  `SDK_COSIGN_VERIFICATION_FAILED`, a request whose amount is not the one the
  user confirmed (a Stellar payment or a Solana transfer). `solana.callProgram()`,
  `earnSolanaDeposit()` and `earnSolanaWithdraw()` check that the user's own
  Solana wallet is connected and can sign before they ask for confirmation.
  `sendPayment()` on Stellar takes `idempotencyKey`, and so do
  `buildAndSignAndSubmitTx()` and `runTx()` as a fourth argument
  (`{ idempotencyKey }`): for a wallet Pollar signs for, a retry with the same
  key answers with the payment already sent.
- **Packaging: what is published is built at publish time, and says what it
  bundles.** Each released package runs its build right before it is packed
  (`prepublishOnly`), so a stale `dist/` cannot be published. `@pollar/core`'s
  and `@pollar/react`'s `NOTICE` list the third-party code inside their built
  files with its license (`@stellar/freighter-api`, `openapi-fetch`, the wallet
  adapters derived from stellar-wallet-kit; `qr.js`). `@stellar/freighter-api`
  and `qr.js` are development dependencies: they are compiled into the build
  and never imported from it, so an app does not install them.
  `packages/react/.npmrc`, which pointed the `@pollar` scope at a private
  registry inside the repository, is deleted.
- **Tests and CI.** CI runs on Node 20 and Node 24, with read-only permissions,
  actions pinned by commit, and three more steps: the React Native component
  tests, a type check of the example apps and the wallet adapters' smoke test.
  A release candidate publishes `@pollar/migrate` with the SDK. The wait for
  the end-to-end run of a candidate only takes a run created after it was
  started, so a second test of one tag does not report the first one's result.
  The publish check covers the six released packages. `npm run release:tag`
  refuses to tag unless each of them is on npm at that version, published from
  the commit being tagged. The third-party review bot workflow is removed.
  `npm run test:smoke` is a runner script (`tests/run-smoke.cjs`), and a change
  to `tsconfig.base.json` invalidates the build cache. A release candidate
  also runs the React Native tests and the example apps' type check before it
  publishes, and its version takes no leading zero (`rc.05` is refused by the
  script and by the workflow). The Solana example reads the wallet registry
  once more when it subscribes, so a wallet that registers in between is
  listed. New tests: a request
  whose DPoP proof is refused (`jti-replay`, `iat-skew`) is sent again with a
  fresh proof and no refresh, and a read refused for its clock learns the
  offset from that 401; a co-signed `signAuthEntry` settles by itself on the
  hash the device computed; a card funding from the user's own Stellar wallet
  submits the signature it got; the two wallet adapters. Test headers and names
  say what each file runs, and several assertions that checked a count or a
  length check the value.
- **The wallet adapters are released with the SDK, as `0.12.1`.**
  `@pollar/stellar-wallets-kit-adapter` and
  `@pollar/solana-wallet-standard-adapter` take the SDK's version and require
  `@pollar/core@^0.12.1`, so a release candidate of the SDK and the stable that
  follows it carry the same adapters.
  - **Kit adapter: the peer range on `@creit.tech/stellar-wallets-kit` is
    `^2.2.0`.** The default list imports the Bitget, OneKey, CactusLink and
    Fordefi modules, and 2.2.0 is the first kit that ships all four: with
    `^2.0.0` an app on kit 2.0 or 2.1 failed when its bundler resolved the
    adapter.
  - **Kit adapter: every signature names the network.** `signTransaction`,
    `signAuthEntry` and `signStellarMessage` pass the passphrase the kit was
    initialised with, where the kit filled in its own default.
    `getPublicKey()` answers with the address this wallet connected and `null`
    while another module is the selected one, where it read the kit's one
    active address. A second `stellarWalletsKitAdapters()` call with another
    `modules` list logs a warning and returns adapters for the modules the kit
    holds, where it returned adapters the kit could not connect.
  - **Solana adapter: `onSolanaWalletsChange(listener, options?)`.** Calls
    `listener` with a fresh adapter list each time a Solana wallet registers or
    unregisters, for an extension that injects after
    `solanaWalletStandardAdapters()` ran. A client reads `walletAdapters` once,
    so build it again with the new list (the README has the provider pattern).
  - **Solana adapter: it follows the wallet's account.** After the user
    switches account in the wallet, a signature and `getPublicKey()` use the
    account the wallet lists, where they kept the one from `connect()`.

- **The review picks a token's logo by its issuer, mint or contract, and shows
  the whole destination of a send (web and React Native).** The logo next to an
  amount was chosen by the asset's code, so a "USDC" from any issuer was drawn
  as Circle's. It is chosen by the chain and the token's identity there (the
  Stellar issuer, the Solana mint, the Polygon contract, or the chain's own
  coin): USDC and USDT at their known addresses and XLM, SOL and POL draw
  their logo, and any other token draws its initial. For a transaction the
  client built, the identity is read from the envelope, not from the summary
  beside it; for a ramp step it is the token the request itself names, and
  the far end of a bridge draws no known logo. The lists the platform itself
  names (a ramp's assets, an Earn opportunity, the bridge's USDC) keep their
  logo by code. A send, a payment and a new account show the destination
  address whole under the flow, where it showed four characters of each end
  and kept the rest behind "Show details"; a payment the SDK builds lists its
  asset as `CODE:ISSUER` in the details. `readStellarTransaction()` is exported
  from `@pollar/core` for it.
- **Eleven more failures read as a sentence in English, Spanish and
  Portuguese.** `transactionErrorMessage()` has a text for a declined and for
  an unavailable confirmation (`SDK_CONFIRMATION_DECLINED`,
  `SDK_CONFIRMATION_UNAVAILABLE`, which showed the developer's English note to
  the user), a wallet that is missing or still being set up
  (`SDK_WALLET_REQUIRED`, `SDK_WALLET_NOT_READY`), a trustline that cannot be
  added or removed (`INSUFFICIENT_FUNDS_FOR_TRUSTLINE`,
  `TRUSTLINE_HAS_BALANCE`), a signature the backend could not make or read
  (`SOROBAN_AUTH_SIGN_FAILED`, `TX_INVALID_SIGNED_XDR`), a swap with no route
  or no price (`SDK_SWAP_NO_ROUTE`, `SDK_SWAP_QUOTE_ERROR`) and a wallet that
  cannot fund a card (`SDK_CARDS_FUNDING_WALLET_NOT_READY`).
- **The device holds a co-sign request to the call that opened it, and to a fee
  ceiling on Polygon.** The device picks how it reads a Solana payload by the
  request's `operation`, a label the server sets: a swap may call a router it
  cannot read into, a program call any program the request names. A signing
  call now refuses a request whose label is not its own (`sendPayment` wants
  `transfer`, `swapSolana` `swap`, `solana.callProgram` `program_call`, Earn
  its deposit or withdrawal), with `SDK_COSIGN_VERIFICATION_FAILED`. A Polygon
  request whose `gas * maxFeePerGas` passes 0.5 POL, the cap custody builds
  under, is refused: the device read
  both numbers and bounded neither, so a request could burn the wallet's POL
  in fees while its call matched. In a Solana transfer the rent of the
  recipient's token account must come from the fee payer or the sender. A hex
  payload with a character that is not hex is refused, where it was read as
  zeros. `recognizedSetupRequest()` no longer reads a `change_trust` with a
  limit of 0, which removes a trustline, as wallet setup.
- **`client.stellar.authEntrySigner()` checks the signature it hands back.**
  Given a preimage, it answers a raw signature for stellar-sdk or x402 to put
  in the entry. That signature is verified here against the preimage and the
  wallet's key, whether the backend or the user's own wallet made it, and a
  wrong one throws before the caller builds a transaction on it.
- **A co-sign request the call leaves open goes back to the prompt, and a ramp
  leg's signature waits for the leg.** A vote that got no answer twice, hit a
  rate limit, or was still unsettled after the wait ends in `cosign_pending`;
  the request had been kept out of the co-sign state for the vote and stayed
  out, so no prompt offered it. It is put back and the pending requests are
  read again. `signRampLeg` sends the signature with the submit timeout
  (`submitTimeoutMs`, 30 s by default) where it had the 10 s default, since the
  server runs the leg before it answers; with no answer the order is read
  again and returned when it moved past the action, so the user is not asked
  to sign a leg that already ran. A Stellar wallet login connects the wallet
  before it opens the login session, as the Solana one does: a wallet that
  opens a window to connect is no longer blocked by the browser.
- **The recovery phrase is shown only after the user confirms, and the device's
  raw relay is private.** `client.cosign.recovery.exportWallet()` reveals the
  key to every account of the wallet, and it ran on the call alone. It asks
  first, under every policy (`'auto'` and an open window included): the prompt
  is a `ConfirmationRequest` of the new kind `export_wallet`, a no throws
  `SDK_CONFIRMATION_DECLINED`, and a client with nothing subscribed throws
  `SDK_CONFIRMATION_UNAVAILABLE`. The recovery modals (web and React Native)
  show the prompt over themselves and stay as they were on a no.
  `client.cosign.relay()`, `relayStamped()` and `stamp()` are private: with
  them any script in the page could have the device stamp an activity of its
  own choosing (an export, a new credential). Every activity the SDK needs has
  its own method, and that method builds the one body it is for.
- **A SEP-53 message is shown before it is signed.**
  `client.stellar.sep53.signMessage()` passes the signature confirmation, with
  the message in the prompt (`ConfirmationRequest.kind: 'sign_message'`,
  `message`); it signed on the call alone, whatever the policy. A wallet that
  cannot sign a message is told so before any prompt. Two signatures stay
  outside the confirmation, and `PollarClientConfig.confirmation` says so: a
  smart (passkey) wallet's send, which the device's passkey prompt confirms,
  and a SEP-10 challenge, which moves nothing.
- **`fundCard` answers `cancelled` only when the user declines.** A decline is
  a no at the confirmation, in the user's own wallet, or a rejected co-sign
  request. On an external Stellar wallet every other outcome read as
  `cancelled` too: a wallet that was not connected, a signature the backend
  refused. Those throw now, a `PollarApiError` with the failure's code when it
  has one, as the co-signed and bridge paths do (they threw an `Error` whose
  message was the code). An external Solana wallet's decline is read off the
  signing call itself, where it was read off the shared transaction state and
  missed after a fresh login. The card modals show the failure's sentence in
  the modal's language.
- **`sendPayment` off Stellar takes an `idempotencyKey`.** On Solana, Polygon
  and Hedera the key was minted inside the call, so a retry after a response
  that never arrived was a second payment. Pass the same key when retrying and
  the backend answers with the transfer it already sent.
- **The confirmation shows the memo and a token's own amount, values an
  external wallet's payment, and is not asked for what cannot be signed.** A
  Stellar payment's memo (text, id or hash) is in the prompt's details. An auth
  entry for a token transfer shows a decimal amount only when its contract is
  a known Stellar asset contract; any other token shows the integer the
  contract counts in (`details.amountBaseUnits`), where every contract was
  read with 7 decimals. Under a confirmation window, the payment an external
  Stellar wallet is about to sign counts by its value, read from the built
  envelope (one payment and nothing else), and a Polygon token is priced
  whatever the case of its address. `signAuthEntry` and `swapSolana` check
  that the wallet can sign before they ask. A Stellar transaction the network
  refuses at once carries its `code` in the outcome and in the transaction
  state (`TX_INSUFFICIENT_BALANCE`, `TX_NO_TRUSTLINE`), where it had only the
  raw `resultCode`.
- **Co-sign: the quorum check names the user's identity, a rejection reads the
  signing provider first, and recovery keeps the server's codes.**
  `inspectQuorum()` counted the device as registered when its key hung from
  any user of the wallet's organization; it must be a credential of the user's
  own identity, and that identity a root user. `cosign.reject()` reads the
  request from the signing provider before it cancels, so a vote that
  completed while its call timed out is not cancelled. A read of the pending
  requests that left before a vote is not handed to the next caller.
  `cosign.recovery.status()`, `requestDeviceEnrollment()` and `rejectDevice()`
  throw the code sdk-api answered with (`RATE_LIMITED`, a suspended user)
  where every refusal was `SDK_COSIGN_UPSTREAM_ERROR` or
  `SDK_COSIGN_REQUEST_NOT_FOUND`. Confirming the address the wallet already
  holds clears it and sets it again: when the second step is refused the
  address goes back. The throwaway keys of an email recovery and of an export
  are kept as bytes and overwritten when the call ends.
- **React Native: a Copy button without a clipboard says so.** The package has
  no clipboard module: copying goes through `platform.copyText`, and
  `usePollar().copyText` rejects when the app passed none. The copy buttons on
  the card (number, expiry, CVC) left that rejection unhandled; they show
  "Could not copy" in the modal. The README has the adapter for
  `expo-clipboard` and `@react-native-clipboard/clipboard` in its setup.
- **A copied card number or CVC leaves the clipboard after 60 seconds (web and
  React Native).** Best effort, and only while the clipboard still holds that
  value. On the web the clipboard is read only when the browser already
  granted it; in React Native through the new optional `platform.readText`.
  Where it cannot be read, it is emptied while the value is the last one the
  SDK copied, so a later copy from a Pollar modal is left alone. A clipboard
  that refuses is left as it is and nothing is thrown. `copyText` in
  `usePollar()` (React Native) takes `{ clearAfterMs }`, and the web
  `<CopyButton>` a `clearAfterMs` prop.
- **React Native: the send modal takes a decimal amount on every chain.** Off
  Stellar it asked for integer base units (lamports, wei, tinybars). The amount
  is converted with the token's decimals: the native coin's (SOL 9, POL 18,
  HBAR 8) or the ones the enabled asset carries, and an amount with more
  decimals than the token has is refused instead of rounded. A token whose
  decimals the client does not know keeps the base-unit field, labelled
  "Amount in base units". `openSendModal({ amount })` follows the same rule.
- **React Native: the login modal offers no browser wallet.** Freighter and
  Albedo are a browser extension and a popup; the "Wallet" button that listed
  them is gone, whatever the dashboard enables. `LoginModalTemplate` still
  accepts `embeddedWallets`, `onFreighterConnect` and `onAlbedoConnect`, now
  optional, deprecated and unused. An app with its own adapters under those
  ids calls `login({ provider })` itself.
- **The transaction modal links to the explorer of the transaction's chain (web
  and React Native).** `<TransactionModal>` built a stellar.expert link for
  every hash. It follows the chain of the build, or of the hash itself when
  the transaction ran without one (a send on Solana, Polygon or Hedera).
- **The co-sign prompt tells a failed read from an empty queue (web and React
  Native).** A read of the pending requests that failed counted as "nothing
  waits" and closed the prompt, and an outcome left from an earlier flow could
  close it before its first read. It closes by itself only once it knows what
  waits (its first read, or a request resolved in it), shows a spinner until
  then, and says the read failed with a Retry. `useCosign()` (web) returns
  `loadFailed`, and its `loaded` stays false after a failed read.
  `CosignModalTemplate` takes `queue` and `onRetryLoad`.
- **React Native: smaller fixes in the modals.** The balance list keys its rows
  by chain, code and issuer (the same code on two chains shared a key), names
  the chain of each row when there is more than one, and shows a dash for a
  balance that could not be read. A transaction signed and not yet sent shows
  its status without a spinner, and the web status view shows that status at
  all. Links the server sends (card terms, the card's verification page, a
  registration's terms, the KYC page) open only when they are https. The
  login's auto-close timer is cleared when the modal unmounts. An error while
  reading the card again after a step is shown in the card modal, web
  included, where it was an unhandled rejection. `<ProviderRegistrationModal>`
  without `corridorId` or `cardProviderId` shows its load error instead of
  calling the API with an empty id (web included). A chain logo that does not
  load leaves no empty ring, and an accent color that is not `#rgb` or
  `#rrggbb` no longer produces an invalid tint. `TransactionModalTemplate`'s
  `copied` and `onCopyHash` are optional and deprecated, as on the web. The
  ramp texts know `SDK_RAMPS_ORDER_NOT_CANCELLABLE`.
- **React Native: the demo scaffolding is removed.** `AppShell`,
  `FeatureCatalog`, `FeatureExample`, `PaymentForm`, `BalanceLookup`,
  `SignTransactionForm`, `PaymentRequestForm`, `AccountOnboarding`,
  `KycPreview` and their types, and the unused `AuthProviderProps`,
  `AuthContextValue`, `LoginButtonProps` and `AuthModalProps`, are not
  exported by `@pollar/react-native`. They were a demo app's screens, not SDK
  surface: an app builds its own shell and opens the modals with
  `openSendModal()`, `openSwapModal()` and the rest of `usePollar()`. The
  panels those modals render (`FeaturePanel`, `SendPanel`, `SwapPanel`,
  `RampPanel` and the others) stay exported. `@pollar/migrate` reports an
  import of a removed name (`react-native-demo-removed`).
- **A listener of the app that throws breaks nothing.** Every store hands its
  value to each listener on its own, as the transaction store did: auth,
  network, history, balance, assets, sessions and locale. A listener that threw
  on the reset a logout or a login causes left the client between two states
  (`authenticated` on the outside with no session inside, or a login ending in
  `UNEXPECTED_ERROR` with its session stored), and one that threw on the replay
  of its own subscribe call lost its unsubscribe handle. The error goes to the
  log and the rest goes on.
- **A storage that fails costs persistence, not the session.** A session write
  that fails at login (a locked Keychain, a value over the adapter's limit)
  leaves the login `authenticated` for this run, with the refresh armed; a read
  that fails at start leaves the client ready and logged out, and one that
  fails on a restore keeps the session in memory; a removal that fails at
  logout still ends in `idle`. A DPoP or co-signing key generated because the
  stored one could not be read stays in memory: it is not written over a key
  that sessions are still bound to, so the next start finds the old one.
- **`logout()` finishes what it started when the access token expired.** The
  server answers that logout with a 401, the client renews the token and now
  sends the logout again, so the session is revoked on the server and not only
  dropped locally. When that renewal fails (the refresh token was revoked from
  another device), the logout still disconnects the wallet adapter and rotates
  the DPoP key: it took the cleared session for a newer login and returned,
  and `@pollar/react` signed the user back in from the provider session left
  behind.
- **A 403 or a 410 on the session check keeps the session.** The server
  answers a revoked session with a 401. A 403 is about the request (an origin,
  an IP or an API key it refuses) and a 410 about the API version, so the
  session stays, unverified, and is checked again with the usual backoff
  instead of logging the user out.
- **Tabs that refresh together send the refresh token once.** Where the browser
  has Web Locks, a refresh runs under a lock per API key; the tab that waited
  takes the token the first one stored and skips its own request, so a spent
  refresh token is never the one that ends up persisted. React Native and
  runtimes without the API refresh as before.
- **A token's expiry is read on the server's clock.** The proactive refresh and
  the check at start add the offset learned from the server's `Date` header, as
  the DPoP proofs do: a device whose clock is behind no longer serves an
  expired token, and one ahead no longer refreshes in a loop. `maxIdleMs` now
  takes effect, since the refresh itself does not count as activity.
- **A 401 that is not about the token spends no refresh.** A 401 from a login
  endpoint (a login session that expired or was already used) and a 401 to a
  request sent without a token return as they are; a failed second login no
  longer costs the user the session they still hold. A request the client
  cannot sign with a DPoP proof goes out without `Authorization` instead of as
  `Bearer`, which the server refuses for every token the SDK holds.
- **The email code's refusals reach the login, in the modal's language.** The
  server answers a wrong, expired or locked code with a 4xx, and the flow read
  the code from the wrong field: all three ended in `EMAIL_VERIFY_FAILED`
  "Failed to verify code". They end in `EMAIL_CODE_INVALID`,
  `EMAIL_CODE_EXPIRED`, and `EMAIL_VERIFY_FAILED` with the backend code
  `EMAIL_CODE_LOCKED` and a text that says to wait; the login modals clear the
  boxes after each. `authStateErrorMessage(state, language)` gives the line the
  modals show: the catalog's text for the backend `code`, else a text per
  `errorCode` in Spanish and Portuguese, so a failed wallet, passkey or OAuth
  login no longer reads in English in a translated modal. A passkey failure
  carries its backend `code`.
- **Smaller session and login fixes.** `destroy()` during the client's start
  leaves no visibility subscription behind, ends an open confirmation as
  declined and drops its subscribers. Reads ask the browser not to answer from
  its HTTP cache. The login status stream keeps an event, or a character, that
  arrives cut between two reads, and reads a last event sent without its blank
  line. Google and GitHub sign-in fail at once, with the reason in the log, on
  a runtime with no way to open the page (React Native without `openAuthUrl`
  and `oauthRedirectUri`), instead of waiting for the login timeout. A Solana
  wallet connects before the first request, while the user's click still lets
  it open its window. A wallet read back as `CREATING` after a `FAILED` is
  watched until it lands, and a readiness check issued before another tab
  wrote `READY` does not walk it back. Base64url input with a character outside
  the alphabet throws in any position.
- **Web modals answer the keyboard.** Escape closes a modal wherever a click
  on its backdrop does: never during a signature, a transfer or a submit in
  flight, and never on a signature or co-sign prompt, which is answered with
  its buttons. Opening a modal moves focus into it and closing it puts focus
  back where it was; Tab stays inside the modal; the page behind does not
  scroll while one is open. With one Pollar modal over another only the top
  one answers. The requirement form, the registry check, the provider
  registration and the recovery modal stay open while they submit. A modal
  over a host's React Aria, Radix or Headless UI modal behaves as before.
- **The email code input keeps the whole code when autofill replaces a digit.**
  An OTP autofill over a box that already holds a digit (a refused code left on
  screen) dropped the first digit and, with every box filled, submitted a wrong
  code. The input records each box's selection before the change, so the six
  autofilled digits are the code that is submitted, whether they replace the
  old digit or land beside it. Contributed in #91.
- **Send, Swap and Earn read a co-signed wait as in progress.** While a
  co-signed wallet waits for the device's vote (`awaiting_cosign`) the header
  says "Sending..." instead of "Confirm Send"; the modal can still be closed,
  since the request carries on by itself. `IN_FLIGHT_STEPS` is one set for the
  three modals and the status view.
- **Modal fixes.** A wallet derived after the login (a Solana wallet for a
  swap, a rail wallet set up for a route) reaches the chain pickers: the
  provider compared sessions without their `wallets`. "I am done" on the card's
  verification reads the card when the holder is approved instead of ending on
  a spinner (web and React Native). "Try again" on a failed swap sends the
  quote again, or goes back to the form when the price lapsed; it did nothing.
  Send and Swap read "Available" and Max from the latest balance, not from the
  one current when the asset was picked. The sessions list scrolls inside its
  card, so "Sign out everywhere" stays in view. The app's own KYC opens a
  registry check on its own screen instead of as a verification option (web
  and React Native). A modal that crashes is closed from `componentDidCatch`
  instead of during render, and the confirmation prompt gets a fresh boundary
  per signature. A refused clipboard write, a throwing trustline change and a
  failed card load no longer leave an unhandled rejection, a stuck row or
  "cards are not available" beside the real error. The step indicator of the
  ramp widget keeps its own spacing (a second rule with the same class
  overrode it). The context's `signTx` takes `{ skipSponsorship }`.
- **The KYC modal assumes no country for an option the backend chose.**
  `<KycModal providerId>` without `country` (the card flow, a step of the app's
  own KYC) starts the option with no country, and the backend takes the
  option's own: it used to send `MX`.
  "Start again" opens the option the way it was opened. "I'm done" stops
  reading the status when the modal closes (`pollKycDecision` and
  `pollKycStatus` take a `signal`).
- **The card terms name no link the provider lacks.** Without a `termsUrl` the
  terms line is plain text; the placeholder link and its "demo" wording are
  gone.
- **`@pollar/react` exports the pieces a custom template needs.** The props of
  `LoginModalTemplate`, `KycModalTemplate`, `RampWidgetTemplate`,
  `TxHistoryModalTemplate` and `DistributionRulesModalTemplate`;
  `AmountField`, `useWalletAvailable`, `ConfirmModal` and `TxReview` with
  `TxReviewData`. `copied` and `onCopyHash` on `TxStatusView` and on the
  Send, Swap and Transaction templates are optional and deprecated (the hash
  copies from the details), as are `LoginButtonProps` and `AuthModalProps`,
  which no component takes.
- **Ramp orders are followed to their end, on the server's clock.** An order
  whose legs are all done is read until its state says `completed`: the
  polling used to stop between the two writes and leave "processing" on screen
  (`isRampOrderSettled`, `rampOrderStopped`). Deadlines the server stamps (a
  quote's, a signature's and a payment's `expiresAt`, `nextPollAfter`) are
  compared against `serverNow()`, the device clock corrected by the server's
  `Date` header, so a phone whose clock is minutes off neither closes a payment
  early nor offers a lapsed signature. A payment code leaves the screen the
  moment its window closes.
- **The ramp widgets keep the order the user is on.** A read, a payment check,
  a signature, a retry or a cancel that answers after the user moved to another
  order no longer replaces it, and a check that fails after the order moved
  past the payment shows nothing. A route is told apart by its asset's issuer
  and its rail's country too, and a route that waited on an approval is taken
  again only when exactly one quote matches it. A quote that fails while a
  route is resumed keeps its own error instead of "that route is no longer
  available". A failed load of the routes says so, with Refresh, instead of "no
  routes". An order re-submitted with edited details after its first answer was
  lost (`SDK_RAMPS_ORDER_INPUT_MISMATCH`) opens the order that already exists
  instead of looping on the form. `SDK_RAMPS_NOTHING_TO_RETRY`,
  `SDK_RAMPS_WALLET_UNSUPPORTED` and `SDK_COSIGN_NOT_CONFIGURED` have a text in
  the three languages.
- **The React Native ramp widget has "I've paid" and Refresh.** The payment
  screen asks the provider about the payment on the press and then every 10
  seconds for two minutes, as the web widget does, and Refresh reads the order,
  the quotes or the routes again.
- **Ramp limits in Spanish group like Portuguese.** "Esta ruta acepta al menos
  14.500,5 BOB": a dot for thousands and a comma for decimals, as the
  countries these routes serve write amounts. `rampNextApproval` counts an
  off-ramp's payment to the provider, which the user signs, as the approval
  still to come.
- **A wallet that waits for its app to fund it says so, instead of "could not be
  created".** In an app that funds its wallets itself, API v3 marks a Stellar
  wallet whose account is not on the ledger with `unfunded: true` next to
  `provisioning: 'FAILED'`. `WalletInfo` and the persisted wallet carry
  `unfunded` from the login, `createWallet()` and `refreshWalletState()`;
  the flag goes when the wallet reads `READY`, and `onWalletStateChange` emits
  when it appears or goes. Nothing polls for such a wallet. The web wallet
  button, receive modal and send modal (`walletNotReadyReason`) say "Your
  wallet is waiting for the app to activate it on the network." (en, es, pt)
  where they said to sign in again, and Send stays disabled; the React Native
  wallet button, receive and send panels show the same sentence and do not
  offer a Stellar payment. Opening Send reads the wallet state again. A
  Stellar transaction refused with `409 SDK_WALLET_NOT_READY` and the reason
  `unfunded` ends with `details: 'unfunded'` (`WALLET_UNFUNDED_REASON`), which
  `transactionErrorMessage` reads as that sentence, and the client reads the
  wallet state again. A stored session without the flag, and a server that
  never sends it, behave as before.
- **The device holds a Solana CCTP burn to the relayer and the fee ceiling its
  request states.** A co-signed burn's `details` carry `destinationCaller`
  (who may relay the mint, 32 bytes as 0x hex, all zeros for anyone) and
  `maxFee` (USDC base units); the device compares both with the instruction it
  is asked to sign and refuses a burn that names another relayer or another
  ceiling, as it does for the amount, the domain and the recipient. A request
  that states neither (a server that predates them) or no `maxFee` is checked
  on the rest and reported as `partial` in `CosignVerification`, so the prompt
  leaves out its "Checked" mark.
- **A registration with a route's provider states what the user agreed to
  share.** `submitProviderRegistration(corridorId, fields?)` (core and the
  client) sends the list the consent screen showed, and the server refuses,
  with `KYC_REGISTRATION_CONSENT_INVALID`, a registration that would share
  another one. `<ProviderRegistrationModal>` (web and React Native) sends the
  fields it listed; on that refusal it reads the list again, clears the
  checkbox and asks the user to accept the current one. A card provider's
  registration takes no list.
- **The KYC modal assumes no country.** `<KycModal>` without `country` (and
  `openKycModal()`, `<KycFlow>`, the app's own KYC) asks for the list of
  options with no country, and the list is every option the app offers:
  an app outside Mexico that passed none read "No providers available for your
  country". `getKycProviders(country?, corridorId?, cardProviderId?)` takes the
  country as optional, in `@pollar/core` and on the client. An option that
  serves several countries, started with none, answers `country_required`:
  the modal shows a `country` step where the user picks theirs (a searchable
  list in React Native) and starts the option with it, and a country the
  option does not serve asks again. `KycStep` gains `'country'`, and
  `KycModalTemplate` takes the optional `forCountry`, `pickedCountry`,
  `onPickCountry`, `onConfirmCountry` and `onBackToProviders`. An empty list
  says "for your country" only when the app named one. `countryCodes()` in
  `@pollar/core` lists the ISO 3166-1 alpha-2 codes a picker offers. Needs
  sdk-api with the optional `country` on `GET /v3/kyc/providers`.
- **A co-signed Stellar transaction is read before the device votes, and a
  request is held to what the call asked for.** The device compared a Stellar
  transaction with a hash that came from the same answer as the transaction,
  so the check said nothing about what it did. It now reads the envelope, with
  no Stellar library, and refuses one that is not what its request says: a
  payment, a new account or an order-book swap to another destination, asset
  or amount; an account merge; a change of signers the request does not name.
  The client also ties the request to its own call: `signTx` and
  `signAndSubmitTx` sign only the bytes they sent, `signAuthEntry` only the
  entry it was handed (with the expiration asked for), and a payment, a
  transfer on Solana or Polygon and a Solana swap only the destination, the
  amount and the tokens the user confirmed. A request that fails either check
  is closed and the call ends in `SDK_COSIGN_VERIFICATION_FAILED`.
  `CosignVerification` gains `partial`: the payload matches its hash but the
  device could not read all of it against the request (a contract call, an
  operation it does not read, more moved than the request describes); the
  co-sign prompt then leaves out its "Checked" mark. A ramp step drawn as a
  payment shows the recipient the device checked.
- **`fundCard` asks before it moves anything.** It was the one call that moved
  funds without the signature confirmation: a custodial wallet paid inside the
  request and a co-signed wallet's device voted unasked. It now passes the
  confirmation once, before any funding is created, whoever holds the key
  (`operation: 'fund_card'`, with the amount; under a `WINDOW` policy it counts
  as its amount in dollars). A no answers `{ status: 'cancelled' }` with no
  `funding`, since none exists; with nothing to show the prompt it throws
  `SDK_CONFIRMATION_UNAVAILABLE`. An external Stellar wallet is asked once, not
  again when it signs. The card modals show the confirmation in place.
- **A confirmation shows the transaction it signs.** `signTx` and
  `signAndSubmitTx` drew the build left on the transaction state, whatever
  transaction they were handed: after a send reviewed and closed, the next
  signature (a ramp step, a card funding) could be approved under that send's
  summary. The build is shown only when it is that transaction's own.
- **A comma in the card amount is a decimal.** "10,50", as a Spanish or
  Portuguese keypad types it, was sent as 1050. Web and React Native.
- **A ramp step's last operation is checked too.** `assertRampStellarSigner`
  never read the type of the last operation, so an account merge or a new
  signer in last place, or alone, passed as a ramp step. Only the operations a
  ramp sends pass, and a contract call only alone in its transaction.
- **A swap and an Earn deposit wait for their trustline.** With the trustline
  left for the user to approve (`cosignManual`), `swap()` and the Earn modal
  went on and sent a transaction that failed on the network. `swap()` answers
  `cosign_pending` with the trustline's request, and the Earn modal asks to
  approve it first. A failed trustline keeps its `code`.
- **A rate limit on a co-signed vote no longer ends the request.** A vote the
  wallet provider or the API refused with a 429 rejected the request for good:
  a send, a ramp step or a card funding failed on a limit that clears in
  seconds. The request stays open and the call answers `cosign_pending`.
- **`client.stellar.authEntrySigner()` works with a wallet that signs by
  itself.** A browser-extension wallet (or one from the Stellar Wallets Kit) was
  handed the rebuilt entry where SEP-43 gives it the preimage, and the signer
  threw on its answer. The wallet now gets the preimage and its signature is
  returned as is; the confirmation still reads the entry the preimage binds.
  `createAuthEntrySigner` takes it as the optional `signPreimage`, and
  `AuthEntrySignerDeps` is exported.
- **A returned KYC form keeps its corrections until the answer changes.**
  Leaving a field the provider sent back, or a submit stopped by another field,
  cleared the corrections and the same answers went out again. On the web each
  error is tied to its input (`aria-invalid`, `aria-describedby`); on React
  Native the input reads its label and its error.
- **A swap never shows base units as an amount.** A side whose token has no
  decimals known to the client (one the user does not hold yet) shows the token
  without an amount, where it showed a figure off by its decimals.
- **`RampWidgetTemplate` without `onContinue` can continue.** A template mounted
  the 0.12.0 way, quoting on Continue, kept the button off for want of a quote.
- **Smaller fixes.** The card modal clears the last funding's outcome when
  another starts. A finished cross-chain swap stops its spinner
  (`outcomeNote.busy` in `TxStatusView`). The network pill of
  `SendModalTemplate` is fixed without `onSelectChain`. The recovery prompt at
  sign-in follows the session, so a sign-in from another tab is prompted too,
  and a passkey the app named shows that name beside its provider.
  `rampNoRouteText` keeps the trustline guidance when every route misses one,
  and the ramp texts ignore a code named like an `Object` member.
  `@pollar/react` exports `AssetOutcome`.
- **A transaction is only called "not confirmed" by a read that says so.** Past
  its ten minutes, a transaction ended as `TX_NOT_CONFIRMED` ("nothing moved,
  try again") on the clock alone: a device asleep through the window, or reads
  that kept failing, said so of a transfer that may have landed. The
  transaction is now read first. Still pending past the window, it ends as
  `TX_NOT_CONFIRMED`; when that read fails it ends as `TX_SUBMIT_UNCONFIRMED`
  ("sent but not confirmed yet, check its status before sending again").
- **A sponsored transaction stays sponsored while it is slow.** The state lost
  `sponsored` on its way to `slow: true`, and the review showed a fee the user
  did not pay.
- **Stopping `pollRampOrder` stops it.** A signal aborted while a read was out
  still delivered that read to `onUpdate` and held the promise for the whole
  wait before the next one, up to a minute. It now rejects at once and
  delivers nothing. In the widgets, an order the user had left could come back
  over the one on screen, and `onSuccess` could run twice for one order.
- **The ramp widget quotes the country on screen.** Two countries that share a
  currency, a rail and an asset kept the quote of the one picked first, and
  Continue started the order from it.
- **The ramp widget offers the other direction when this one has no routes.**
  An app with routes only for selling, opened without `direction`, stopped at
  "no routes" with no way to Sell. Web and React Native.
- **A check answered late no longer replaces the order on screen** in the ramp
  widget, and a check that succeeds clears the "trouble reaching the server"
  note. A verification opened from a failed order still starts again from the
  amount when its registry check sends the user to another verification.
- **React Native: Send and Receive open on the chain the user has.** With a
  wallet on a single chain other than Stellar they opened on Stellar, with no
  address, no assets and no picker to change it.
- **The co-sign prompt keeps following the request it shows.** A late read of
  a request confirmed earlier took the place of the one approved since, and
  the prompt closed on the wrong one.
- **Hedera as a wallet chain (testnet).** `WalletChain` gains `HEDERA`: a
  testnet app that turns Hedera on gets the user a Hedera wallet, listed by
  `getWallets()` like the others. `sendPayment({ chain: 'HEDERA', destination,
amount, mint? })` sends HBAR, or an HTS token when `mint` is its token id
  (`0.0.N`), in integer base units (tinybars for HBAR), and passes the
  signature confirmation like the other chains. `@pollar/core` exports
  `hederaEvmAddress(accountId)`, the EVM address an EVM wallet pays a Hedera
  account through; Receive shows it, and transaction links open on HashScan.
- **Arbitrum, Base and Arc as wallet chains.** `WalletChain` gains `ARBITRUM`,
  `BASE` and `ARC`, on mainnet and testnet. `sendPayment({ chain, destination,
amount, mint? })` sends the chain's native token (ETH, or USDC on Arc) or an
  ERC-20, in integer base units: 18 decimals for the native token of all of
  them, Arc's USDC included. A co-signed wallet has the same `0x` address on
  every EVM chain, so read a wallet by its `chain`, never by its address alone;
  the device checks the chain id and a fee ceiling of its own for each. On Arc
  the balance lists USDC once, as the native asset. `@pollar/core` exports
  `EVM_CHAINS`, `EVM_CHAIN_INFO` and `isEvmChain(chain)`. An app must run this
  version before it turns one of these chains on.
- **HEDERA is a ramp chain.** `RampChain` and the adapter contract's
  `RampAdapterChain` gain `HEDERA`. An exhaustive `switch` or a `Record` over
  `WalletChain`, `RampChain` or `RampAdapterChain` needs the new case.
- **Solana program calls.** `client.solana.callProgram({ instructions },
{ idempotencyKey? })` calls the programs the app allowed in the dashboard
  from the user's Solana wallet, with the same call and the same outcome
  whoever holds its key: Pollar signs and sends it for a custodial wallet, the
  user approves it on the device for a co-signed or self-custody one, and an
  external wallet signs it in the connected wallet. It takes the instructions
  as Anchor builds them or as plain objects, and drives the same transaction
  state as `sendPayment`. `client.solana.simulateProgramCall(params)` answers
  what the call would do without signing it: the fee, who pays it, and what
  the wallet gives and gets per mint. `SOLANA_FEE_PAYER` is the address to
  name where a program takes the payer of the accounts it opens. Under a
  confirmation window, a call whose simulation takes nothing from the wallet
  counts as $0.
- **A co-signed wallet signs SEP-10 and SEP-53 proofs on the device.**
  `client.stellar.sep53.signMessage` and `client.stellar.sep10.sign` vote the
  request on this device and return the signature or the signed challenge.
  Before voting a SEP-53 request the device recomputes the digest of the
  message, so the request can never get it to sign a transaction hash.
  `StellarMessageProof` and `Sep10Proof` gain
  `{ status: 'cosign_pending', request }` (under `cosignManual`, as for auth
  entries): code that switches on `status` needs the new case.
- **Recovery opens itself at sign-in.** A co-signed wallet with no recovery
  method opens the recovery modal once per session, right after sign-in, in
  the React and React Native providers, before the wallet is asked to hold
  funds. The modal names each passkey's provider, marks one that lives on a
  single device, and when that is the only method says so and recommends
  adding an email or a passkey that syncs. In English, Spanish and Portuguese.
- **A rate limit or a lost answer no longer logs the user out.**
  `/auth/refresh` answering 429, 5xx or nothing keeps the session and tries
  again after `Retry-After`. `RATE_LIMITED` joins the auth and transaction
  error catalogs in English, Spanish and Portuguese; a rate-limited email
  send goes again on the same login, and a failed code verification keeps the
  code input so the same code goes again. The recovery and custody-migration
  states keep their last value on a transient error and are read again
  shortly. `@pollar/core` exports `startBackoffPoll` (a poll that never
  overlaps, with jitter, backoff on errors and a pause in a hidden tab),
  `isTransientApiError` and `isTransientFailure`.
- **The ramp widget checks the payment when the user comes back.** While an
  order waits for its fiat payment, returning to the page (focus, visibility)
  or to the app (AppState active) asks the provider once, at most every 10
  seconds: a user back from the provider's page has most likely paid, and the
  polling may be asleep for a while yet. Web and React Native.
- **A route dropped while quoting says it is unavailable.** A quote has no
  order behind it, so nothing retries; the route list said "Retrying on its
  own". `rampRouteRejectionText` says the route is not available right now,
  and `rampNoRouteText` says payments with the method are unavailable when
  every route is down, blaming the amount only when a refusal is about the
  amount. Orders keep the retry text.
- **A verification step says why beside its link.** `describeRampAction`
  returns the provider's instruction as `note` when the step has a link too,
  and the widgets show it above the button. A payout account the provider is
  verifying says so, and an order processing with nothing asked of the user
  says the transfer is in progress and can take minutes. The error step has
  one Close, the header's.
- **The payment deadline counts down to the second.** The fiat payment note
  showed only the hour of `expiresAt`, so a window of two days read as a
  deadline already past. It now counts down until the window closes;
  `rampPaymentTimeLeft` and `rampCountdown` come from `@pollar/core`.
- **A running ramp order shows one screen per step, and can be cancelled.**
  Each thing the user does (the payment, each signature) is a screen of its
  own, a done step shows what it did, and a completed order ends on what
  arrived. Its co-sign approvals show on the step's screen instead of a modal
  over it (`registerCosignHost` in the React provider). Closing a running
  order asks: stay, leave (the order keeps going), start another, or cancel
  the order while nothing has moved; `client.cancelRampOrder(id)` is that
  cancel. A payment code has Save QR: the share sheet on a phone, a download
  on a desktop.
- **The registry check says why it does not apply.** When the user's verified
  document is not one the registry checks, the modal names the case and,
  when the route offers it, a button to verify again with the right document,
  which opens that verification in the ramp widget or the card modal and
  comes back to the step.
- **Recovery email codes are spaced.** A new code to the same address waits 60
  seconds (`client.cosign.recovery.codeAvailableAt(email)`); the modals count
  it down and offer "send a new code" at the code step. The cap on codes
  reads as `SDK_COSIGN_OTP_RATE_LIMITED` and a wrong code as
  `SDK_COSIGN_OTP_INVALID`, each with its text, instead of the raw refusal.
- **A failed co-sign submit, sign or build carries the backend code.** The
  outcome and the transaction state keep the `code` (`TX_FEE_LIMIT_EXCEEDED`,
  `SDK_CREDITS_INSUFFICIENT`...) instead of only the details, for auth
  entries, SEP-53, SEP-10, account creation and build too.
- **`signSolanaTransaction` takes hex or base64 and answers in kind.** Ramp
  and bridge payloads carry the transaction in hex and it decoded every input
  as base64, so a leg signed with the user's own Solana wallet never went
  through.
- **A login answer with a wallet on an unknown chain no longer fails the
  login.** A `wallets[]` entry on a chain this build does not model is left
  out, as the read from storage already did, so the next chain the API adds
  leaves older builds signed in with the wallets they can use.
- **A sign-in with the user's own wallet reads the co-sign requests of the
  wallets Pollar created beside it**, so their approvals show after the login.
- **The device approves a ramp provider's Solana sale as the provider builds
  it.** A plain token transfer counts only from the signer's own account for
  the mint, and a provider's tracking program is allowed only when the
  platform marks the request as built by the provider.
- **An approve that never reached Pollar says so and can be approved again.**
  A request with no answer (offline, a deploy in progress) showed the
  browser's "Failed to fetch" and, on web, disabled Approve for good. The
  co-sign prompt also notices this device being linked while it is open.
- **The ramp goes on into its only route after a trustline or a wallet step**,
  instead of stopping on a list of one.
- **The swap modal stays on its chain and pair when the tab comes back.**
- **A ramp observation can carry what an indicative order settled for.**
  `RampAdapterObservation.settled` (version 2, optional): the crypto an
  on-ramp delivered or the fiat an off-ramp paid out, once the provider fixes
  it.

- **New: `config.fetch`.** The `fetch` every request of the client goes out
  through: the Pollar API, the login status polling and the co-signing
  recovery. It defaults to the global `fetch`. Expo SDK 58 replaces the global
  `fetch` with `expo/fetch`, whose responses are not the global `Response`, and
  the SDK's HTTP layer refused every answer with "onResponse: must return new
  Response()"; pass React Native's own `whatwg-fetch` there. A value that is not
  a function is refused when the client is built.
- **The React Native adapters import their peers statically.**
  `@pollar/core/adapters/expo`, `adapters/react-native-keychain` and
  `adapters/react-native-appstate` loaded `expo-secure-store`,
  `react-native-keychain` and `react-native` with `import()`. Metro bundled
  that apart with a second copy of React Native, and the app crashed with "new
  NativeEventEmitter() requires a non-null argument". The factories stay async
  and behave the same; a missing peer now fails when the bundler resolves the
  adapter instead of when the factory runs.
- **A card provider registration waits up to 60s.** It runs the provider's
  sign-up and KYC in one call, and 30s cut registrations the server went on to
  finish. Sending it again after a cut is safe: it answers `registered`.
- **The KYC modal says why a verification could not start.** sdk-api answers a
  refused `POST /kyc/start` with a `reason` (`country_required`,
  `country_not_supported`, `level_not_supported`) and the field in `details`;
  the web and React Native modals show a text for each, in English, Spanish and
  Portuguese, in place of the generic one.
- **`getWallets()` always lists the wallet the user signed in with, and the
  rail wallets.** On an app with no chains on, an external-wallet login left
  `getWallets()` empty while `getWallet()` returned that wallet. With sdk-api's
  v3 answer the login wallet is always listed, and a wallet Pollar created for a
  ramp route through a chain the app does not show (a Polygon wallet for a BOB
  route) is listed with `rail: true`. `hasWallet()` and the React and React
  Native `wallets` (the network pickers) leave rail wallets out.
- **x402 and sponsored-fee flows sign with the Pollar wallet.**
  `client.stellar.authEntrySigner()` is a SEP-43 signer over the user's wallet,
  the one stellar-sdk's contract client and x402's `ExactStellarScheme` take
  (`new ExactStellarScheme(client.stellar.authEntrySigner(), { url })`). It
  rebuilds the entry from the preimage stellar-sdk hands it, signs it through
  `signAuthEntry` (the app's allowlist, the validity window, a co-signed
  wallet's vote) and returns the raw signature; a preimage for another network
  or an entry signed to another expiration is refused. `createAuthEntrySigner`
  is exported for a client built elsewhere.
- A wallet adapter can answer `{ unsignedAuthEntry, validUntilLedger, complete }`
  instead of `{ unsignedTransaction }`: the React and React Native adapter hooks
  sign the entry without submitting anything and pass it to `complete`, whose
  result is the call's outcome (`isAuthEntryAdapterStep`,
  `completeAuthEntryStep`).
- **A co-signed wallet signs Soroban auth entries.** `signAuthEntry` on a
  Turnkey wallet follows sdk-api's 202: the device recomputes the entry's hash
  (the Soroban authorization preimage, read field by field), refuses an entry
  for another account, one already signed or one without address credentials,
  votes on the `AUTH_ENTRY` request, and returns the signed entry
  (`cosign_pending` under `cosignManual`).
- **CAP-71 address-bound credentials.** An entry with
  `SOROBAN_CREDENTIALS_ADDRESS_V2`, the credential stellar-sdk 17 simulates by
  default, signs like one with `SOROBAN_CREDENTIALS_ADDRESS`:
  `signAuthEntry`, the x402 signer (which takes the
  `ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS` preimage stellar-sdk hands
  it and refuses one that binds another address), the co-signed device's hash
  and the signature confirmation's transfer reader. Needs the sdk-api that signs
  V2 entries; an older one answers `SOROBAN_AUTH_ENTRY_INVALID`.
  `SOROBAN_CREDENTIALS_ADDRESS_WITH_DELEGATES` is still refused.
- The x402 signer refuses a wallet whose signing key is not its address (a
  wallet moved to Turnkey keeps its address and signs with its Turnkey key),
  and says why, instead of the network failing later with "signature doesn't
  match payload".
- **`signAuthEntry` passes the signature confirmation**, like every other
  signature, so an x402 payment no longer signs without asking on an app that
  says to ask. A token `transfer` whose contract is the Stellar asset contract
  of a priced asset shows its destination, amount and asset in
  `<ConfirmModal>` (`kind: 'sign_auth_entry'`, `operation: 'transfer'`) and
  counts its USD value against a window; any other entry asks. An agent that
  pays unattended sets the app to `AUTO`, or `WINDOW` with a USD cap; a headless
  client under `'prompt'` gets `SDK_CONFIRMATION_UNAVAILABLE`.
- **Hash memos.** A Stellar send takes `memo: { type: 'hash', value }`, 32 bytes
  as 64 hex characters, so an app can anchor a digest (a SHA-256 receipt).
  `<SendModal>` offers Hash next to Text and ID.
- **Swaps on Solana.** `getSolanaSwapConfig()` lists the app's Solana venues
  (Jupiter and Titan, mainnet only);
  `getSolanaSwapQuote({ inputMint, outputMint, amount, provider?, slippageBps? })`
  quotes from the user's Solana wallet, amounts in base units of each mint,
  best output first; and
  `swapSolana(quote)` asks for the signature confirmation like `sendPayment`,
  then has the backend build the quoted route for the user's wallet, refusing
  one whose simulation pays less than its minimum. A co-signed wallet approves
  it on the device, an external wallet signs it in the connected wallet;
  custodial wallets cannot swap on Solana. `getSwapQuote` and `swap` stay
  Stellar and unchanged; the Solana types are `SolanaSwapQuote`,
  `SolanaSwapQuoteParams` and the rest. The React and React Native contexts
  expose the three methods.
- `<SwapModal>` swaps on Solana too. With venues on both chains a Network
  selector picks between them; on Solana it sells what the Solana wallet holds,
  buys SOL or a token the app enabled, shows the route's output and minimum,
  and links the swap to Solscan.
- A co-signed device recognizes a Solana swap before it votes: the swap must
  call a known router (Jupiter v6, Titan), be paid and signed by the user
  alone and stay under the fee cap, and beside the router it may only create,
  wrap into, sync or close the user's own token accounts.
- A transaction-state listener that throws no longer fails the transaction:
  each `onTransactionStateChange` listener is isolated and its error logged, and
  a throw on the subscribe replay keeps the unsubscribe handle.
- `@pollar/core` learns the DPoP clock offset only from answers that cannot come
  from the browser cache: a non-GET/HEAD request, or a 401 (the `iat-skew`
  rejection of a GET, whose retry still uses it). A cached GET carries the
  `Date` of the moment it was stored; learning from it pinned every proof's
  `iat` to that moment, and each later request failed with
  `SDK_AUTH_DPOP_INVALID` until the page was reloaded.
- **A route refused for its amount says the minimum or maximum it takes.** A
  `LIMIT_BELOW_MINIMUM` or `LIMIT_ABOVE_MAXIMUM` rejection carries
  `failure.limit` (`RampQuoteLimit`: `min`, `max`, `side`, `currency`) and
  `rampResolutionText` words it ("This route takes at least 1,450 ARS. Try a
  larger amount."). `rampNoRouteText` says there is no route for the currency
  and asset when nothing was rejected, instead of asking for another amount.
  The React and React Native ramp widgets label the dead-end button "Change
  amount" when a route asks for another amount.
- **A route that needs a wallet the user cannot have names its network.** A
  `WALLET_MISSING` rejection (`link_wallet`) carries the chain in
  `failure.detail`, and `rampResolutionText` says "This route needs a Stellar
  wallet, which this account does not have. Choose another network." Without a
  known chain it keeps the generic text. sdk-api also stops listing, in
  `GET /v3/ramps/routes`, assets on chains where the user has no wallet and
  cannot get one.
- **A failed order whose price changed offers a new quote.** When an order
  fails with `accept_new_quote` (the provider's price moved before anything was
  sent), the React and React Native ramp widgets show "Get a new quote" on that
  failed order. It quotes what the order ramped (its direction, pair and amount,
  `rampRequoteRequest(order)`), whatever the form holds, and shows the routes;
  the order stays on screen until the quote answers, so a quote that fails
  leaves its reason there instead of an empty widget. An order held with funds
  already on the way never offers it (`rampCanRequote(order)`): a second order
  would spend the balance twice, so it reads as one support follows up.
- **`openRampModal` takes where the widget opens.** In `@pollar/react`,
  `openRampModal({ direction, country, fiat, asset, amount })` opens the ramp
  widget on that direction and country, the way `openKycModal` takes `country`
  (`openRampModal({ country: 'BR', direction: 'sell' })`). The options are a
  starting point the user can change. A country that does not route in that
  direction, or that the app does not offer, opens on the default country,
  without throwing; options given while the routes load apply once they arrive;
  each call drops the options of the one before, and `openRampModal()` opens as
  it always did. `RampModalOptions` is exported, and `<RampWidget>` takes the
  same options as `initial`.
- **The other modals take where they open, and report back.** In
  `@pollar/react`, `openSendModal`, `openSwapModal`, `openEarnModal`,
  `openReceiveModal`, `openTxHistoryModal` and `openCardModal` take options,
  with the same contract as `openRampModal`: a starting point the user can
  change, an option the app or wallet cannot use left out, data that loads
  late picked up when it arrives, and each call dropping the options of the
  one before. Send takes `chain`, `asset`, `destination`, `amount`, `memo`
  and `memoType`; swap `chain`, `sell`, `buy` and `amount`; earn `provider`,
  `opportunityId`, `tab` and `amount`; receive and history `chain`; the card
  modal `panel: 'fund'`, `amount` and `chain`. Send, swap and earn call
  `onSuccess({ hash })` once the transaction lands, and the card modal
  `onFunded(funding)` for each funding sent. `@pollar/react-native` takes
  the same options, and its panels gain what that needs: a memo with its
  type on a Stellar send, Solana swaps with a network picker, deposit and
  withdraw tabs in Earn, and a network picker in the history, whose rows
  open each chain's explorer. The React Native swap also sells what the
  wallet holds with **Max**, quotes with the best price or one venue, and on
  Stellar buys the app's enabled assets, the catalog and a token the user
  adds, saying when the swap creates a trustline. The option types are
  exported from both packages.
- The email code boxes are named in the modal's language ("Dígito 2 de 6")
  for screen readers, instead of always in English.
- **The modals follow a language that changes at runtime.**
  `<PollarProvider language={tag}>` (a BCP 47 tag) is read on every render,
  unlike `client`, so open and later modals switch with the app's language
  without remounting the provider. `client.setLocale(tag)` does the same from
  outside React (`onLocaleChange(cb)` reports it), and `config.locale` stays
  the starting value. The order is unchanged around it: the dashboard's pin,
  then a modal's own `language`, then the provider's, then the client's
  `locale`, then the browser; a tag the modals lack is skipped. React Native's
  `<PollarProvider language>` does the same without replacing the client,
  which a changed `config.locale` does.
- The React and React Native ramp widgets name each country in the modal's
  language ("Bolivia", "Bolívia"), sorted by name, instead of its ISO code.
  `countryName(code, language)` in `@pollar/core` names it with the engine's
  `Intl.DisplayNames`, and on Hermes, which lacks it, with a table of every
  region in English, Spanish and Portuguese (`scripts/generate-country-names.cjs`
  writes it from Node's Intl).
- A route dropped for a missing trustline names the asset it delivers ("Your
  Stellar wallet must trust ARS to receive it."), instead of always saying
  USDC.
- `RampAdapterQuoteRequest` carries `payee`: the quote taken right before an
  order has the payee the user gave.
- Base64 padding is stripped by index in the auth-entry and Stellar hash
  decoders, which read input from outside: the regular expression it replaces
  took half a second on a long run of `=` (CodeQL `js/polynomial-redos`).
- **Every modal in English, Spanish and Portuguese.** The language is, in
  order: the one the app pins in the dashboard (Branding > Language, returned
  as `styles.language` by `/applications/config`), the `language` prop of
  `<RampWidget>`, `<KycModal>`, `<RequirementFormModal>`, `<RegistryCheckModal>`
  and `<ProviderRegistrationModal>` (every exported template takes one too), the
  client's `locale` (`new PollarClient({ apiKey, locale: 'pt-BR' })`,
  any BCP 47 tag), then the browser or device language; English when none is
  one the modals have. The provider resolves it once and every modal, shared
  block (footer, copy button, amount field, pickers) and exported template
  under it follows it; a template rendered outside a provider uses the device
  language. React Native's `FeaturePanel` is translated too.
- `@pollar/core` exports `resolveLanguage`, `languageFromTag`, `localizedText`
  and the `PollarLanguage` type, and `client.getLocale()`. The functions that
  write user-facing text take a trailing optional language (`'en'` by default,
  so their output is unchanged without it): `transactionErrorMessage`,
  `cosignRefusalMessage`, `appUnavailableMessage`, every
  ramp text (`rampLegTitle`, `rampStepTitle`, `rampStepStatusText`,
  `rampNextApproval`, `rampFieldError`, `rampResolutionText`,
  `rampOrderResolutionText`, `rampRequirementCopy`, `rampTrustlineErrorText`,
  `rampNoRouteText`, `describeRampAction`, `rampWalletStep`, `rampLegNote`), and
  `rampRailLabel` takes `pt`. `authErrorMessage(code, language)` gives the text
  of a backend auth error code.
- **KYC forms in Portuguese, with conditional fields.** A form field's label,
  help and option labels may carry `pt`; without it the form shows the Spanish
  one, then the English one. A field with `showIf: { key, in }` is asked only
  while the earlier select, multiselect or checkbox it names answers one of those
  values (`'true'` or `'false'` for a checkbox): `<RequirementFormModal>` shows
  and hides it as the user answers, and neither checks nor sends it while
  hidden.
- **A form sent back to correct says why, in the user's language.** When a
  provider refuses an answer, or Pollar asks the user to correct one,
  `getRequirementForm` carries `corrections: { keys, codes, note }`: a code per
  field (`invalid_cpf`, `invalid_postal_code`, `invalid_state`,
  `invalid_country`, `refused`, `review`) and, when Pollar wrote one, a note.
  `<RequirementFormModal>` (web and React Native) opens with a notice and the
  note above the fields, and shows each field's code as a translated message
  until the user changes it.
- **The card modal copies the card details.** Next to the card number and the
  CVC while the details are shown, and next to the expiry date always; the
  number is copied without spaces and the expiry as `MM/YY`.
- **Fund the card from Solana.** `fundCard({ amount, chain: 'SOLANA' })` sends
  the USDC from the user's Solana wallet straight to the provider's Solana
  address, with no bridge; without `chain` it stays Stellar. A custodial wallet
  pays on the server; an external one (Phantom, Solflare) signs the transfer
  the backend built and `fundCard` submits it (`cancelled` when the wallet
  declines). A Solana funding
  goes `CREATED`, `SENT`, `CREDITED` (`CardFunding.chain`, `sourceTxHash`, new
  status `SENT`). `<CardModal>` offers a network picker when the user holds a
  wallet on both chains, reads the balance on the one picked, and shows each
  funding's own steps.
- **A co-signed wallet funds the card.** `fundCard` on a Turnkey wallet, on
  either chain, follows sdk-api's 202: the device votes on the payment and the
  call returns the funding as the server reads it after the send
  (`cosign_pending` under `cosignManual`, `cancelled` when the user rejects it).
  Requires sdk-api with the v3 funding routes.
- **A funding is not paid twice.** `fundCard` takes an `idempotencyKey`, one
  per funding the user means to make: a retry with the same key (a double
  click, a response that never arrived) returns the funding the key already
  started, as it stands, instead of paying again; a new funding needs a new
  key, and a funding that failed stays failed under its key. `<CardModal>`, web
  and React Native, keeps one key per attempt and drops it once the server
  answers. Requires an sdk-api that accepts `idempotencyKey` on
  `POST /v3/cards/funding`.
- **Pollar finds the funding route.** `getCardFundingRoutes()` lists the chains
  the user can fund the card from and how each reaches the provider: `DIRECT` on
  a chain it credits, `CCTP` across to one, without a wallet of the user's on
  that chain. `fundCard({ amount, chain })` takes any of them, Polygon included,
  and signs every step of the burn the way the wallet signs: a co-signed wallet
  votes here, an external one signs through `signBridgeStep` (by default the
  handlers of `registerRampSigningHandler`). `<CardModal>` offers only those
  chains and tells when the funding crosses. The app pays the network fees of
  every route. `CardFunding` carries `depositChain`, `route` and
  `bridgeTransferId`. Requires an sdk-api with `/v3/cards/funding/routes`.
- `<CardModal>` opens from the stored card during a provider outage, says when
  it cannot reach the service instead of showing a raw timeout, and offers
  **Try again**. A funding's review names the card as the destination, not the
  user's wallet, and a rejected funding reads as not sent.
- `<CardModal>`, web and React Native, says why a funding failed in the
  user's language (no SOL for the network fee, not enough USDC, the payment
  not sent) instead of showing the wallet service's sentence, and a funding
  the card provider has not credited after two hours reads "Taking longer than
  usual" instead of crediting forever.
- **Users on IPv6 accept the card provider's terms.** A provider that takes the
  terms acceptance only from an IPv4 answers a request over IPv6 with
  `SDK_CARDS_IP_NOT_SUPPORTED` and `ipv4BaseUrl`. `submitCardKyc` and the
  registration step (`submitCardProviderRegistration`) then call
  `GET /client-ip/attest` on that IPv4-only host, which signs the user's IPv4,
  and send the acceptance once more with it in `x-pollar-ip-attestation`.
  Nothing changes for the app. The error reaches it only when that host cannot
  be reached, and the modals then say the connection could not be verified,
  in place of the old advice to switch networks. Requires an sdk-api with
  `/v3/client-ip/attest`.
- **Move USDC between the user's own wallets on Stellar, Solana and Polygon.**
  `client.bridge({ fromChain, toChain, amount, idempotencyKey })` moves it by
  Circle CCTP in any direction between the three, on mainnet, about five
  minutes end to end; `getBridgeConfig()` lists the directions the user holds
  wallets for, `quoteBridge()` shows what arrives, Pollar's fee to the app and
  how the wallet signs, and `pollBridgeTransfer()` follows it. A custodial
  wallet burns at once; a co-signed one approves the request on its device; an
  external Stellar wallet signs each step through `signBridgeStep(id, actionId)`,
  which uses the ramp signing handlers (`registerRampSigningHandler`); an
  external Solana wallet signs the burn the server built
  (`SOLANA`/`solana-cctp-json`, base64; `signSolanaTransaction` takes hex or base64),
  and Pollar adds the fee payer's signature. `openBridgeModal()` /
  `<BridgeModal>`, web and React Native, run the whole flow;
  `openBridgeModal({ fromChain, toChain, amount, onSuccess })` opens it on a
  direction and amount the user can still change, and `onSuccess` hears the
  completed transfer once (`BridgeModalOptions`). The device's
  check of a Solana burn now accepts `deposit_for_burn_with_hook` when the
  request states the same hook data, which names the Stellar account Circle's
  forwarder pays. Requires sdk-api with `/v3/bridge`.
- **Approvals and transaction screens show what moves.** `<ConfirmModal>`,
  `<CosignModal>` and every transaction status view (send, swap, earn, the
  transaction modal), web and React Native, share one review: the asset and
  chain logos, an arrow, and the user's wallet or the recipient; a fee badge
  when who pays the fee is known; and "Show details", which unfolds the
  addresses, network, fee, raw transaction and hash. Ramp steps draw the
  `details.flow` sdk-api sends with the co-sign request. Chain logos load from
  `pollar.xyz/chains` and asset logos from `pollar.xyz/tokens`; any other
  asset shows its initial.
- `TransactionState` carries `sponsored` on `signed`, `submitting`,
  `submitted` and `success` once the sign or submit answer reports it (a
  co-sign request's submit too), and keeps it for the later steps of the same
  transaction; absent when the platform does not say. The review shows the fee
  badge from it after the signature, and a co-sign outcome shows who paid.
- `CosignRequest.appPaysFee` (a required boolean) is `true` when the fee payer
  of the payload is not the user (the Stellar source or fee-bump source, the
  first Solana key). `<CosignModal>` then shows "The app pays the network fee" before
  the vote; any other request shows the badge only after the signature.
- `@pollar/react`'s email code input takes a one-time code the browser or keyboard
  autofills, and spreads it across the six boxes; a paste, or a code typed next
  to a digit already there, fills them the same way
  ([#89](https://github.com/pollar-xyz/pollar/pull/89)).
- **A ramp step on Polygon waits for its network fee instead of failing.** A
  co-signed Polygon wallet pays its own gas with POL the app sends it, and a
  ramp step is signed only once the wallet holds that transaction's fee.
  sdk-api waits a few seconds for it on the refresh before the vote and answers
  `SDK_COSIGN_GAS_PENDING` when it is still on its way; `approve()` asks the
  refresh again, up to six times, and the refresh gets a 20s budget instead of
  the 10s default. `<CosignModal>` keeps Approve enabled for that code, and
  `transactionErrorMessage` has its text in English, Spanish and Portuguese.
- **The modals work on top of the app's own modal.** Every `@pollar/react`
  modal renders into `document.body` through a portal, marked
  `data-react-aria-top-layer`, instead of inline inside the app's tree. A React
  Aria or HeroUI modal makes everything outside itself `inert`, so a
  `<ConfirmModal>` opened by a signature started from that modal showed on top
  and took no clicks, and under `confirmation: 'prompt'` the signature waited
  forever. React Aria now leaves the Pollar modal reachable and does not close
  its own modal on a press inside it. The overlay also sets
  `pointer-events: auto`, which a Radix modal turns off on body. A font or a
  `--pollar-font-family` set on an element of the app around
  `<PollarProvider>` no longer reaches the modals; set it on `:root` or
  `.pollar-modal-card`. Notes for Radix and Headless UI modals are in the
  `@pollar/react` reference.
- **Earn on Solana.** `getSolanaEarnProviders()`,
  `getSolanaEarnOpportunities()` and `getSolanaEarnPosition(opportunity)` read
  the app's Solana opportunities and the user's position from their own Solana
  wallet: `apy` is already the expected APY after fees, `profit` the gain after
  fees, and `actions` what an opportunity takes right now.
  `earnSolanaDeposit({ opportunity, amount })` and `earnSolanaWithdraw` ask for
  the signature confirmation, then have the backend build the transaction: an
  external wallet signs it and it is submitted under the same `idempotencyKey`,
  a co-signed wallet approves it on the device. The wallet pays its own network
  fee. Custodial and contract wallets are refused with
  `SDK_EARN_WALLET_UNSUPPORTED`, an operation the opportunity does not take
  with `SDK_EARN_ACTION_UNAVAILABLE` and an amount it does not take with
  `SDK_EARN_AMOUNT_INVALID`, each worded in the three languages; a provider
  that answers 503 is asked again a couple of times. The Stellar Earn calls are
  unchanged; the Solana types are `SolanaEarnOpportunity`,
  `SolanaEarnPosition`, `SolanaEarnTxParams` and the rest.
- `<EarnModal>` earns on Solana too. With Earn on both chains a Network
  selector picks between them (`openEarnModal({ chain: 'SOLANA' })` opens on
  it); on Solana it shows the APY after fees, the position and what it earned,
  and says when an opportunity does not take deposits or withdrawals right now.
  The React Native Earn panel gains the same network picker.
- **Earn approvals and results say what moves.** A co-sign request or a
  signature confirmation for `earn_deposit` or `earn_withdraw`, web and React
  Native, reads "Deposit into USDC vault" or "Withdraw from USDC vault" (the
  opportunity's name, in English, Spanish and Portuguese) instead of the raw
  operation, and draws the asset with its logo moving between the wallet and
  the opportunity on its chain, with the amount and asset, the network, and the
  opportunity's APY after fees in the details. The name and APY come from the
  last opportunities list the app read (`getSolanaEarnOpportunities`,
  `getEarnOpportunities`); a request for one it has not read reads "Withdraw
  0.2 USDC". The fee line follows the request's `details.sponsored` (or its fee
  payer): "The app pays the network fee" or "You pay the network fee", and
  nothing before the build has said. The protocol behind an opportunity is
  never shown. Every fee badge now reads "The app pays the network fee" next to
  "You pay the network fee".
- `<EarnModal>` picks the network with the chains' logos, shows the asset's
  logo next to the opportunity and the amount, and its position card gives the
  opportunity's name, what was deposited, what it earned after fees, the
  position and the APY after fees. Its result says what happened ("Deposited
  1 USDC into the USDC vault on Solana", "Deposit complete" as the title),
  draws the deposit as the approval does, shows the position read again after
  it landed, who paid the network fee, and the explorer link with the chain's
  logo. `TxStatusView` takes a `review`, a `successMessage` and a
  `successExtra` for that. The React Native Earn panel shows the same: the
  chains' logos, the opportunity with its asset's logo, the position in words
  instead of raw JSON, and the result with its review and explorer link.
- **Solana swaps that deliver to Polygon.** `getSolanaSwapOptions()` returns the
  Solana venues and `destinationChains`, the chains a swap can deliver to
  besides Solana. `getSolanaSwapQuote({ ..., destinationChain: 'POLYGON' })`
  quotes a route that pays the user's own Polygon wallet, with the ERC-20
  address as `outputMint`. A quote may carry `feeBreakdown` (each charge by
  kind) and `expiresAt`; `swapSolana` refuses a quote past it with
  `SDK_SWAP_QUOTE_EXPIRED` before anything is built, and takes an
  `idempotencyKey`. `getSwapStatus(idempotencyKey)` follows a cross-chain swap:
  `status` stays `BUILT` after the Solana transaction lands and turns
  `CONFIRMED` once the destination is paid; a settlement `HELD` is being
  checked by support. A route the wallet cannot sign answers
  `SDK_SWAP_SIGNER_UNSUPPORTED` (400) and one the platform refuses to sign
  answers `SDK_SWAP_ROUTE_REFUSED` (422), each worded in the three languages.
- `<SwapModal>` on Solana shows a Receive on selector when the app offers
  another destination (`openSwapModal({ destinationChain: 'POLYGON' })`), lists
  the app's tokens on that chain, shows each fee by kind with its label in the
  modal's language, asks for a new price when the old one lapses, and after the
  swap follows the delivery until the destination wallet is paid. USDC to USDC
  across chains points to a transfer instead. The React Native swap panel
  gains the destination picker and a Check delivery button.
- **A co-signed device reads Earn, cross-chain swaps and EVM batches before it
  votes.** An Earn transaction and a swap on the cross-chain venue are a third
  party's: the device checks they are paid by the account the request names
  (the wallet itself for Earn), signed by the user and that payer alone, under
  the fee cap, burn nothing over CCTP, and that nothing at the top level moves
  funds anywhere but into the protocol: beside compute budget and memos only the
  user's own token accounts, SOL wrapped up to the amount the request moves, and
  accounts closed back to the user. An `EVM_AUTHORIZATION` request is the
  EIP-7702 tuple, delegating to Simple7702Account
  (`0x4Cd241E8d1510e30b2076397afc7508Ae59C66c9`) on this network's chain, whose
  digest (keccak256 of `0x05 || rlp([chainId, address, nonce])`) the device
  recomputes and signs unhashed. A Polygon batch is the wallet calling itself
  with `executeBatch`, exactly the `details.calls` it states, none of them to
  the wallet or the delegate. The approval and confirmation screens show where
  a cross-chain swap delivers and each call of a batch.
- A co-signed device accepts an Earn transaction on Solana sponsored by the
  app: `details.feePayer` names the sponsor and `details.sponsored` is `true`.
  The device then checks the sponsor pays every account the transaction opens
  at the top level (the user's token account, the lookup table, the lending
  user metadata, obligation and farms state), never the user; a wrapped SOL
  account closed back to the user in the same transaction may stay the user's
  to fund. An Earn request paid by another account without `sponsored: true`
  is refused, as before.
- **Ramp payments by Pix code and by transfer reference.** A Pix code is labelled
  "Pix copy and paste code" in the widget's language; a Pix code that arrives
  without its image is still offered to copy (`describeRampAction(...).pasteCode`),
  and the React Native widget draws its QR from the text. A bank transfer's
  reference is shown as required, with a note to write it in the transfer's
  description. A verification the provider is reviewing, with nothing to open,
  is titled as in review. `rampQuoteFields(quote, language)` labels the Pix key
  a sale pays out to in that language.
- **An email the app refuses says why.** When sdk-api refuses the address on
  `sendEmailCode` (a throwaway-inbox service on an app that blocks them, or an
  address or domain on the blocklist), the auth state ends in the new
  `EMAIL_NOT_ALLOWED` bucket with the backend `code`
  (`EMAIL_DISPOSABLE_NOT_ALLOWED`, `EMAIL_BLOCKED`) instead of the generic
  `EMAIL_SEND_FAILED`, and the login modals show the reason in their language:
  use a permanent email or another sign-in method. Every other failure stays
  `EMAIL_SEND_FAILED`, now also with its `code`.
- **A device that is not enrolled is told to link itself.** Each browser origin
  and app install holds its own co-signing key, so the same user on another
  site or install starts out not enrolled. `client.cosign.isDeviceEnrolled()`
  says whether this device's key is one of the wallet's devices, and
  `inspectQuorum` answers `DEVICE_NOT_ENROLLED` without relaying and without
  marking the sub-organization `BROKEN`. A co-signed signature from such a
  device stops before stamping and ends in `SDK_COSIGN_DEVICE_NOT_ENROLLED`;
  `client.onCosignDeviceNotEnrolled(cb)` fires on it. `<CosignModal>` disables
  Approve and offers "Link this device", and the React and React Native
  providers open the recovery modal on that outcome, for every modal that signs
  and for direct app calls. Only co-signed signatures pay the extra read of the
  devices.
- **A wallet without a recovery method opens recovery.** sdk-api answers `409
SDK_WALLET_RECOVERY_REQUIRED` when a co-signed wallet without a recovery
  method is asked for any signature but its setup, or for an on-ramp.
  `client.onWalletRecoveryRequired(cb)` fires on it, and the React and React
  Native providers open the recovery modal. Needs sdk-api from
  pollar-platform#70.
- **Each chain signs with the wallet the user holds there.** A user who signs in
  with their own wallet on another chain (Phantom, through SIWS) gets their
  Stellar wallet beside it, in the app's Turnkey custody, and `getWallet()`
  returns it (`custody: 'internal'`). The connected adapter signs only on the
  chain of the wallet the user brought; every other chain signs through the
  platform. A Phantom session signs Stellar transactions, auth entries, SEP-10
  and SEP-53 through the platform instead of handing them to the Solana adapter
  ("cannot sign a Stellar transaction"), and a Freighter session signs Solana
  the same way. "Reconnect your wallet" is judged per chain, so a missing
  Phantom adapter after a reload no longer blocks the Stellar wallet. Needs
  sdk-api with pollar-platform `8363cddc`, which creates those wallets.
- After "Ask another device to add this one", the recovery modal (web and React
  Native) reads the devices every 3 seconds while the request is open (15
  minutes) and says "Device added." once this device is in.
- Requirement forms answer `too_short` locally when a text answer is shorter
  than `validation.minLength`, in the three languages, as the server does.
- **A ramp adapter can renew a provider session.** `RampAdapter.renewal`
  (optional, ramp adapter contract version 2) returns the sign-in that renews
  the session an open order is read with, before it lapses. Pollar asks the
  user for it while it keeps reading the order with the current session, and
  hands the signature back through `continue` with the order's reference.
- **A ramp provider's sign-in reads as "Confirm it's you".** A request for a
  provider's sign-in (operation `provider_sign_in`, or `sep10` on requests
  opened before) shows a shield and key, "Confirm it's you", why the payment
  provider asks, and "No money moves", in en, es and pt, web and React Native.
  Under the app's `'auto'` confirmation the device approves it itself, once it
  has checked the transaction is a sign-in (sequence 0, data entries only, the
  first one on the wallet's own account); every other ramp signature still
  asks. The check badge reads "Checked" and no longer names the custody
  provider.
- **Signing prompts name the action.** The co-sign and confirmation prompts are
  titled with the action and the logo of the asset with its chain in the
  corner, instead of "Confirm with your device". A wallet activation reads
  "Activate your wallet" and its fee badge says it is free. An approve request
  reads "Allow moving 0.74 USDC", with a lead saying it is a permission and
  nothing moves yet; the spender and its address are in the details. There is
  one primary button, and rejecting sits at the end of the details after a "Why
  am I seeing this?" note. A click outside does nothing, and the X (or Android
  back) asks before leaving a request unsigned.
- A co-signed device approves a Solana transfer of a Token-2022 mint (USDG,
  PYUSD): the check follows the token program the transfer calls and derives
  the recipient's account under it.
- `<CardModal>` (web and React Native) says the service could not be reached
  and offers Try again when its load fails. A funding step names the card as
  its destination, and a rejected funding reads as not sent.
- **The history shows ramp orders.** `fetchTxHistory` asks for
  `includeRamps: 'true'` unless the caller passes `'false'`, so ramp orders come
  in as `kind: 'ramp'` rows. The history modal shows a ramp row's fiat side,
  says when it was refunded, and links to the explorer once it has a hash.
- **The history shows bridges.** `fetchTxHistory` asks for
  `includeBridges: 'true'` unless the caller passes `'false'`, so the user's
  bridge transfers come in as `kind: 'bridge'` rows, in the history of the chain
  they leave and of the one they reach. The history modal shows the amount and
  the direction, web and React Native.
- **The history shows the memo and who paid the fee.** A `tx` row carries the
  `memo` of its Stellar transaction (`{ type, value }`) and `sponsored`, absent
  while it is not known who paid. The history modal shows both, the second with
  the icon and the words of the transaction review, web and React Native.
- **The send, swap and balance modals draw token logos.** A token shows its logo
  when its issuer, mint or contract is a known one on its chain, and the letters
  of its code otherwise, so a token that only copies a code never borrows its
  logo. Web and React Native.
- **Sign & Send asks once.** In `<SendModal>` and the transaction modal, web and
  React Native, the click on Sign & Send (or Retry) under the review confirms
  that signature, where a Confirm button asked again on the same view. A
  signature your code asks for still follows the confirmation policy, and a user
  who signs with a passkey still gets its prompt.
- **One themed select.** `PollarSelect` replaces every native `<select>` in the
  web modals (ramp, swap, send, earn, bridge, card, requirement forms, asset and
  chain pickers): it follows the modal theme, groups options, shows a flag or a
  logo per option and works from the keyboard. The ramp's step bar starts at
  Route, with a back button to the amount, and the ramp shows the Pollar footer
  like the other modals, web and React Native.
- **A signed approval stays in the same view.** The co-sign prompt no longer
  swaps to a separate "Approved" screen: the request stays as it was, with a
  strip under it saying signed and sent, signed for the app to send, or
  rejected or expired, plus the next step and the countdown. A flow's earlier
  approvals stay above the current one as one-line rows marked signed; each
  opens its own details, where the transaction hash and the explorer link
  live. The hash is never shown outside the details.
- **Transaction modals confirm and finish in one view.** Send, swap, earn and
  the transaction modal answer the signature's confirmation themselves, with a
  Confirm button under the review and the reason and "Cancel this action" in
  the details, instead of a `ConfirmModal` over them. A modal registers for
  this while it signs (`registerConfirmationHost` in the provider's context,
  `useInlineConfirmation` inside the SDK). `TxStatusView` keeps the review on
  screen from the yes to the outcome: one strip under it says sending, sent or
  failed with the reason, in place of the spinner ring and the repeated
  review, and the header names the action with the asset and chain logo. A
  cross-chain swap's delivery address and destination explorer are detail
  rows; detail rows can be links (`href`). An outside click no longer closes a
  modal once its transaction step starts.
- **Bridge, ramp and card funding follow the same format**, web and React
  Native. The bridge's transfer is titled with the action, drawn as a review,
  and reports burn, attestation and mint inside the outcome strip, with both
  transactions in the details. The ramp's status view keeps the order id and
  every leg and step hash in one details panel under the legs. A card funding
  sent from the panel gets its outcome strip under the button. The three
  confirm a signature inline (`InlineConfirm`), and none closes on an outside
  click while a transfer, an order or a funding is under way. The web assets
  modal does the same for a trustline: Confirm inside it, then a strip saying
  the asset is being added or removed, added, removed, or why it was not.
- **A Solana swap's confirmation shows what is swapped.** `swapSolana` adds each
  side's `inputSymbol`/`inputDecimals` and `outputSymbol`/`outputDecimals` to
  the confirmation, from the balances and app assets the client already read
  (wrapped SOL is SOL), and the review draws it as a swap: "Swap SOL for USDC",
  1 SOL to at least 148.4 USDC with each token's logo and chain, the venue,
  and both mints in the details. Prompts titled `swap`, `cctp_burn`,
  `ramp_payment` and the other co-sign operations now have their names in
  `<ConfirmModal>` too.
- **The ramp's amount screen works like the swap.** "You pay" and "You receive"
  are two panels, each with its amount and a pill (the fiat with its payment
  method, the asset with its chain), and the switch between them turns a
  purchase into a sale in place of the Buy and Sell tabs; the country is a pill
  above them. The screen quotes as the user types (600 ms after the last
  keystroke): "You receive" shows the best route's amount and the rate, and
  Continue goes on with that route, straight to its details or its order. The
  details pick another route ("Best price" by default), and "See every route"
  opens the routes screen, where routes that need a verification first are
  resolved. When nothing can be quoted, the reason and that link show under the
  panels. React Native follows the same flow with chips inside the two panels:
  the country with its flag, the live quote, Continue on the best route, and
  the route chips and "See every route" in the details.
- **The network sits next to the title.** Send, swap, earn, wallet balance,
  receive, history and assets show the network as a pill on the title's row,
  out of the form, with each chain's logo (`NetworkPill` from `ChainSelect`;
  `ChainSelect` options carry the logos too). Once a transaction starts it
  turns into a label: the flow runs on that network and it cannot change
  midway. An app on a single network shows none. React Native's send, swap,
  earn, receive and history panels do the same beside their card title, and
  the history modal's network chips show the logo and the chain's name. A swap
  whose sell or buy list empties on the new network drops the old pick instead
  of leaving the pill blank with the previous asset's balance.
- **A shorter swap form.** Each panel puts the amount and its asset on one row,
  with the balance and Max as a small line under them; the rate stays in view,
  and the route picker, minimum received, price impact and fees are behind
  Show details. "Best price" names the venue its quote landed on, so the details
  list the route once.
- **React Native's send, swap and earn panels show their transaction like the
  modals** (`TxStatusBody`, shared with the transaction modal): the action's
  title, the review, Confirm when the signature asks for a yes, then the
  outcome strip, with the hash in the details. The raw state, the copy-hash
  button and "Check confirmation" are gone.
- **A transaction past its confirmation window keeps being read.** The submit
  flow still answers `pending` after about 40 seconds without a ledger
  confirmation, and the transaction is now read on in the background (5s, 5s,
  10s, 15s, then every 30s) until the state reaches `success` or `error` by
  itself, so a prompt no longer stays on its spinner. Meanwhile the state is
  `{ step: 'submitted', hash, slow: true }`: the outcome strip says it is taking
  longer and that it updates there, and the send, swap and earn modals can be
  closed. Past ten minutes, twice the longest validity window sdk-api builds,
  the transaction can no longer land: read once more and still pending, it ends
  as `error` with the new code `TX_NOT_CONFIRMED` ("The network did not confirm
  this transaction in time, so nothing moved"). Reading stops at logout, at `destroy()` and once another
  transaction replaces it. An app that polled `getTxStatus` after a `pending`
  outcome can listen to `onTransactionStateChange` instead.
- **A transaction that asks for confirmation starts without the last outcome.**
  `signTx`, `signAndSubmitTx`, `buildAndSignAndSubmitTx`, `sendPayment` off
  Stellar, `swapSolana` and the Solana Earn calls clear a finished `success` or
  `error` to `idle` while they wait for the user's yes, so a modal that retries
  in place no longer shows "Transaction failed" under the new review or hides
  its Confirm button. A built, in-flight or slow `submitted` state stays.
- **Closing send, swap or earn declines the confirmation it waits on**, web and
  React Native, instead of leaving it to reopen as the provider's prompt over
  the page. Only the modal's own signing call is declined, never a
  confirmation another flow queued. React Native's send, swap and earn panels
  also open clean, without the last transaction's outcome, as on web.
- A Solana swap keeps its review while it signs and submits, web and React
  Native: the review is read from the quote that was sent, since the
  transaction carries no build to read it from.
- **A stopped ramp order says why and where to get support.** The failed leg
  names its reason by failure code (`rampFailureReason`), in en, es and pt, and
  the order is titled "Transfer did not go through", "Transfer refunded" or
  "On hold" instead of "Processing". An order that asks the user to contact
  support links to the app's contact and shows the order id with a copy button.
  The contact is `PollarClientConfig.support` (`{ url, email }`,
  `PollarSupportContact`) when the app passes it, whole; otherwise the one in
  the dashboard (Settings > General), which is Pollar's support email when the
  app set none (`rampSupportContact`, `rampFailureNeedsSupport`,
  `rampSupportCopy`, `rampOrderStopped`). Web and React Native widgets.
- **`<LoginFlow>` and `<KycFlow>` put the sign-in and the KYC in the host's
  page.** In `@pollar/react`, `<LoginFlow />` renders the app's sign-in inline,
  with no backdrop and no close button, at the width of its container; once
  the user is signed in the host reads `isAuthenticated` and swaps it for its
  next screen. `<KycFlow onApproved country level />` shows the pending step of
  the app's own KYC (the vendor's verification or a form) as a card where it
  is placed, moves on as soon as a step is approved and renders nothing once
  every step is complete, calling `onApproved`. Meant for a page whose job is
  signing in or verifying, like a KYC link's. `<KycModal>` and
  `<RequirementFormModal>` take `inline`.
- **`<SwapModal inline>` and `<RampWidget inline>` sit in the host's page.**
  The card renders where it is placed, at the width of its container, with no
  backdrop and no close button, for a page whose job is swapping or buying and
  selling. `onClose` is still called when the flow finishes (Done after a swap),
  so the host can remount it for the next one. A ramp route's verification
  step (KYC, form, registry check, provider registration) takes the widget's
  place in the page, with a back arrow and a Back button to the amount instead
  of a close button; `KycModal`, `RequirementFormModal`, `RegistryCheckModal`
  and `ProviderRegistrationModal` take `inline` and `onBack` for it.
- **A form answer the provider has on another customer says so.** The form
  correction code `in_use` (an email or a phone the payment provider keeps
  unique) opens the field marked "Already in use on the payment service. Use
  another one.", in English, Spanish and Portuguese. Web and React Native.
- **A ramp's rate line is the price, with the user's fees apart.** "1 USDC ≈ …"
  divided the amount by what arrives after the provider's fees, so a fixed fee
  (0.45 USDT a deposit) made 1,000 ARS read as 8,800 ARS a USDC when the price
  was 1,774. The rate now leaves out the fees the user pays out of the amount
  and names them beside it ("1 USDC ≈ 1,774.38 ARS · Fee 0.45 USDT") and in Show
  details. Fees the application pays in credits stay out. `rampQuoteRate` computes
  it. Web and React Native.
- **An order that failed on a step of the user's opens the step.** When an order
  fails because the provider refused something the user fixes (an email or phone
  it has on another customer, a KYC the rail still needs), the order's
  `failure.requirement` names the step, and the widget offers "Correct my
  details" (a form) or the step's own button instead of only "Start another
  operation". Once the step is done the user starts again from the amount.
  `rampOrderRequirement` reads it; `rampOrderResolutionText` says what to
  correct. Web and React Native.
- **A ramp verification step says why beside its link.** The provider's
  instruction (a second check of one document, "Verify your Argentine DNI to
  continue.") shows above the Complete verification button; it showed only when
  there was nothing to open. `describeRampAction` returns it as `note` in both
  cases. Web and React Native.
- **The ramp widget's error step has one way out.** Try again goes back to the
  amount; the second Close button, beside the header's close, is gone. Web and
  React Native.
- **One route held back by a step opens the step.** When the amount has no
  quote and its only route waits on a verification step the user can take (a
  form, KYC, a registry check, a registration), Continue opens that step
  instead of a list of one route. Once the step is done the widget quotes again
  and goes on as Continue would: into the route, or into the next step its only
  route waits on, never through the routes screen. A step picked from the routes
  screen still lands back on it. Web and React Native.
- **The co-sign prompt closes by itself, with no countdown, once nothing is
  left to do.** A provider's sign-in (Confirm it's you) closes as soon as it is
  signed and reads Signed, not "the app will send it": its signature is sent
  nowhere and the ramp that asked for it carries on. A transaction closes once
  it is confirmed on-chain (`submit.status: 'SUCCESS'`); one sent and not yet
  confirmed, one that failed, or a signed XDR the app still has to send stays up
  until closed. Web and React Native.
- **A route waiting on a verification step shows its price and can be picked
  on the amount screen.** A dropped route with a `requirement` now comes with
  `indicative: { amountIn, amountOut }` when its provider could price it while
  the step is pending (Stereum prices it as its own account, never confirmed:
  no quote id, and the order quotes again as the registered user). The Route
  selector lists those routes as "~amount · needs verification"; Continue on one
  opens its step, and once the steps are done the widget quotes again and goes
  into that same route. Quote and rejection legs carry `corridorId`, an opaque
  id the route key now includes, so two routes with the same steps through
  different providers are no longer mistaken for each other. Web and React
  Native.
- **The co-sign prompt waits for a Polygon or Solana transfer to confirm,
  then closes.** A transaction sent and not yet confirmed is read again
  (`client.cosign.get(id, { sync: true })`, which asks sdk-api to check the
  chain) every few seconds; the prompt closes as soon as it is confirmed. A
  Stellar send is confirmed when it is sent. Web and React Native.
- **A CCTP approve for more than the transfer says so.** When the app
  pre-approves USDC for Circle CCTP (Dashboard > Wallets > Settings, 1000 USDC
  by default), the step's `flow.from` carries `maximum: true` and the review
  reads "Allow moving up to 1000 USDC", explaining that it covers this transfer
  and the next ones and that the USDC stays free to use. Web and React Native.
- **The ramp's back arrow returns to where the route was picked.** From the
  details step, back goes to the amount screen when Continue chose the route,
  and to the routes screen only when it was picked there.
- **The ramp widget says when the payment provider is not responding.** While a
  leg retries on its own after `PROVIDER_UNAVAILABLE`, the step reads "The
  payment provider is not responding. Retrying on its own…" under its spinner.
  Web and React Native.
- The ramp widget's back arrow sits beside the step's title; it overlapped the
  title on the routes screen.
- **New: the ramp's options take `onSuccess`.** `openRampModal({ onSuccess:
(order) => ... })` and `<RampWidget initial>` hear an order the widget
  followed complete, once per order; an order already complete when the widget
  opened is not reported. Web and React Native.
- **`pollRampOrder` reads an order left waiting on the user less often.** An
  order with a `pendingAction` that has not changed for 10 minutes is read at
  most every 30 seconds, and after an hour every minute; any change goes back
  to the server's pace (`nextPollAfter`). An order the engine is moving keeps
  that pace. The ramp widget reads the order as soon as the user answers its
  co-sign approval, so the slower pace never delays what follows.
- **The ramp's options take `chain`.** `openRampModal({ asset: 'USDC', chain:
'POLYGON' })` and `<RampWidget initial>` open on the asset on that network;
  `chain` alone picks the first asset on it, and a network the country does not
  offer the asset on opens on its first one. Web and React Native.
- **The ramp's options take `rail`.** `openRampModal({ fiat: 'USD', rail:
'BANK_TRANSFER' })` and `<RampWidget initial>` open on that way to pay or be
  paid when the country offers it, and on the fiat's first rail otherwise. Web
  and React Native.
- **The ramp widget's hidden labels stay hidden in any host.** "Pay with",
  "Receive" and "Country" are for screen readers; the widget relied on the host
  defining `.sr-only`, and a host without it (Tailwind, which emits the class
  only where its own sources use it) showed them beside the selectors. The rule
  now ships with every modal.
- **A settled ramp order offers the next one.** Its last screen ends with
  Buy again or Sell again (Start another operation when it failed or was
  refunded), which opens a new order in the same widget. An inline widget has
  no close button, so this is how its user moves on.
- **A sandbox payment says it is one.** A bank transfer whose provider is a
  sandbox carries `simulated: true` (`RampAdapterAction`, the order's
  `instructions`), and `describeRampAction` labels its link Simulate payment
  (`view.simulated`). The web widget opens the step with a note that no real
  money moves, Simulate payment as the main button and I've paid as the
  secondary one, above the transfer details.
- **The ramp's step bar marks where the order is.** The current step keeps its
  number beside a spinner while the order moves by itself, or a pulsing dot
  while it waits on the user. The ring around the step on screen shows only
  when the user looks back at a done step, so the current one no longer has a
  double border.
- **A co-sign approval inside the ramp widget fits it.** The inline prompt kept
  the modal's 420px width and stuck out of a narrower widget, shifting the
  host's page sideways; it now takes the widget's width.
- **The ramp widget waits for the approval instead of flashing a button.** When
  the order names an approval this device's pending list does not have yet, the
  step shows Preparing the approval for up to 8 seconds; Approve on this device
  comes back only if the request has not arrived by then.
- **The KYC modal moves on by itself when the decision arrives.** While the
  vendor's page is open it reads the status every 4 seconds, for up to 30
  minutes, and shows the result as soon as it is settled, whether the user
  finished in the iframe or on their phone. Check status stays for a user who
  does not wait. `@pollar/core` exports `isKycSettled`, the rule
  `pollKycDecision` stops on.
- **A refused login carries the backend code.** A `POST /auth/login` refused
  with a code the auth catalog knows (`SDK_CREDITS_INSUFFICIENT`,
  `SDK_BILLING_OVERDUE`) puts it in the error state's `code` with the catalog's
  message, so the login modals say the app is temporarily unavailable in the
  user's language. `errorCode` stays `AUTH_FAILED`, and an unknown code keeps
  "Failed to load session".
- KYC texts, web and React Native, en/es/pt: a KYC vendor out of credits
  (`SDK_KYC_NOT_CONFIGURED` with reason `provider_credits_exhausted`) reads as
  temporarily unavailable instead of "not available for this app yet"; a
  `VALIDATION_ERROR` no longer says the option is unavailable in the user's
  country; and `<RegistryCheckModal>` says the civil registry is not responding,
  try again in a few minutes, on a retryable `SDK_KYC_PROVIDER_ERROR`.
- The ramp adapter contract has the fact `provider_attention_reported`:
  something Pollar must take up with the provider while the order goes on, such
  as a bank payout the provider sends again.
- PYUSD and USDG have their logos in the web and React Native modals.
- The custody migration intro speaks of account security and signing from this
  device.
- `@pollar/core`'s types are regenerated from sdk-api's v3 document.
- `@pollar/react` and `@pollar/react-native` require `@pollar/core@^0.12.1`.

## `@pollar/migrate` 0.12.1

> Upgrades to 0.12.1, and is released with the SDK: a release candidate of the
> SDK publishes one of the tool from the same commit.

- **`--fix` rewrites `wallet.publicKey` only on a session.** The rename to
  `wallet.address` applies to `session.wallet.publicKey`
  (`getAuthState().session.wallet.publicKey`, `state.session!.wallet.publicKey`).
  Another library's `wallet.publicKey` in a file that also imports the SDK, such
  as Anchor's `provider.wallet.publicKey`, is neither reported nor touched.
- **A range that already accepts 0.12.1 is left alone.** `^0.12.0`,
  `^0.11.2 || ^0.12.0`, `>=0.10.0` and `0.12.x` are read as npm reads them, not
  by their first version. A `peerDependencies` range that does not accept it is
  reported to do by hand and never rewritten: how a library widens its range is
  its author's decision. The ranges `--fix` does write are `^0.12.1`.
- **A package left behind is reported on any release.** The `package.json`
  checks run whatever release is detected, so an adapter still on `^0.10.0`
  beside a core already on 0.12 is a finding.
- **`--check` and the exit codes.** `--check` exits with `1` while a fixable or
  to-do change is left, for CI. A directory that does not exist, or that holds
  no `package.json`, exits with `2` and says so where it printed "Nothing to
  change"; `migrate()` throws for the same two cases.
- **An app on 0.12.0 is told about the demo scaffolding.** An import of
  `AppShell`, `FeatureCatalog`, `FeatureExample`, one of its forms,
  `AccountOnboarding`, `KycPreview` or one of the four removed auth types from
  `@pollar/react-native` is the finding `react-native-demo-removed`, to do by
  hand.
- **An app between 0.7.2 and 0.11.4 is told about `awaiting_cosign`.** The
  step is a finding of its own, `transaction-state-awaiting-cosign` (since
  0.11.5), for a `switch` over `tx.step` with no `default` and no such case.
  `transaction-state-steps` names the 0.7.2 steps only.
- The export list imports are checked against is the 0.12.1 one, and the JSON
  result says `"to": "0.12.1"`.
- The `pollar-upgrade` skill runs its verification pass with `--from`: once the
  new versions are installed the detected release is 0.12, and a pass without
  it reports no code change even with removed calls still in the code.

## `@pollar/migrate` 0.12.0

> First release. A command that upgrades an app on any `@pollar` release from
> 0.5 onwards to 0.12: `npx @pollar/migrate` reports, `--fix` applies. Versioned
> by the SDK line it upgrades to.

- Reads the release the app is on from `node_modules` or `package.json`
  (`--from` overrides it) and reports only the changes made after it, each with
  the file, line and the section of the upgrade guide that explains it.
- `--fix` applies the mechanical changes: the `usePollar()` renames of 0.6, the
  adapter type renames of 0.7, `<PollarProvider config>`, `wallet.publicKey`,
  `walletAddress` / `walletType`, `loginWallet`, the Stellar Wallets Kit factory,
  a versioned `baseUrl`, the `sponsored` trustline flag and the `@pollar/*`
  ranges. Files are written only after every file was read.
- Everything else is reported to do by hand: removed ramp and co-sign APIs, the
  user profile, `styles`, a missing kit `network`, nullable balances, a headless
  app without a confirmation handler, direct calls to SDK API v1 or v2, and any
  import 0.12 no longer exports (checked against a list generated from the
  build; `tests/smoke-migrate.cjs` fails when it is stale).
- `--json` prints the result for scripts and coding agents.

## 0.12.0

> `@pollar/core`, `@pollar/react`, `@pollar/react-native`,
> `@pollar/solana-wallet-standard-adapter` and
> `@pollar/stellar-wallets-kit-adapter`. `0.12.0-rc.2` and `0.12.0-rc.5` were
> published on the `next` tag; `0.12.0-rc.1` was never published.
>
> **API v3, ramps as orders, and wallets the user holds.** The SDK calls
> sdk-api `/v3`. A ramp is an order of legs that Pollar runs server-side. A
> Turnkey wallet can be self-custody or co-signed and switch between the two,
> is recovered with a passkey, an email code or another device, and a
> custodial wallet moves to Turnkey from the device. Every signature asks the
> user unless the app's dashboard says otherwise. This release breaks
> integrations that call ramps, use the co-sign verification directly or
> render custom wallet button templates; read
> [UPGRADE.md](./UPGRADE.md#0115---0120). `@pollar/privy-adapter` and
> `@pollar/accesly-adapter` are not part of it: their published core ranges do
> not accept 0.12.

- `@pollar/core` calls sdk-api `/v3`: `baseUrl` stays an origin and the SDK
  appends the version; its types are generated from `/openapi.v3.json`
  (`core:update-openapi`). A `Deprecation` header on any answer logs one
  warning with the `Sunset` date. See [UPGRADE.md](./UPGRADE.md#api-v3).
- Ramps use the v3 ramps API: routes, quotes leg by leg, orders and a leg's
  signature (`getRampRoutes(direction)`, `quoteRamp`, `createRampOrder`,
  `getRampOrder`, `listRampOrders`, `pollRampOrder`, `signRampLeg`). A quote
  lists the fields it needs (`rampQuoteFields`) and a refused payee answers
  400 before anything moves. The 0.11.x ramp methods are removed; the widgets
  are rebuilt on the new calls. See [UPGRADE.md](./UPGRADE.md#ramps-on-api-v3).
- A route waiting on a verification step carries it as `requirement`
  (`RampQuoteRequirement`); `rampRequirementCopy(requirement)` gives its text
  and button. `<RampWidget>` opens the step (`<KycModal>`,
  `<RequirementFormModal>`, `<RegistryCheckModal>` or
  `<ProviderRegistrationModal>`) from the route's row and quotes again when it is
  done.
- A route dropped because the Stellar wallet does not trust the asset it
  delivers names that asset: `rampTrustlineAsset(rejection)` returns its `code`
  and `issuer`. `<RampWidget>` adds the trustline from the route's row with
  `setTrustline` (a co-signed wallet opens the approval) and quotes again. The
  `onVerify` and `onTrust` handlers of `RejectedRouteDisplay` and the matching
  `RampWidgetTemplate` props are optional: without one the row describes the
  fix and offers no button.
- A route waiting on a wallet offers the fix from its row.
  `rampWalletStep(rejection)` names the step and its button: create the wallet
  (`create_wallet`), set one up on a chain the route passes through
  (`set_up_wallet`, the chain in `failure.detail`), or move a wallet Pollar
  still holds to the app's custody (`migrate_custody`).
  `client.runRampWalletStep(step, custody?)` runs it with `createWallet`,
  `setUpRampWallet(chain, custody?)` (a Turnkey wallet with this device as its
  first credential) or `cosign.migrateWallets`, and reports `recoveryRequired`
  when the Turnkey wallet it leaves needs a recovery method before it signs; the
  widgets open the recovery modal then, and quote again otherwise. Under
  `USER_CHOICE`, creating the wallet stays in the wallet menu, and setting one up
  or moving it offers one button per custody. `RejectedRouteDisplay` and
  `RampWidgetTemplate` take `onWalletStep`, `walletBusy` and `custodyChoice`
  (`onCreateWallet` and `creatingWallet` in `0.12.0-rc.2`). An app with no
  chains enabled says so (`noChains`) instead of showing an empty route list.
- Following an order survives the network: `pollRampOrder` reports a failed
  read to `onError` and reads again (1 second, doubling up to 60), ending only
  when the order is gone (`SDK_RAMPS_TX_NOT_FOUND`).
  `listRampOrders({ open: 'true' })` lists every order not final yet, so an
  order already paid is resumed too. `client.retryRampOrder(id)` runs a held
  order again when the user is the one who resolves it.
  `rampOrderReceive(order)` gives what the user receives, `rampOrderStopped`
  tells an order that no longer moves on its own, and
  `rampOrderResolutionText(order)` the text for its failure (a held order whose
  provider order lapsed says its funds are safe and a retry places a new one).
  `describeRampAction` returns the action's `expiresAt`. The widgets show the
  payment window and the amount, open the approval of each co-signed step,
  offer Try again on a held order, and drop the Authorize button the moment a
  signature lapses.
- A provider field can carry a `pattern` (`RampAdapterField.pattern`, a
  regular expression the whole value must match). `rampFieldValid` checks it,
  and `rampFieldError(field, value)` says what is wrong with a filled-in value;
  the widgets show it under the field. React Native checks email fields too.
- `client.checkRampOrder(id)` asks the provider about an order's fiat payment
  now instead of at the next recheck (at most once every 10 seconds per order)
  and returns the order. The widgets' "I've paid" calls it at once and every 10
  seconds for two minutes. It has a 30s request budget instead of the 10s
  default. In `<RampWidget>` a check that times out shows no error (the server
  still runs it and the periodic checks carry on), and a failed check's message
  clears once the order is past the payment.
- A ramp payment can carry the provider's own page: `describeRampAction`
  returns its `link` and `linkLabel` for a QR or bank payment too, and a payment
  that has only the page is paid there. It also returns `codeMissing` (a QR
  payment that arrived without its rendered code, which the widgets say instead
  of showing an empty screen), `paymentClosed` (the window has closed, so the
  code, details and page are hidden) and `note` (what the provider asks, for a
  verification step with nothing to open). A rendered QR can be a JPEG, GIF or
  WebP image besides SVG and PNG.
- A route or a held order that waits on the wallet's recovery offers "Set up
  recovery": `rampWalletStep` returns the `set_up_recovery` step, and
  `client.runRampWalletStep` reports `recoveryRequired` for it without doing
  anything else. The widgets open the recovery modal, then quote again or try
  the order again; a held order hides the button once the wallet has a method,
  keeps Try again disabled until then, and retries by itself when recovery is
  set up. `RampWalletStep['action']` gains `'set_up_recovery'`, so an
  exhaustive switch over it needs the new case.
- Quoted and planned output amounts read as estimates with a leading `~` (route
  cards, swap output, the order's You receive). `rampOrderReceive` returns
  `estimated`, true until the last leg reports what arrived.
- `rampLegNote(leg)` says when a provider leg paid out an accepted substitute
  (Stereum's USDT for USDC) and that the next step converts it; the widgets
  show it under the leg's title.
- A ramp order shows its chain steps live: each step of a swap or bridge leg
  (approve, swap, send, Circle's confirmation, arrival) with what it is doing,
  the running leg's time left and the approval that comes next
  (`rampStepTitle`, `rampStepStatusText`, `rampLegTimeLeft`,
  `rampNextApproval`). The approval prompt stays open between two approvals of
  an order and shows the next request when it arrives (`setCosignNextStep` in
  the React and React Native context); every transaction is still approved on
  its own.
- `rampNoRouteText` reads the routes' `requirement` too: when every route waits
  on a verification the user cannot act on (under review or rejected), the note
  says so instead of asking to complete it.
- Confirming a recovery email works when the wallet already holds that address
  unconfirmed (the sign-in email it was created with). `cosignRefusalMessage(error)`
  gives the text for `SDK_COSIGN_TURNKEY_REJECTED` with Turnkey's own reason,
  and `<RecoveryModal>` shows it instead of "The signing service didn't answer".
- The approval modal shows the Turnkey check as a chip next to the request title
  (Checking..., then Verified) and spells out what was verified when the chip is
  clicked; a failed check stays written out, since it says why Approve is off. A
  sent transaction's hash has a copy button, and the modal closes on its own
  after a 5-second countdown.
- The ramp widget's step bar names each step and goes back to an earlier one,
  in place of the Cancel and Back buttons, and React Native titles each step
  like the web. Send, Ramp, Earn and Card share one amount field with the
  balance and Max inside, read per chain and token; selling shows the wallet's
  balance of the asset.
- `@pollar/react`: inputs, selects and the send asset picker take the
  dashboard's button radius (`--pollar-input-border-radius`, which defaults to
  `--pollar-buttons-border-radius`).
- `setTrustline` on a co-signed wallet settles the request its device approves
  (the 202 `SDK_COSIGN_PENDING`) like any co-signed send, and answers
  `cosign_pending` under `cosignManual`. A failed `TrustlineOutcome` carries
  the API `code`, and `rampTrustlineErrorText(outcome, assetCode)` turns it into
  a message for the user.
- A co-signed vote gets 60 seconds. If the connection drops while it settles,
  the client reads the request back and reports it as it stands instead of
  rejecting a send that may have landed; `reject` cancels a request only while
  it is still pending.
- Ramp quotes and order creation wait up to 30 seconds for the providers,
  instead of the 10-second default of every other call.
- `<KycModal>` shows the session it is opening and keeps it while the list
  reloads; an option opened for the user (a ramp step) opens behind a spinner
  instead of the list. `KycModalTemplate` gains the optional
  `startingProviderId` and `directOpen` props.
- With no route to offer, `rampNoRouteText(rejected)` gives the fix every
  rejected route shares (or a change of amount), and the widgets show it.
  `SDK_RAMPS_WALLET_NOT_READY` asks the user to approve the new wallet account
  first. `pollRampOrder` takes an `until(order)` stop condition, and
  `isRampOrderSettled(order)` tells a final order apart.
- Ramp chains stay a closed `RampChain` catalog (`STELLAR`, `POLYGON`,
  `SOLANA`) and amounts stay exact strings.
- Ramp rails add `BANK_TRANSFER`, `CASH`, `CARD` and `HOSTED` to `SPEI`,
  `PIX`, `PSE`, `ACH`, `BREB` and `QR`, in `RampAdapterRail` and in the v3
  types (`fiat.rail` is now that enum). `HOSTED` means the user picks the
  method inside the provider's flow (SEP-24 anchors such as Anclap).
  `rampRailLabel(rail, { language, provider })` gives the text to show, in
  English or Spanish, and returns an unknown rail as it came; the ramp widgets
  use it. See [UPGRADE.md](./UPGRADE.md#ramp-rails).
- `registerRampSigningHandler` signs a leg for every chain/encoding pair; core
  has no built-in ramp signer and no Stellar library.
  `assertRampStellarSigner(action, address)` reads a Stellar ramp XDR's sources
  without one and refuses a step that does not spend from `address`.
  `<RampWidget>` lends the connected wallet as the Stellar and Solana signer
  while the user authorizes, unless the app registered its own; it signs only a
  step built for the connected account, and drops the signature if the wallet
  changed meanwhile.
- `<SendModal>` looks a Stellar destination up before paying it. When it has
  no account, the modal says so and offers to create it with the XLM being sent
  (a `create_account` with that starting balance, at least 1 XLM) or to wait
  until another wallet funds it; a non-XLM asset only gets the explanation.
- A transaction that fails on-chain names its cause: `getTxStatus` returns
  `operationCodes`, and a failed tx's state and outcome carry the matching
  `code` (`paymentNoDestination` is `TX_DESTINATION_NOT_FOUND`).
  `transactionErrorMessage` maps on-chain codes too, so a bare `txFailed` never
  reaches the screen.
- `signSolanaTransaction(base64)`: the user's external Solana wallet signs a
  serialized transaction, without broadcasting it.
- An app out of credits (402 `SDK_CREDITS_INSUFFICIENT`): the user sees a
  generic text pointing to the app's support (`appUnavailableMessage`), and the
  developer gets one console warning.
- Native provider configuration/platform/Privy adapter changes clean up and replace
  the owned client. Login Back and Retry keep their modal open; logout still clears
  saved ramp state. Native route choices follow the theme and show selection.
- Co-signed approvals are one per transaction: the approval groups of 0.11.5
  (one confirmation for a ramp's swap or bridge steps, later steps voted on a
  stored consent) are removed. `cosignGroupOf`, `cosignStepKeyOf`,
  `stepInGroup` and `CosignGroup` are no longer exported. See
  [UPGRADE.md](./UPGRADE.md#co-sign-approval-groups-removed).
- Nothing on a co-signed wallet is approved without the user: its setup
  (account creation, trustlines, an account on a new chain) is a request the
  user votes on like any other. `recognizedSetupRequest` still tells setup
  apart, for an app that labels it.
- Approving a co-sign request that was proposed meanwhile (another tab, a late
  copy in the store) returns its outcome instead of failing with
  `SDK_COSIGN_REQUEST_NOT_PENDING`, and a copy older than what the client saw
  no longer reopens the prompt. `client.cosign.settle(request)` reads a proposed
  request back until Turnkey settles it.
- Signature confirmation defaults to `'prompt'` and follows the app's
  dashboard setting: always ask, ask and then sign for a window (minutes and a
  USD total), or never ask. `confirmation` in the client config takes
  `'auto'`, `'prompt'` or `{ window: { seconds, maxUsd } }`; set, the stricter
  of it and the dashboard applies. A ramp leg always asks. See
  [UPGRADE.md](./UPGRADE.md#signature-confirmation).
- A wallet's setup goes through the same confirmation: `setTrustline`,
  sponsored or not, on any wallet, and `createAccount` on an external one. A
  decline returns `SDK_CONFIRMATION_DECLINED` in `code`; an embedded trustline
  then never calls the server, and an external wallet signs and sends nothing.
  An adapter whose wallet shows its own approval (Freighter) asks twice, and a
  swap or an earn deposit that adds the trustline first asks twice. Approving a co-signed wallet's account creation or one of its
  trustlines reads the pending requests at once, so the trustline for the next
  asset the app enables is prompted right away; a co-sign request the client
  votes itself no longer opens the prompt.
- **Self-custody and co-signed Turnkey wallets.** `createWallet({ custody })`
  carries the user's choice for an app whose custody mode is `USER_CHOICE`
  (which creates no wallet at login); the React wallet button and the React
  Native one after sign-in offer both kinds and create a self-custody wallet
  only after the user accepts its risks. `client.cosign.inspectQuorum()`
  checks the quorum the custody implies (2-of-2 with Pollar's approver, or the
  user alone at threshold 1) and `client.cosign.switchCustody(to)` moves a
  wallet between the two, checking each step before the device stamps it.
- **Wallet recovery.** `client.cosign.recovery` adds and removes passkeys,
  confirms an email with an OTP code (sent encrypted to Turnkey's enclave,
  never through Pollar), lets a new device ask to join and an enrolled one
  approve or reject it, recovers a device that lost access with a passkey or an
  email code, and exports the recovery phrase (`exportWallet()`). The passkey
  ceremony comes from the platform layer (`PollarClientConfig.recoveryPasskey`,
  also accepted by `setPasskeyDefaults`; `browserRecoveryPasskey` in React).
  `<RecoveryModal>` (React and React Native) is the UI; the context exposes
  `recovery`, `recoveryLocked` and `openRecoveryModal()`, and a wallet with no
  recovery method stays locked, with the reason shown, until it has one. Core
  depends on `@turnkey/crypto`, loaded only while a recovery or an export runs.
- **Custodial wallets move to Turnkey from the device.**
  `client.cosign.custodyMigration()` reports what must move;
  `migrateWallet(custody, { chain })` and `migrateWallets(custody)` move the
  Stellar, Solana and Polygon wallets, the device voting the account each one
  moves to. `SDK_CUSTODY_MIGRATION_BLOCKED` carries `body.reasons` while
  something prevents it. `<CustodyMigrationModal>` runs it before anything else
  after login, lists every wallet that moves, warns when an address changes and
  lets a blocked user continue later.
- **The device proposes each co-signed activity.** `cosign.verify()` reads the
  unsigned payload and builds the Turnkey request from the values it checked;
  `approve()` relays that proposal and Pollar's approver votes second;
  `reject()` closes the request. `verify()` returns `proposal` instead of
  `turnkeyPayload`, `approve()` has no `verify` option, and
  `readActivityIntent()` and `readActivityPayload()` are gone. See
  [UPGRADE.md](./UPGRADE.md#co-signed-activity-proposed-by-the-device).
- Co-signed Solana: the device checks a transfer against the destination,
  amount and mint it approves, and refuses a request whose fee can pass
  custody's 0.001 SOL cap. Co-signed and historical Solana amounts and fees show
  in units, not base units. An adapter that cannot sign a Solana transaction
  ends the send in an error state.
- A wallet derived after login (a Polygon account approved later, or one found
  on session resume) reaches the session and its network pickers without a
  new login.
- `@pollar/react`: Max on a self-paid SOL send leaves the network fee behind.
- `@pollar/solana-wallet-standard-adapter`: a session restored after a reload
  signs without reconnecting, and a wallet without `solana:signIn` logs in
  through `signMessage`. The core peer range is `^0.11.2 || ^0.12.0`, as in
  `@pollar/stellar-wallets-kit-adapter`.
- `@pollar/stellar-wallets-kit-adapter`: `KitPickerOptions` keeps the options
  the factory reads (`wallets`, `labels`, `groupLabel`); `order`,
  `showInstalledOnly`, `layout` and `theme` are gone, since nothing read them.
- `PollarFlowError` is exported as a value, so `instanceof PollarFlowError`
  works at runtime and not only in the types.
- **Branding follows the host page.** In `@pollar/react` the dashboard's
  Branding is written as private `--pollar-brand-*` variables mapped onto the
  public `--pollar-*` ones at zero specificity, so a host stylesheet beats the
  dashboard, which beats the theme defaults. Every button, the remaining
  hardcoded colors and radii, and the overlay follow the theme variables;
  `--pollar-font-family` and `--pollar-font-family-mono` set the fonts (the
  page's font when unset). `WalletButtonTemplateProps` takes `theme`,
  `accentColor` and `styleOverrides` instead of `dropdownBg`, `dropdownBorder`
  and `itemColor`. See [UPGRADE.md](./UPGRADE.md#branding-and-the-wallet-button-template).
- The Pollar mark from the brandkit replaces `logo_pollar.png` in React and
  React Native; a configured Branding background picks the visible mark by its
  own luminance.
- An app with an overdue Pollar statement (402 `SDK_BILLING_OVERDUE`) reads as
  the same `appUnavailableMessage` as an app out of credits.
- `rampResolutionText` covers `add_trustline`, the action of a route refused
  because the Stellar wallet does not trust USDC, and `fund_gas_wallet` and
  `enable_signing_mode`: routes only the app can fix (its gas wallet, its
  allowed signing modes) read as not available instead of asking the user to
  contact support with an order id.
- **New `@pollar/core/ramps` subpath** for a server-side ramp provider adapter
  registered with Pollar. Its contract is version 2: `actor` and
  `wallet.signingMode` in the user context, `prebuiltPayload` and `expiresAt`
  (the order's deposit window) on a payment,
  `recorder` in the dependencies, `providerCode` and `detail` on
  `RampAdapterError`, `fees` on an offer, a declared `validity`,
  `configurationRevision` next to a stable `configurationId`, and
  `contractVersion` on the registration (1 when absent). A version 1 adapter
  keeps compiling. See [UPGRADE.md](./UPGRADE.md#ramp-adapter-contract-version-2).
- **Migration:** native provider initialization, transaction modal behavior,
  balance refresh, configuration errors, context types and open-ended bank types
  have changed. See [UPGRADE.md](./UPGRADE.md#0115---0120).

## 0.11.5

> `@pollar/core`, `@pollar/react`, `@pollar/react-native` and
> `@pollar/solana-wallet-standard-adapter`. No candidate was published for
> 0.11.5.
>
> **Turnkey co-signed wallets.** A mainnet app whose dashboard sets wallet
> custody to `COSIGNED` gives each user a 2-of-2 quorum: this device's key and
> Pollar's approver key. This release is the device's half, and by default it
> is invisible to the app: the device verifies each request against Turnkey and
> votes on its own, so a signing call ends the same way as for a custodial
> wallet. A new **confirmation policy** lets an app show the user every
> signature first, whatever the custody. Also: Solana wallets the user signs
> with send through build and submit, payments reach Polygon, the ramp widget
> follows the chain a ramp settles on, and the Send modal takes a Stellar memo.
> This needs an sdk-api that serves the `/cosign` routes. See
> [UPGRADE.md](./UPGRADE.md#0114---0115).

### Co-signed wallets and the confirmation policy

#### `@pollar/core`

- **`config.confirmation`: `'auto'` (default) or `'prompt'`.** Under `'auto'` a
  custodial wallet signs on the server, a co-signed one has the device verify
  and vote without a prompt, and an external one shows only its own wallet's
  popup: `signTx` returns `signed` and `signAndSubmitTx` /
  `buildAndSignAndSubmitTx` return `success`, as for a custodial wallet. A
  payload Turnkey disagrees with is rejected and the call ends in an error.
  Under `'prompt'` every signature waits for the user first;
  `onConfirmationRequest()` and `getPendingConfirmations()` expose what is
  waiting, each with `confirm()` and `reject()`.
- **`config.cosignManual`** keeps the raw flow: signing calls on a co-signed
  wallet answer `{ status: 'cosign_pending', request }` (as do
  `setTrustline` and the transaction state, with `awaiting_cosign`), and the
  app approves through `client.cosign.*` and its own UI.
- **Setup Pollar opens on its own** (account creation, trustlines, an account on
  a new chain) is approved without a prompt only when the device decodes the
  request and it names this wallet: `recognizedSetupRequest()` reads the XDR
  field by field (`createAccount`, `changeTrust`, sponsorship) and refuses
  anything else. What it does not recognize reaches the pending list and the
  prompt.
- **The device key** is a second P-256 key under the `cosign` namespace
  (`KeyManagerOptions.namespace`, or your own `config.cosignKeyManager`), so
  logging out, which resets the DPoP key, leaves the user's vote in place. The
  login and `createWallet()` send its public key.
- **`client.cosign`** (`CosignManager`): `pending()`, `get()`, `cancel()`,
  `devices()`, `verify()`, `approve()`, `reject()`, `refresh()`,
  `inspectQuorum()` and `revokeDevice()`. `getCosignState()` and
  `onCosignStateChange()` expose the pending requests. `pending()` shares one
  in-flight read, and a request already seen in a final state never reopens.
- **The device votes only on what it verified.** A refreshable request is
  rebuilt first, so the payload carries chain state seconds old, then checked
  against Turnkey's copy read with the device's own key: on Stellar the
  transaction hash recomputed from the unsigned envelope; on Polygon the
  unsigned EIP-1559 transaction decoded on the device (chain id, and a call the
  platform asks a co-signed wallet to make - POL or ERC-20 transfer, approve,
  Uniswap V3 `exactInputSingle`, CCTP V2 `depositForBurn` - with exactly the
  stated destination, value and calldata); on Solana a CCTP burn decoded on the
  device (one `deposit_for_burn` beside compute-budget instructions, burning
  the stated amount from the signing account to the stated domain and
  recipient, fee and rent paid by the account the request names; any other
  request that calls the token messenger is refused, and one the reader cannot
  decode is compared byte for byte); an account derivation by wallet id and
  parameters. An activity Turnkey would sign with another account is refused. A mismatch throws `SDK_COSIGN_VERIFICATION_FAILED` instead of
  voting, and a co-signed send that fails at any step rejects its request.
- **`inspectQuorum()`** checks that the user's sub-organization is the promised
  2-of-2 with this device registered, and reports what it read to sdk-api.
  `revokeDevice()` removes another device's key through this device's vote.
- **One approval per group of steps.** A request that declares an approval
  group (a ramp's swap, its bridge) is shown with every step the group covers.
  Once the user approves it, the device votes the group's later steps on its
  own, each still verified against its own payload first; a step the user was
  not shown, another group, or a consent older than a day is asked again.
  Consents survive a reload. `cosignGroupOf()`, `cosignStepKeyOf()` and
  `stepInGroup()` are exported.
- No `@turnkey/*` or EVM dependency: the request stamp, the Stellar hash and the
  Polygon decoding are built in core.
- **`transactionErrorMessage(code)`** turns the codes a sender can hit into a
  sentence, so a raw `VALIDATION_ERROR` or `TX_INSUFFICIENT_BALANCE` no longer
  reaches the screen.

#### `@pollar/react` and `@pollar/react-native`

- **`<ConfirmModal>`**, rendered by the provider under `confirmation: 'prompt'`,
  shows each signature before it happens.
- **`<CosignModal>`** opens by itself for a request the device did not settle,
  runs `inspectQuorum()` once, and enables Approve only after the request
  verifies against Turnkey. The check survives a refresh of the pending list;
  Approve stays off for a request whose approval just failed; once approved it
  links the transaction to its chain's explorer. `CosignModalTemplate` is
  exported for a custom UI.
- **`useCosign()`** (web) and `cosign` / `openCosignModal` on `usePollar()`:
  the pending requests, `approve`, `reject`, `inspectQuorum`, `devices` and
  `revokeDevice`.

### Solana and Polygon

- **`@pollar/core`: a Solana wallet the user signs with sends through build and
  submit.** `sendPayment` on `SOLANA` takes the wallet from `wallets[]`, so a
  SIWS login no longer answers "No wallet connected". An external wallet has
  `/tx/build` compile the transfer, signs it with `signSolanaTransaction` (the
  Wallet Standard chain id from the app's network) and `/tx/submit` broadcasts
  it with the same `idempotencyKey`; a platform-managed one keeps the single
  call. Balances and assets load for a session whose only wallet is on Solana.
  `/tx/build` and `/tx/submit` answer a Solana branch, so `TxBuildContent` is
  the Stellar member of the regenerated union.
- **`sendPayment` on `POLYGON`** takes the user's Polygon wallet from
  `wallets[]` and sends through `/tx/build-sign-submit`: a `PENDING` answer is
  confirmed through `/tx/status` by its `0x` hash, and a co-signed wallet goes
  through the device's vote. An ERC-20 travels as `mint`, as in the published
  type. An external Polygon wallet is refused locally. The **Send** modal sends
  on Polygon in base units (18 decimals for POL, the token's own otherwise)
  and links Polygonscan.
- **`@pollar/solana-wallet-standard-adapter`** is published for the first time,
  on the SDK's version line.
- **The login modal shows a wallet adapter only when the app serves its
  chain** (`listWalletAdapters()` reports each adapter's `chain`), so a Phantom
  login never leaves a user on an app without Solana.

### Ramps and wallet modals (`@pollar/core`, `@pollar/react`)

- **The ramp widget follows the settlement chain.** The status step reads
  `txHash` and `chain` from the ramp transaction (falling back to
  `stellarTxHash`) and links Stellar Expert, Polygonscan or the Solana
  explorer, testnet-aware. When the transaction reports `fundsInTransit` (the
  user's money waits in their own wallet between two steps of a route), the
  widget says so and offers **Retry now**, which calls the new
  `retryRampTransaction()` (`POST /ramps/transaction/{txId}/retry`). The
  template keeps `stellarTxHash` and adds optional props.
- **A Stereum off-ramp from a wallet the user brought on Stellar** asks it for
  the `cctp_approve` and `cctp_burn` signatures, one prompt at a time: the burn
  the server asks for in the approve's answer, and a pending signature the
  transaction view carries after a reload.
- **Send** takes an optional Stellar memo with its type (text, checked against
  the 28-byte limit, or id, checked against uint64); `SendMemoType` is exported
  for custom templates. The destination placeholder follows the selected
  chain.
- **One modal footer** in every modal, web and native: "Protected by" with the
  Pollar wordmark for the theme and the version, centered, with its own
  spacing. The transaction status view shows the Pollar mark for the theme.

### Tests

- `smoke-cosign.cjs` (73 checks): the device key, the stamp, the Stellar hash
  recomputation, `verify` on Stellar, Solana and account requests, the
  `'auto'`, `'prompt'` and manual flows, the setup recognizer, `approve`
  refusing a mismatch, `inspectQuorum` and `revokeDevice`.
- `smoke-cosign-modal.cjs`: both prompts verify once and enable Approve while
  the pending list refreshes. Both run in `npm run test:smoke`.
- Core unit tests (`npm run test:unit`, which CI runs before the smoke tests):
  `cosign-evm.test.ts` (Polygon decoding and call recognition),
  `cosign-solana.test.ts` (the CCTP burn reader) and `cosign-groups.test.ts`
  (approval groups).

## 0.11.4

> `@pollar/core`, `@pollar/react` and `@pollar/react-native`, all three on the
> same version from this release on. `@pollar/core` and `@pollar/react` had
> candidates `0.11.4-rc.1` to `0.11.4-rc.4` on the `next` tag; this is
> `@pollar/react-native`'s first release since `0.1.1`.
>
> Five pieces of work. The platform now creates an end-user's Stellar account
> in the background instead of inside `POST /auth/login`, so a login returns as
> soon as the wallet exists rather than waiting on the network. This release is
> the SDK half of that: the wallet reports where its on-chain account stands,
> the client watches it until the account lands, and the React modals say so
> rather than letting the first payment fail as an opaque network error.
> Alongside it, two things that were logging people out: a DPoP proof the server
> rejected over clock skew is now re-signed instead of tearing the session down,
> and every request carries `x-pollar-sdk` so a stale SDK is visible from the
> dashboard.
>
> Second, KYC by ramp corridor: a ramp quote reports the first requirement step a
> route still needs (`requirementsRequired`) instead of quoting it, and the
> SDK can complete every step type the platform serves - KYC, forms, SEGIP
> registry checks and provider registration - from the ramp widget or from an
> app's own KYC flow.
>
> Third, the Send, Swap, Receive, Sessions and Wallet balance modals follow the
> new design, and the SDK is licensed under Apache-2.0 from this release on.
>
> Fourth, **Cards**: an app that enables a card provider offers its users a card
> funded from their wallet, through `<CardModal>` (web and React Native) or the
> card methods on `PollarClient`. The card number is decrypted on the device,
> never on a Pollar server.
>
> Fifth, **wallets created on demand**: for an app whose dashboard creates
> wallets on demand (or never), a session without a wallet is a signed-in
> session, and `createWallet()` creates it when the app decides.
>
> No change is needed in an app that uses the built-in components. Behaviour
> changes in the KYC endpoints and new required template props affect apps that
> drive the KYC endpoints or the templates themselves - see
> [UPGRADE.md](./UPGRADE.md).

### `@pollar/core`

- **New: `onWalletStateChange(cb)`.** Fires when the platform-managed Stellar
  wallet's on-chain account changes state (`CREATING` → `READY`, or `FAILED`).
  Replays the current value on subscribe, the same contract as
  `onAuthStateChange`, so a late subscriber never waits for a transition that
  already happened; an early one (subscribed before the session was restored)
  hears its first value when the restore lands. A value another tab found and
  persisted reaches this tab's subscribers too, once. This is what a
  "preparing your account" state should be driven by.
- **New: `wallet.provisioning`** on `getWallet()` / `getWallets()` and on the
  persisted session — `'READY' | 'CREATING' | 'FAILED'`. Only the ACCOUNT is
  described: trustlines are added incrementally over an app's life, so a wallet
  does not leave `READY` because a token was enabled yesterday (per-asset state
  is `getAssets()`). Absent on sessions minted before this release.
- **New: `refreshWalletState()`** for a host that knows better than a timer (a
  screen the user just opened, a pull to refresh). Returns the current
  provisioning value, or `null` when there is no session or the server could not
  answer. Never throws.
- **New: `isWalletNotReady(errorOrOutcome)` and `WALLET_NOT_READY_CODE`.** While
  the account is off the ledger the server refuses on-chain operations with
  `SDK_WALLET_NOT_READY` (409) instead of letting each one fail as
  `op_no_source_account`. The helper accepts either a thrown `PollarApiError` or
  a returned transaction outcome, since the tx methods report failures as a
  value. The right response is to wait for `onWalletStateChange`, not to retry.
- **New: `config.loginTimeoutMs` (default 45s).** `POST /auth/login` used the
  10s `requestTimeoutMs` that protects every other request, and that is the one
  call where a login does real server-side work. Under network congestion it ran
  past a minute, so the client aborted while the server kept going and finished
  the login with nobody left to receive the tokens. It is a backstop, not a fix:
  an app on the asynchronous path returns in a couple of seconds.
- The client polls `GET /v2/wallet/state` while a wallet is `CREATING` — 1s, 2s,
  3s … to a 10s ceiling, at most 12 checks. It stops on `READY` or `FAILED`, on
  logout and on `destroy()`. Giving up is safe: the next login or session resume
  re-enqueues a creation that never landed.
- **Fix: a DPoP proof the server rejects over clock skew no longer logs the user
  out.** A 401 carrying `iat-skew` on `/auth/refresh` fell through to the
  "refresh token is dead" branch and cleared the session - even though
  `onResponse` had just learned the correct offset from that same response's
  `Date` header. Both the refresh and the resource branch now route it through
  the retry the nonce challenge already used: the server rejects these proofs
  before the handler runs, so nothing was processed and any method retries
  safely. On a resource request it also stops spending a pointless
  `/auth/refresh` on a proof the client can simply re-sign.
- The learned clock offset is persisted next to the DPoP nonce
  (`pollar:<hash>:dpopClockOffset`), so only a genuine cold start pays one
  rejected proof before the offset is known. Like the nonce, it survives
  `logout()` - it describes the server's clock, not the session, and grants
  nothing on its own. A value further out than a day is treated as corrupt and
  ignored.
- **New request header: `x-pollar-sdk`,** sent on every call as
  `core/<version> <web|rn|node>`. sdk-api records it per application so a stale
  SDK shows up in the dashboard without anyone having to ask its developer. It
  is derived from `POLLAR_CORE_VERSION`, which is `'dev'` on an unbundled build
  and dropped server-side rather than written as a junk row. **This needs an
  sdk-api that lists `x-pollar-sdk` in its CORS `allowHeaders`** - an unlisted
  request header fails the preflight, which would take down every browser app
  at once. The deployed sdk-api allows it as of this release.
- **Fix: the provisioning watch is armed on every path that restores a session.**
  Only the `/auth/session/resume` path started it, and two restore branches never
  reach that call: a cross-tab token rotation of an already-verified session, and
  a restored session whose access token is already expired (which refreshes
  inline and returns). A wallet restored mid-creation on either one stayed
  `CREATING` for the life of the client, with nothing left to unblock the UI. The
  optimistic branch arms it too, so a `_resume` that fails on a flaky network and
  backs off for 30s no longer takes the watch down with it. Starting the watch is
  idempotent per session, so the restore and the resume behind it cost one
  schedule between them rather than resetting the 1s backoff twice.
- **Fix: a `/wallet/state` answer that lost a race no longer regresses the
  wallet.** The watch polls on its own schedule while `refreshWalletState()` is
  public, so two checks can be in flight and resolve out of order; the older one
  walked `READY` (and `existsOnStellar`) back to `CREATING`, telling the app to
  keep waiting for an account that had already landed. Checks now carry a
  monotonic id and only the newest one applies. The session generation cannot
  stand in for this: a resume-driven `FAILED -> CREATING -> READY` recovery is
  legitimate within one generation. `refreshWalletState()` answers with what the
  wallet reports now rather than with the response it just discarded.
- **Fix: a provisioning value outside `READY | CREATING | FAILED` is ignored
  instead of persisted.** `isValidSession` rejects an unknown value on restore,
  so persisting one cost the user their whole session on the next reload over a
  field they never asked about. The check the restore already ran is now the
  single validator both paths share.
- **Fix: one `onWalletStateChange` subscriber that throws no longer silences the
  others.** The dispatch loop stopped at the first throw, and the replay inside
  `onWalletStateChange` was outside any guard - a throwing callback took the
  unsubscribe handle down with it and stayed registered. Each callback is
  isolated and its failure logged, the same as `onStorageDegrade`.
- **`BuildOutcome` carries `code` and `message`,** matching `SignOutcome`.
  `isWalletNotReady()` is documented to accept a returned outcome, but `buildTx()`
  reduced a failure to `{ status: 'error', details }`, so a `/tx/build` 409 with
  `SDK_WALLET_NOT_READY` answered `false` for the one failure the helper exists to
  name. The external-wallet branch of `buildAndSignAndSubmitTx()` propagates it
  across the boundary too. Additive: the fields are optional.

### `@pollar/react`

- **Fix: a wallet that finishes provisioning now reaches the UI.** Two guards
  were swallowing the transition, and either one alone was enough to freeze
  every screen built on it: `sessionsEqual` compared tokens and the wallet
  address but not `provisioning`, so the auth-state emission was discarded as a
  no-op; and the context memo recomputes on a fixed dependency list, which the
  new field was not in. Both are covered by a regression check now (block 6 of
  `smoke-react.cjs`).
- The **Send** modal refuses to build a payment while the account is off the
  ledger and says why, instead of letting the server's `SDK_WALLET_NOT_READY`
  surface as a failed transaction. Kept separate from the existing
  "network has no transfer path" message: collapsing them would tell someone
  waiting on a brand-new wallet that Stellar does not support sending.
- The **Receive** modal warns while the account is being created. The address is
  valid and worth copying either way, but a payment sent to it right now is
  rejected by the network - this is the one place the window can cost a user a
  failed transfer from a third party.
- The **wallet button** shows the same reason as a banner in its dropdown.
- `walletNotReadyReason(wallet, chain)` is exported so a custom template phrases
  the wait the same way the built-in ones do. Only STELLAR is gated, and only on
  the ACCOUNT - a missing trustline never blocks the UI.
- `SendModalTemplateProps`, `ReceiveModalTemplateProps` and
  `WalletButtonTemplateProps` each gain an OPTIONAL `notReadyReason`, so a
  custom template written before this keeps compiling untouched.
- **The ramp widget no longer tells a user to verify an identity they already
  verified.** Some providers gate a payment method on their own setup, finished
  after — and separately from — the user's verification. The widget had one
  link-less state and one sentence for it ("complete verification with the
  provider"), which in that situation asks for something that cannot help: the
  documents are all in, and reopening the flow changes nothing. The ramp
  responses now carry `onboardingStatus` (`'kyc' | 'endorsement' |
'awaiting_provider'`), and on `awaiting_provider` the widget says the account
  is still being set up and that there is nothing left to do. It also stops
  polling the KYC-status endpoint in that state, which describes a different
  provider's checks and could never answer for this one.
- `RampWidgetTemplateProps` gains an OPTIONAL `onboardingStatus`. A custom
  template written before this keeps compiling and keeps the old wording.
- **Three ramp failures get a sentence instead of a raw code.** The widget falls
  back to printing the error code when it has no phrase for one, so a user whose
  wallet was a cent short read
  `SDK_RAMPS_INSUFFICIENT_BALANCE:stereum:insufficient_usdc (needs 1.88 USDC,
wallet holds 1.8773182)`. Now worded like the anchor and Bridge failures beside
  them: `SDK_RAMPS_INSUFFICIENT_BALANCE` (the wallet cannot cover the amount,
  caught before anything is submitted), `SDK_RAMPS_ONCHAIN_SUBMIT_FAILED` (the
  network rejected the transaction and nothing was sent, so the balance is
  untouched - almost always no XLM for the fee on a wallet the app does not
  sponsor) and `SDK_RAMPS_ETHERFUSE_ERROR` (an upstream provider failure).
- **Fix: the not-ready banner follows the chain the wallet button shows.** The
  button renders the address of the app's first configured chain, but the notice
  beside it was pinned to Stellar - so a Solana-first app captioned a working
  Solana address with the wait on its user's separate Stellar wallet. It reads
  `primaryChain` from `useChains()` now. `walletNotReadyReason(wallet, chain)`
  treats an unknown chain (`null`, which is what `/config` leaves on every cold
  start) as no reason to block, for the same reason: guessing Stellar there is
  the same wrong answer, just earlier.

### KYC by ramp corridor

A ramp corridor (provider, country, direction) can require ordered steps before
it is quoted: every step is required, in order, and each step accepts any of its
equivalent options. Step types are `KYC`, `FORM`, `REGISTRY_CHECK` (SEGIP,
through Stereum) and `PROVIDER_REGISTRATION` (Stereum `customers/create`). An
app's own KYC, configured in the dashboard, uses the same model. This needs an
sdk-api that serves `/v2/requirements` (pollar-platform DEV-24).

#### `@pollar/core`

- **The v2 ramp quote types `requirementsRequired` and `unavailable`.** A route
  whose corridor has a step the user has not completed is not quoted: it comes
  back in `requirementsRequired` with the first pending step (`position`,
  `completed` of `total`, `type`, `optionId`, `corridorId`, `status`,
  `reviewReason`). `unavailable` lists the providers that serve the route but
  failed to quote it just now, with the error code. Both are typed on the
  response; `RampQuoteRequirement` is the step type.
- **New requirement endpoints**, on the client and as standalone functions:
  `getAppRequirements()` (`GET /requirements`, the app's own steps and the first
  pending one), `getRequirementForm(formId)` / `submitRequirementForm(formId,
answers)`, `getRegistryCheck(optionId)` / `submitRegistryCheck(optionId,
edit)` and `getProviderRegistration(corridorId)` /
  `submitProviderRegistration(corridorId)`. Types: `AppRequirements`,
  `RequirementForm`, `RequirementFormAnswers`, `RequirementFormSubmitted`,
  `RegistryCheck`, `RegistryCheckEdit`, `ProviderRegistration` and their
  `...Submitted` results.
- **Corridor-scoped KYC.** `getKycStatus(providerId?, corridorId?)`,
  `getKycProviders(country, corridorId?)`, `resolveKyc(providerId, level?,
country?, corridorId?, idempotencyKey?)` and the poll options take a
  `corridorId`. A status read by corridor answers for the corridor's KYC step,
  whichever option the user passed. `/kyc/status` with neither id answers for
  the app's own steps and names the `pendingStep`.
- **Typed KYC errors.** `getKycStatus`, `getKycProviders` and `startKyc` throw a
  `PollarApiError` carrying the backend code (`SDK_KYC_UNDER_REVIEW`,
  `SDK_KYC_ALREADY_APPROVED`, ...) instead of a plain `Error`. The message is
  still the code, so code that reads `err.message` keeps working.
- **`KycStatus` gains `'expired'`**, and a status read carries `decisionStatus`
  (`KycDecisionStatus`: `pending | manual_review | approved | rejected |
expired`) and `reviewReason`, which say why a `pending` is pending.
- **New: `pollKycDecision(providerId, opts?)`** polls until the decision
  settles and returns the whole read: approved, rejected, expired, held for
  manual review, or vendor-approved and still being recorded.
- **Behaviour change: `pollKycStatus()` returns when the decision settles, not
  only on `approved` or `rejected`.** It is now `pollKycDecision()` reduced to a
  status, so a session held for manual review returns `'pending'` and an expired
  one returns `'expired'`, where it used to keep polling until the timeout.
- `resolveKyc()` treats `SDK_KYC_ALREADY_APPROVED` as approved and forwards an
  `idempotencyKey`, so a retry after a vendor failure reuses the session it
  already created instead of billing a second one.
- `POST /kyc/start` gets a 30 s budget. Creating a session waits on the KYC
  vendor, which can take longer than the 10 s request default; the client then
  dropped a start the server finished, and the user's retry raced it. Every
  other request keeps 10 s.
- The same 30 s budget covers the other calls that wait on a vendor or a
  provider: `submitRegistryCheck` (SEGIP), `submitProviderRegistration`
  (`customers/create`) and the on-ramp and off-ramp starts, which re-quote and
  confirm the order at the provider.

#### `@pollar/react`

- **The ramp route list shows routes locked by a requirement step,** with a
  Verify action, instead of dropping them. A country whose only route needs KYC
  no longer reads as "No ramp providers available".
- **Each step type opens its own modal** from the locked route or from a
  start-gate 409: `KYC` opens `<KycModal>` on the option the step names, `FORM`
  opens `<RequirementFormModal>` (prefilled with the user's previous answers,
  per-field errors from `KYC_FORM_INVALID_ANSWERS`, labels in the device
  language, es or en), `REGISTRY_CHECK` opens `<RegistryCheckModal>` (the
  verified identity prefilled; only the surname split and the CI complement are
  editable) and `PROVIDER_REGISTRATION` opens `<ProviderRegistrationModal>`
  (what the provider receives, registered on the user's consent). The three new
  modals are exported for apps that build their own route list.
- **After a step is completed the widget quotes again** for the same amount,
  direction, country and collected fields, and returns to the route list with a
  notice. It no longer retries the quote it held before the step: that quote can
  expire or change price while the user verifies, so an order only starts on a
  quote the user has seen.
- **A provider that serves the route but is down is named as down.** When no
  quote comes back and the provider is listed in `unavailable`, the widget says
  it is temporarily unavailable instead of "No ramp providers available for
  <country> yet".
- **`openKycModal()` without a provider or corridor walks the app's own steps**
  (`AppKycFlow`): it shows only the pending step, reads the steps again after
  each one, and calls `onApproved` once all are complete. An app without steps
  keeps the previous behaviour: the modal lists its enabled options.
  `openKycModal()` and `<KycModal>` also take `corridorId` and `providerId`;
  with `providerId` the modal starts that option directly.
- **`<KycModal>` says what happened instead of a generic error:** not
  configured, vendor down (retry reuses the idempotency key), session expired
  (Start again, with a fresh key), option gone, held for manual review (with the
  reason; `DUPLICATE_DOCUMENT` has its own message), vendor-approved and still
  being recorded, and rejected. A second start while one is in flight is
  ignored. The hosted iframe and redirect layout is responsive and offers to
  open the verification in a new tab.
- `KycModalTemplateProps` gains optional `reviewReason`, `processing`, `error`
  and `onStartAgain`.
- Fix: the requirement form and the app KYC flow no longer stay loading in
  development, where React mounts components twice.
- **`<RegistryCheckModal>` names the fields SEGIP did not confirm** and outlines
  them in the error color until the next try, so the user corrects those and
  tries again. An `SDK_KYC_ALREADY_APPROVED` answer counts as the approval.
- **A registration the provider refused for bad data reopens the form that holds
  it.** When `KYC_REGISTRATION_MISSING_DATA` comes with the keys the provider
  cannot use (`invalid`) and the forms that hold them (`forms`),
  `<ProviderRegistrationModal>` says which details to correct, offers "Review my
  details", opens that form and sends the registration again once it is saved.
  A server that only sends `missing` keeps the previous behaviour.
- **Form fields are checked before sending** - pattern, length and range, with
  the rules sdk-api applies on submit (which still decides). A field is checked
  when the user leaves it and rechecked on each keystroke while it shows an
  error.
- The KYC, form, registry, registration and ramp modals show the "Protected by
  Pollar" footer like the other modals.

#### `@pollar/react-native`

- **Joins the SDK version line:** `0.1.1` -> `0.11.4`, published with core and
  react, with `@pollar/core@^0.11.4` as its only link to core (a peer).
- The SEGIP field outline, the form reopened after a refused registration and
  the field checks before sending work the same as on the web.
- A hosted `KycModal` (opens the vendor in the browser and checks on return) and
  a real `RampWidget` with the same requirement gate as the web one: locked
  routes, the step modals (`RequirementFormModal`, `RegistryCheckModal`,
  `ProviderRegistrationModal`, exported) and the re-quote after a step. In
  `0.1.1` both were previews that simulated the result.
- `openKycModal()` without a corridor walks the app's own KYC steps.

### Cards

An app enables card providers in its dashboard; each provider can require the
same ordered steps as a ramp corridor (`KYC`, `FORM`, `PROVIDER_REGISTRATION`)
before the user signs up. The card is funded from the user's Stellar wallet.
This needs an sdk-api that serves `/v2/cards` (pollar-platform DEV-106).

#### `@pollar/core`

- **New card methods on `PollarClient`** (the endpoints behind them are also
  exported as standalone functions): `getCardProviders()`, `getCardRequirements()`,
  `getCardProviderRegistration()` / `submitCardProviderRegistration()`,
  `getCardHolder()`, `createCardHolder()`, `submitCardKyc()`,
  `getCardOccupations()`, `getCards()`, `issueCard()`, `getCardBalance()`,
  `getCardTransactions()`, `getCardDepositAddresses()`, `fundCard()`,
  `getCardFunding()`, `listCardFundings()` and `revealCardSecrets()`. Types:
  `CardProvider` (with `cardLabel`, the name the app gives its card),
  `CardHolder`, `CardInfo`, `CardBalance`, `CardFunding`, `CardSecrets` and the
  status unions.
- **`revealCardSecrets(cardId)` decrypts the card number and CVC on the
  device.** The device makes a one-shot key, wraps it with the provider's public
  key, and opens what the provider encrypted with it; the server only relays
  ciphertext. It runs on WebCrypto where the runtime has it and in plain
  JavaScript on React Native. Show the result and drop it: never store or log it.
- `fundCard({ amount })` moves the amount from the wallet to the card; each
  funding reports its step until the provider credits it.
- `CardProviderRegistration.status` includes `'incomplete'`: the provider has
  the user but not their KYC.
- New dependency: `@noble/ciphers` (AES-GCM for the card secrets where WebCrypto
  is missing).

#### `@pollar/react` and `@pollar/react-native`

- **New: `<CardModal>`, opened with `openCardModal()` from `usePollar()`.** It
  walks the user through the provider's steps, the provider's own KYC form with
  its terms, issuing, and then the card itself: the card face with the app's
  logo and card label, the balance, the movements, funding from the wallet and
  revealing the number.
- A funding in flight shows a spinner, its step (of 4) and what it waits on,
  re-reads every 5 s, and refreshes the balance once the funding is credited.
  The user can close the modal meanwhile.
- A holder who still owes the platform's steps gets those steps, not the
  provider's form, and the modal waits for the holder, the requirements and an
  approved holder's card before it shows a stage, so it never flashes the wrong
  one or renders blank.
- The provider being down, a connection the provider does not accept, and an
  email already registered with the provider through another app each get their
  own sentence (`SDK_CARDS_PROVIDER_ERROR`, `SDK_CARDS_IP_NOT_SUPPORTED`,
  `SDK_CARDS_PROVIDER_USER_TAKEN`).

### Wallets created on demand

For an app whose dashboard creates wallets on demand, or never. Apps that create
the wallet at login (the default) see no change. This needs an sdk-api that
serves `POST /v2/wallet/provision`.

#### `@pollar/core`

- **A session without a wallet restores as signed in.** `WalletProvisioning`
  gains `'NONE'`, and being signed in follows the session, not the wallet
  address. An interactive wallet adapter no longer auto-logs in over an existing
  session.
- **New: `hasWallet()` and `createWallet()`.** `hasWallet()` counts a wallet on
  any chain (a Solana login has no Stellar wallet). `createWallet()` calls
  `POST /wallet/provision`, is idempotent, and updates the session and notifies
  subscribers the way a login does. It throws
  `SDK_WALLET_PROVISIONING_DISABLED` for an app that creates no wallets and
  `SDK_WALLET_PROVISIONING_UNSUPPORTED` for a user who signed in with their own
  wallet or a passkey.
- **New: `WALLET_REQUIRED_CODE` and `isWalletRequired()`,** the pair to
  `isWalletNotReady()`. A signing call made without a wallet returns
  `SDK_WALLET_REQUIRED` locally instead of sending an empty address.

#### `@pollar/react` and `@pollar/react-native`

- `usePollar()` exposes `hasWallet` and `createWallet`.
- Signed in without a wallet, `<WalletButton>` shows the account menu: Create
  wallet for an app that creates wallets on demand, and "Signed in" for one that
  creates none. It reads `application.walletProvisioning` from the app config,
  which older servers omit.

### Session end

- **The modals that act on the session close when it ends** - logout, a revoked
  or rejected session, or a logout in another tab - so none keeps the previous
  user's data on screen. The login modal stays, and a network failure does not
  count as an end, since core keeps the session then. `<CardModal>` also starts
  over when the wallet changes. Web and React Native.

### Wallet modals redesign (`@pollar/react`)

- **Send**: new layout, an asset selector, Max from the available balance, a
  Paste action for the destination, and a submit button that stays disabled
  until the amount is positive and within the available balance.
- **Swap**: redesigned asset selection, balance-aware Max and a button that
  reverses the direction. A buy token the app has not enabled can still be added
  by code and issuer.
- **Receive**: a framed QR with the Pollar mark, a network badge and the address
  with its copy action. The not-ready notice from the provisioning work sits
  between the QR and the address.
- **Wallet balance**: refreshed rows that use the asset metadata (name) the app
  enabled, with the issuer and its copy action, and the wallet address with its
  copy action above the list.
- **Sessions**: the current device is shown apart from the others, and a
  failed sign-out of another device shows an error instead of nothing.
- Send, Receive and Wallet balance keep the network picker at the top: it
  renders when the app has two or more chains, so a single-chain app shows none.
- Fix: a session's device label is split without a regex that backtracks
  polynomially on a long run of spaces (CodeQL `js/polynomial-redos`); the label
  comes from the API.
- **Template props.** Apps that mount the templates themselves must pass the
  new handlers: `SendModalTemplateProps.onMax` and `onPaste`,
  `SwapModalTemplateProps.onReverse` and `onMax`,
  `SessionsModalTemplateProps.revokeError`, and
  `RampWidgetTemplateProps.kycRequired` (the locked routes) and
  `onVerifyRoute`. `chains` and `onSelectChain` become optional on the Send,
  Receive and Wallet balance templates (pass both to show the picker), as does
  `walletAddress` on Send, which no longer shows the sender address.
  `WalletBalanceModalTemplateProps` gains an optional `assetMetadata`.

### License and packaging

- **The SDK is licensed under Apache-2.0** from this release on. Versions
  already on npm stay MIT; a license applies from the release that carries it.
  Every package now ships its own `LICENSE` and `NOTICE` in the tarball (`NOTICE`
  is added to `files`, since npm does not include it on its own).
- The core and react package descriptions say what the SDK covers today:
  authentication and transactions for Stellar and Solana.

### Skills

- `skills/pollar-wallet-auth/ramps.md` documents fiat ramps end to end, written
  from the endpoints, the generated schema and the RampWidget, and the skill's
  description now triggers on moving money between fiat and Stellar. It also
  covers the quote's requirement steps and `unavailable` list.

### Tests and CI

- `smoke-kyc.cjs`, `smoke-kyc-modal.cjs`, `smoke-ramp-kyc.cjs` and
  `smoke-rn-kyc.cjs` cover the KYC and requirement work above (corridor
  forwarding, typed errors, settled polling, the modal states, every step type
  opening its own modal and re-quoting once, and the React Native widgets), and
  run in `npm run test:smoke`.
- `smoke-card-secrets.cjs` (both card secret engines, against Node's own RSA and
  AES-GCM playing the provider),
  `smoke-card-stage.cjs` (which stage the card modal shows),
  `smoke-registration-fix.cjs` (the form reopened after a refused
  registration), `smoke-form-fields.cjs` (the field checks) and
  `smoke-wallet-less.cjs` (sessions without a wallet, `createWallet()`, a
  restored Solana session) run in `npm run test:smoke`.
- `smoke-client.cjs` gains two provisioning blocks: a wallet restored mid-
  creation is polled until its account lands (replay on subscribe, `READY`
  reaching `getWallet()` and `existsOnStellar`, polling stopping there), and a
  value that arrived with the SESSION rather than through the poll - a sibling
  tab's `READY` adopted via the `storage` event, and what a cold-start restore
  finds for a subscriber that came before `ready()` - reaches a subscriber
  exactly once, never repeated by the poll or the resume behind it.
  `smoke-react.cjs` block 6 is the regression check for the two guards that were
  swallowing the transition before it reached the UI; it is what caught the
  second one.
- Block 12 of `smoke-client.cjs` and block 7 of `smoke-react.cjs` are the
  regression net for the fixes above, one sub-block per failure: the expired-token
  restore, the out-of-order check, the unknown provisioning value (whose last
  assertion is that the row still restores - what persisting it would have cost),
  the throwing subscriber, the build outcome that lost its code, and the banner
  captioning the wrong chain. Each was confirmed to fail with its fix reverted,
  so none of them is a test that passes either way.
- **New workflow `skills-contract.yml`.** `skills/pollar-wallet-auth/` is a
  contract with a third-party repo: `stellar/stellar-dev-skill` publishes this
  repo's raw `main` URL as the value a developer copies to install the skill, so
  moving or renaming the directory serves them a 404 with nobody here being told.
  The workflow fails a PR that moves it, and fails one that moves the `SKILL.md`
  siblings, whose relative links resolve against that same URL.
- `skills-changed.yml` diffs the whole push (`github.event.before` ->
  `github.sha`) rather than `HEAD^..HEAD`, which reported nothing when a
  multi-commit push touched `skills/` in any commit but the last. The liveness of
  the published mirror is Uptime Kuma's job now, not a cron in this repo.

**Upgrading:** nothing is required for an app that uses the built-in
components. For wallet provisioning, the login response carries the same fields
it always did, and `existsOnStellar` keeps the value it always had on a first
login (`false`, since it is read before the account is created). What changes
for an un-updated client is timing: a payment attempted in the first seconds
after signup now returns `SDK_WALLET_NOT_READY` instead of succeeding. An app
that calls `pollKycStatus()` itself or mounts the Send, Swap, Sessions or ramp
templates itself should read [UPGRADE.md](./UPGRADE.md).

## `@pollar/react-native` 0.1.1

> First release. React Native bindings for Pollar, versioned on their own track. Requires
> `@pollar/core@^0.11.3`, `react >= 18` and `react-native >= 0.72`.

- `PollarProvider` and `usePollar()`: session state, `login` / `logout`, `buildTx` and
  `signAndSubmitTx` (returning core's `BuildOutcome` / `SubmitOutcome`), wallet balance,
  transaction history, network, and entry points for the login, transaction, KYC, ramp, tx
  history and wallet balance modals, which the provider mounts itself.
- `<WalletButton>`, `<KycModal>`, `<KycStatus>`, `<RampWidget>`, `<RouteDisplay>`,
  `<WalletBalanceModal>`, plus a template component for each, styled with `StyleSheet`.
- `createPollarAdapterHook(key)` over the `PollarAdapter` contract.
- The provider tears its client down on unmount and builds a single client under StrictMode.
- Storage, the OAuth opener and the app-state visibility provider come from `@pollar/core`
  (`storage`, `openAuthUrl` + `oauthRedirectUri`, `visibilityProvider`); the README covers the
  Expo and bare React Native setup, including the required polyfills.

## 0.11.3

> Patch release. Headlines: **sessions no longer die on reload when the DPoP
> keypair fails to persist** (thumbprint-mismatch logout loop), **`PollarProvider`
> no longer leaves a second `PollarClient` running under React StrictMode** (the
> trigger behind "session cleared ~700ms after login" in development), and the
> **Smart Wallet passkey ceremony is now installed however the client reaches
> `PollarProvider`**, so a consumer-built `PollarClient` no longer silently
> loses passkey login. The release also carries the **ramp-widget work** that
> landed before the cut: server-normalized deposit instructions, a KYC gate,
> pre-submit amount limits, navigable flow steps, per-field placeholders and
> hints, and Branding-configurable modal chrome. Additive on top of 0.11.2 for
> typical integrations; the exceptions are two type-level changes for custom
> templates, called out inline below (the normalized deposit-instructions
> shape, and a dead wallet-button template prop).

### `@pollar/core`

- **Fix: a superseded `logout()` no longer disconnects the wallet adapter.**
  The adapter disconnect ran before the logout's generation guard, and
  registered adapters are per-type singletons — so when a new external-wallet
  login landed while the logout awaited the server, the "old" adapter
  reference could be the very instance the new session was now using, and
  disconnecting it cut that session's provider connection (external signing
  broken until reconnect). The disconnect now sits behind the guard, with a
  second generation re-check after its own await. Accepted residual: a
  disconnect already in flight cannot be cancelled; if a login completes
  during that exact await the provider connection can still be cut, though
  the session and its keypair survive.
- The same-document sibling registry now registers only on client runtimes
  (browser / RN), matching the deregistration in `destroy()`. The old
  unconditional registration leaked one entry (plus its notify closure) per
  server-side client — those never deregister — and fired the "multiple live
  clients" warning on servers, where one client per request is the normal
  pattern and nothing is actually shared.
- `tests/smoke-resume.cjs` grows to 44 checks (block 14): a superseded logout
  leaves the adapter connected (0 disconnect calls) while an owned external
  logout disconnects exactly once.
- **Fix: `logout()` no longer destroys a session created while it runs.**
  `logout()` awaits a network call and an adapter disconnect, and consumers
  routinely do not await it (`@pollar/react` fires it from the login modal and
  the wallet button, then offers the login UI). A complete new login could land
  inside that window - the abort below only cancels a login already running -
  and the teardown then ran against whatever state existed when the awaits
  resolved: it wiped the new session and rotated away the key that session had
  just been bound to. The whole teardown is now guarded on the session
  generation snapshotted at the top of `logout()`.
- **Fix: `logout()` rotates the DPoP keypair only when it still owns the
  session row.** The keypair record (`pollar-keys/<apiKeyHash>`) is shared by
  every document on the origin and is MORE shared than the session row, which
  was already ownership-gated. A client whose session had been superseded still
  destroyed the key the current row's session was bound to, leaving that session
  in storage pointing at a `cnf.jkt` that no longer existed locally - cleared on
  its next restore with its refresh token still valid.
- **Fix: a logout propagates to sibling clients in the SAME document.** Browsers
  deliver `storage` events only to OTHER documents, so two instances side by
  side were the blind spot: after one logged out, the other kept its session and
  re-persisted the row on its next write. The live-client registry now carries
  the instances (not just a count) and the clear is announced in-process,
  mirroring what the cross-document handler does.
- **Change: the last server-issued `DPoP-Nonce` is persisted**
  (`pollar:<apiKeyHash>:dpopNonce`) and restored at startup. The server requires
  a nonce on every proof, so without it the first authenticated request of every
  page load was a guaranteed 401 `use_dpop_nonce` challenge plus a retry. sdk-api
  nonces verify for days (24h active + a 3-day rotation overlap), carry no user
  identity and grant nothing on their own, so the value survives page loads and
  session teardowns; a stale one costs exactly what having none costs.
- **Fix: `logout()` cancels a login still in flight.** It never aborted
  `_loginController` (only `cancelLogin()` and `destroy()` did), so a
  `/auth/login` response landing after the logout re-ran the session store and
  resurrected the session — the user pressed logout and ended up logged in,
  and (because logout rotates the keypair) that resurrected session was bound
  to a destroyed key, guaranteed to 401 on first use. The flow deps already
  no-op on an aborted signal, so aborting at the top of `logout()` closes it.
- **Fix: the persisted `dpopJkt` records the key the server actually bound.**
  It was computed with `getThumbprint()` at store time; if the key rotated
  between the login's bind and its store (e.g. the logout race above, or a
  cross-tab rotation mid-login), the field vouched for a key the server never
  saw and the restore-time binding check waved through a session guaranteed to 401. `authenticate()` now computes the thumbprint of the exact `dpopJwk` it
  sent to `/auth/login` and threads it into `storeSession` (internal
  `FlowDeps` signature only); the store-time read remains as fallback for the
  refresh path.
- **Fix: `init()` no longer early-returns into a half-built key manager.**
  `_doInit` assigns the keypair and only then awaits the JWK export +
  thumbprint; a caller landing in that window returned immediately and
  `getThumbprint()` threw "initialization failed" while init was mid-flight —
  silently omitting `dpopJkt` and disabling the binding check. Both managers
  now require all three fields (`keyPair`/`privateKey`, `publicJwk`,
  `thumbprint`) before the fast path, so such callers join the in-flight init.
- Corrected the `_clearSession` nonce comment: sdk-api DPoP nonces verify for
  days (24h active + 3-day rotation overlap), not "short-lived" — not
  persisting the nonce across page loads is a simplicity trade-off, and
  persisting it is a possible future latency win (would skip the cold-start
  `use_dpop_nonce` challenge).
- `tests/smoke-resume.cjs` grew to 27 checks: logout-cancels-login (no
  resurrection), `dpopJkt === cnf.jkt` even when the store-time key lies
  (simulated mid-login rotation), and `getThumbprint()` during the init
  window resolving instead of throwing.
- **Fix: a session no longer dies on the first reload when the DPoP keypair
  fails to persist (`SDK_AUTH_DPOP_INVALID` / `thumbprint-mismatch`).** When
  IndexedDB couldn't durably store the keypair (blocked, evicted, private
  mode), the failure was swallowed: login worked against the in-memory key, but
  the next page load generated a fresh keypair, every `/auth/session/resume`
  401'd with `thumbprint-mismatch`, and `_clearSession()` then also destroyed
  the (new, valid) keypair — logging the user out with no diagnostic. Four
  changes, none touching the public API:
  - The persisted session now records `dpopJkt` — the thumbprint of the key
    its tokens are bound to (`cnf.jkt`). On restore, a mismatch against the
    currently loaded keypair means every proof-bound call (resume, refresh,
    signing) is guaranteed to fail, so the session is cleared **locally** with
    an error log naming the real cause — no doomed resume round trip, no 401
    burst, no phantom `authenticated` emission. Sessions persisted by older
    SDKs have no `dpopJkt` and behave as before (the resume decides).
  - `_clearSession()` no longer resets the DPoP keypair. The key is
    device-scoped, not session-scoped, and the clear also runs on failure
    paths (rejected resume, failed refresh, cross-tab clear, superseded login
    race) where destroying it made every other session bound to the key —
    persisted, or a token the consumer held elsewhere — permanently
    unverifiable. The keypair is rotated only on explicit `logout()`. The
    in-memory `DPoP-Nonce` also survives the clear (it is origin-scoped server
    state); it is intentionally **not** persisted across page loads — server
    nonces are short-lived, so the one cold-start `use_dpop_nonce` round trip
    stays. To keep multiple tabs coherent now that the clear keeps the key,
    the new optional `KeyManager.resync()` (drop the in-memory cache, keep
    persistent storage) runs on every clear, and the `dpopJkt` check resyncs
    and re-compares before concluding a mismatch — so after a cross-tab
    logout → fresh login, a sibling tab adopts the rotated shared key instead
    of signing with its stale cached copy (or clearing the session the other
    tab just created).
  - `_resume()` coalesces concurrent triggers (startup restore + visibility
    flaps used to abort/restart each other into a burst of identical 401s)
    and backs off exponentially (1s → 30s cap) after non-terminal failures
    (network, 429, 5xx). Terminal 401/403/410 still clears the session
    immediately, exactly as before.
  - Key managers persist durably and loudly: IndexedDB writes now await the
    transaction's `complete` event (a put request's `onsuccess` fires before
    the commit, so commit-time failures were silent), and the new optional
    `KeyManager.ensurePersisted()` (implemented by both `WebCryptoKeyManager`
    and `NobleKeyManager`) is called at login just before the key is bound:
    it re-writes the key and verifies that what storage hands back is that
    same key (by thumbprint, so another tab writing its own pair between the
    two is caught rather than accepted), and the client warns
    `"the session will NOT survive a reload"` when persistence is
    unavailable — at login time, not as a mystery logout later. The re-write
    also heals a key deleted by another tab's `reset()`.
  - New smoke suite `tests/smoke-resume.cjs` covers all of it against a mock
    server that actually verifies the DPoP binding (nonce challenge + proof
    thumbprint vs `cnf.jkt`) and an IndexedDB shim that survives across
    client instances.
  - Recovery note: sessions persisted by ≤0.11.2 whose keypair DID persist
    resume normally after upgrading. Sessions whose keypair was already lost
    or reset cannot be recovered (the private key is gone — that is DPoP's
    security property); those users must log in once more, now with a clean
    single log line instead of a 401 loop.
- New `client.setPasskeyDefaults({ passkey?, passkeySign? })`. Fills in the
  passkey ceremony and signer when they were not supplied at construction, and
  never replaces ones that were, so React Native keeps injecting its native
  provider through the constructor. Core still ships no WebAuthn implementation
  of its own and stays platform-agnostic; the web implementation lives in
  `@pollar/react`. `_passkey` / `_passkeySign` stop being `readonly` to allow
  this. Both are read per login and per signature, never latched at
  construction, so filling them in later takes effect immediately.
- **Fix: a logout sticks, and a login can no longer be undone by a write
  already in flight.** Every mutation of the shared
  `pollar:<apiKeyHash>:session` row now goes through one serialized writer that
  re-checks the session generation immediately before it writes, instead of
  after. Previously a persist that started before a logout landed after it and
  re-created the row: the client went `idle` but the session came back on the
  next reload, and in a browser that write's own `storage` event could log
  other documents back in. Overlapping writes also landed in adapter-resolution
  order, so an older session could win over a newer one.
- **Fix: a client only removes the shared session row it owns.** The row is
  shared by every document — and every client instance — on the origin, so a
  teardown now removes it only when it still holds the session being cleared. A
  second instance sitting on a stale session (e.g. React StrictMode
  double-invoking the `useState` initializer that builds the client) used to
  delete the row a fresh login had just written, about one round trip after
  "Session stored", with no `logout()` and no 401 in the affected document.
  `refresh()` called with no session no longer touches storage at all.
- **Fix: the cross-tab `storage` handler no longer acts on events that are not
  about this session.** It ignores `key === null` (a `clear()` of a whole
  area, which any code on the origin can fire — an unrelated app on
  `localhost`, a demo, an injected script), ignores events whose `storageArea`
  is not `localStorage` (a same-origin iframe's `sessionStorage.clear()` used
  to log the user out), and guards on holding a session rather than on the auth
  step, so a cross-tab logout can no longer flap a login in progress. A client
  destroyed before `_initialize()` finished no longer leaves a live listener
  behind.
- **Fix: a session row this build cannot read is no longer deleted.**
  `readStorage()` used to remove the row on any validation or parse failure; in
  a browser that removal emits a `storage` event, so one document hitting the
  failure logged every other one out. It is now left alone and simply ignored.
  `wallets[]` entries whose `type`/`chain` this build does not know are pruned
  instead of failing the whole session (a newer server adding a chain no longer
  logs older tabs out), and the access/refresh token bounds went from 4096 to
  8192 chars so a larger JWT cannot silently invalidate a valid session.
- **Fix: a logout racing a login-over-login no longer leaves the previous
  session's row behind.** Ownership for removing the shared session row is now
  membership in the instance's own session history (`_ownedSessionIds`, stored
  or restored, capped), not equality with the session being cleared. Without
  this, a logout whose replacement write was still queued could find the row
  holding this client's PREVIOUS session, refuse to remove it as "not ours",
  and skip the key rotation gated on that removal — so the old, never-revoked
  session restored fully functional on the next reload. Rows from sessions the
  instance never held (another document's or instance's newer login) are still
  protected: they are never in the history.
- **New ramp client methods:** `getRampLiquidity(rail)`, `getRampKycStatus()`
  and `decodePixQr(qrCode)`, plus an optional `kycRequired` on the ramp
  response. Surfaced on the generic ramp API rather than as provider-specific
  methods, so all five providers ride one flow and the widget does not fork
  per provider. `schema.d.ts` regenerated from `openapi.v2.json`; v2 mounts
  v1's ramp routes unchanged, so the new paths appear in both documents.
- **New: `PollarApiError`.** The ten ramp endpoint helpers collapsed every
  failure into `new Error(code)`, discarding the body the server answered
  with. They now share one wrapper carrying the code, the server's `details`
  and the whole body, so a ramp failure reaches the caller with its cause
  intact. `message` is still the code, so anything rendering `err.message` is
  unchanged.
- **New exported types:** `RampDepositInstructions`, `RampScannable` and
  `RampInstructionField`, so a payment screen can be rendered without
  `@pollar/react` and without reaching into the generated schema.

### `@pollar/react`

- **Fix: StrictMode no longer leaves an orphaned `PollarClient` running.**
  The provider builds the client in a `useState` initializer, and React
  StrictMode double-invokes that initializer in development while discarding the
  first pass's hook state entirely - the instance the component keeps comes from
  the second pass, and `useRef` carries nothing between the two, so nothing in
  the component could see the first construction. That first client was never
  torn down: it outlived the provider's own unmount, holding a cross-tab
  `storage` listener, a proactive-refresh loop and a live-client registry entry
  for the life of the page.

  This is a real behavior change, not just tidier teardown. Two live clients on
  one API key share the persisted session row and the DPoP keypair while running
  independent refresh loops, so the orphan would restore the previous session,
  revalidate it, and on the 401/403 clear the row the fresh login had just
  written - surfacing as a session dropped about one round trip (~700ms) after a
  successful login, with no `logout()` call, no visible 401 and no `storage`
  event, because both clients live in the same document. Every cross-document
  hardening elsewhere in this release exists to survive that configuration;
  this stops it from happening in the first place. Development only (StrictMode
  is a dev behavior), but that is where it was being hit.

  Both render passes receive the same props object, so the provider now keys
  clients it builds on that config object and the second pass reuses the first
  pass's instance instead of constructing another. The entry is dropped as soon
  as the mount effect claims the client, so a later provider rendered with the
  same retained config object still builds its own. Consumers who pass a
  ready-made `PollarClient` are unaffected - that path never constructed
  anything. No API change.

- **Fix: a client from a second copy of `@pollar/core` is recognised as one.**
  `PollarProvider` decided between "a ready client" and "a config" with
  `client instanceof PollarClient`. With two copies of core in the tree that is
  `false` for a real client, so the provider took the config branch and spread a
  live instance into `new PollarClient({...})` - the spread carries `apiKey`, so
  it quietly produced a SECOND client on the same API key rather than failing
  outright, which is the same shared-session-row configuration everything else
  in this release had to defend against. It now uses `isPollarClient()`, which
  sees through the copy boundary.
- **Fix: a pre-built `PollarClient` no longer loses passkey support.**
  `PollarProvider` injected `browserPasskeyCeremony` only on the branch that
  builds the client from a config object. A consumer passing a ready instance
  (a module singleton shared with non-React code, say) got a client with no
  ceremony, so `createSmartWallet()` / `loginSmartWallet()` failed at the first
  step with `passkey ceremony not configured` and the "Passkey support is not
  configured" error in the login modal. Smart-wallet `signAndSubmitTx` failed
  the same way, since `passkeySign` was missing too. The provider now calls
  `setPasskeyDefaults()` on an instance it receives.
- **Fix: an explicit `passkey: undefined` no longer wipes the default.** The
  config branch spread `...client` after the defaults, so a config carrying the
  key with an undefined value (an optional ceremony that resolved to nothing)
  overrode `browserPasskeyCeremony`. Defaults now apply with `??`: an
  explicitly configured ceremony still wins, an absent one still falls back.
- `browserPasskeyCeremony` and `browserPasskeySigner` are now exported, for
  consumers who build their own `PollarClient` and want the ceremony wired at
  construction, or who want to wrap it (logging, a custom `rpId`).

- **New: `isPollarClient(value)`.** A cross-copy type guard for `PollarClient`,
  additive to the public surface. `instanceof` compares against one specific
  class object, so it answers `false` for an instance built by a different copy
  of `@pollar/core` - and a second copy is easy to end up with. Every instance
  now carries a `Symbol.for('@pollar/core.PollarClient')` brand, which resolves
  through the runtime-wide symbol registry, so any copy recognises the others'
  instances. The guard tries `instanceof` first, so it also accepts instances
  from builds that predate the brand. Use it instead of `instanceof` wherever a
  client may have crossed a package boundary.
- **Removed: the `walletType` prop on `WalletButtonTemplateProps`.**
  `WalletButton` derived it (`wallet.provider` for an `external`-custody wallet,
  else `null`) and passed it down, but the default template never rendered it;
  the wallet-logo mapping lives in the transaction modal's `TxStatusView`,
  which derives the same value itself. Type-level only - the value carried no
  behavior in this package. A custom template that read `props.walletType` can
  reconstruct it from `usePollar()`:
  `const walletType = wallet?.custody === 'external' ? wallet.provider : null;`
- **The ramp widget consumes the server's normalized deposit instructions.**
  sdk-api now answers with one shape for every provider, so the widget stopped
  translating: the internal `flattenInstructions` / `INSTRUCTION_LABELS` /
  `InstructionKind` machinery is gone, and three blocks remain - the code to
  scan, the payload as text when the server marks it worth pasting, and a map
  over `fields` - none of which knows which provider served the route. Pollar's
  own QR arrives as inline markup so `currentColor` keeps it legible in both
  themes; anything not inline-safe renders through an `<img>` whose data URL
  follows the declared `encoding`, so a provider's `utf8` SVG is escaped rather
  than base64-wrapped into a URL no browser can decode. A custom ramp template
  must adopt the normalized shape - this is the type-level change flagged in
  the headline.
- **Ramp KYC gate.** When an off-ramp answers `kycRequired: true` and the
  provider publishes no hosted KYC URL, the withdraw button is withheld with
  the reason stated (nothing was sent, nothing was signed) and
  `getRampKycStatus()` is polled until the provider clears the user. Approval
  unblocks the next quote, not that one: the provider consumed its quote when
  it asked for KYC, so the transaction stays blocked for good and the approved
  state offers a "Request a new quote" button instead of the withdraw.
- **Amount limits are enforced and explained before submitting.** The widget
  checks the amount against the chosen route's `minAmount` / `maxAmount` (the
  limits already travelled on the quote and nothing read them) and renders the
  warning in the route list, where another route can be picked without leaving
  the flow; ramp API failures now surface the server's exact bound through
  `PollarApiError` instead of a bare error code.
- **The widget's flow is navigable and legible.** `select_route` gains Back
  (returning to the amount step and carrying the reason with it, shown under
  the field and cleared on typing), and picking a route shows a spinner and
  "Starting..." on that row while the other rows dim and stop responding, so a
  second click cannot race a competing request.
- **`RampFieldSpec` grew `optional`, `placeholder` / `placeholderFrom` and
  `hint`** - all optional, all driven by what the quote declares. A blank
  optional field no longer blocks Continue; `placeholderFrom` names a sibling
  select whose chosen option supplies the example, so one Pix field shows a
  CPF mask, an email or a +55 number as the kind changes without the component
  knowing what a Pix key is.
- **The modal chrome is configurable from Branding.** New
  `components/modal-theme.ts` (`buildModalCssVars()` + `modalChrome()`)
  replaces an identical block copy-pasted into 14 templates: background, text,
  secondary-button fill, both radii and the overlay z-index resolve from the
  per-app Branding config, so a variable added there reaches every modal at
  once. The primary button takes its label color from the accent's luminance
  instead of a hardcoded white, so the Amber preset stops rendering white on
  yellow.

### Tests and CI

- Three new smoke suites, wired into `npm run test:smoke` (which CI already
  runs). `smoke-lifecycle.cjs` asserts that a destroyed client leaves nothing
  behind - no registry entry, no `storage` listener, no reachability - since the
  live-client registry holds instances. `smoke-invariants.cjs` drives seeded
  random sequences of login / logout / un-awaited logout racing a login /
  refresh / revalidate / reload / second instance / cross-tab clear / revocation
  and checks fixed properties after every step, so it looks for the next
  state-disagreement race rather than the last one; a failing seed replays with
  `node tests/smoke-invariants.cjs <seed>`. `smoke-react.cjs` covers
  `PollarProvider`'s client lifecycle and is what caught the StrictMode orphan
  above. Each suite ships a positive control, and each was verified to fail
  against the code that predates its fix.
- A fourth new suite, `smoke-cross-document.cjs`, ports the scratchpad
  harnesses that found the cross-document teardown bugs. It adds the two mock
  capabilities the rest of the suite lacks — real `storage`-event semantics
  (delivered to every same-origin document EXCEPT the writer, one "document"
  per client) and a storage adapter whose session writes can be held so the
  `_persistSession` queue takes real depth. Covers: adoption of a sibling
  document's login; a stale document's teardown not removing a fresh login's
  row or keypair; foreign `clear()` / other-storage-area events ignored; the
  triple race (held write + queued login-over-login + logout) resolved by
  ownership-by-session-history with the key rotation; `destroy()` discarding a
  queued refresh mutation; logout with the login's persist still queued; and
  it pins the documented limitation that an external PHYSICAL deletion of the
  row a client holds still reads as a logout (what the explicit logout-signal
  design, in backlog, would fix). Negative-controlled against the pre-fix
  bundle: the ownership, handler-filter and triple-race blocks fail there.
- CI runs on release branches (`main` and `0.*`), not `main` alone, so a release
  branch is no longer unverified until its pull request opens.

### Packaging

- **`@pollar/core` is now a peer dependency only.** `@pollar/react` and the
  wallet adapters listed it in `dependencies` AND `peerDependencies`. The
  `dependencies` entry is what told npm to install a package-local copy, and a
  second copy of core is what broke `instanceof`, split the module-level
  live-client registry in two, and let two clients share one persisted session
  row. It now appears only as a peer (plus a `devDependency` for building here),
  so the application's single copy is the one everybody uses. npm 7+ installs
  peers automatically; on npm 6, Yarn 1, or with `--legacy-peer-deps`, add
  `@pollar/core` to your own dependencies.
- Version ranges are unchanged and did not need bumping: `^0.11.2` already means
  `>=0.11.2 <0.12.0`, so npm resolves the highest matching version and dedupes
  to one copy. The duplicate only ever came from the `dependencies` entry above,
  or from exact pins that disagree.
- `@pollar/react` requires `@pollar/core@^0.11.3` (`setPasskeyDefaults()` is new
  in core; an older one throws
  `client.setPasskeyDefaults is not a function` when the provider mounts).

## 0.11.2

> Stable release. Published under the default `latest` dist-tag
> (`npm i @pollar/core`). Headline: **Stellar ownership proofs** — the new
> `client.stellar` namespace signs SEP-53 messages and SEP-10 challenges across
> embedded and external wallets — and the **Transaction History modal goes
> multichain**. Additive, non-breaking on top of 0.11.1.

### Highlights (since 0.11.1)

- **`client.stellar` — SEP ownership proofs.** `sep53.signMessage(message)` and
  `sep10.sign({ challengeXdr, ... })` prove wallet ownership to a verifier. Each
  dispatches by wallet type: external wallets sign client-side via their
  adapter, embedded wallets sign server-side through sdk-api, and smart
  (passkey) wallets are rejected with a clear error (no classic ed25519 key).
  Both paths return the same `sep53` scheme (base64 signature + signer address),
  so external and embedded proofs are interchangeable for a verifier.
- **Multichain Transaction History modal.** The History modal gains the network
  picker and address chip the Balance / Send modals already have, per-chain
  explorer links, and the unified `{ amount, unit }` fee.
- **`@stellar/freighter-api` 6.0.0.** The Freighter adapter migrated to the v6
  API, which unblocks native SEP-53 message signing.

### `@pollar/core`

- New `client.stellar` namespace (`StellarSepApi`), Stellar-specific standards
  namespaced so the multichain client stays clean:
  - `sep53.signMessage(message)` — SEP-53 message ownership proof. External
    wallets sign through the new **optional `signStellarMessage`** on the
    `WalletAdapter` interface (Freighter implements it via the v6 native
    `signMessage`; Albedo throws — its `sign_message` intent cannot produce a
    SEP-53 signature). Embedded wallets post to `/v2/stellar/sep53/sign`. The
    signature is base64 ed25519 over the SEP-53 digest
    (`SHA-256("Stellar Signed Message:\n" + message)`) on every path.
  - `sep10.sign({ challengeXdr, homeDomains?, webAuthDomain? })` — SEP-10
    challenge ownership proof. External wallets reuse the adapter's existing
    `signTransaction`; embedded wallets post to `/v2/stellar/sep10/sign`,
    which reuses the audited sign-sep10-challenge path (validates the challenge
    is un-submittable). Passing the verifier domains enables full SEP-10
    validation on the embedded path.
- New exported types: `StellarSepApi`, `StellarMessageProof`, `Sep10SignParams`,
  `Sep10Proof`, `SignMessageOptions`, `SignMessageResponse`.
- `@stellar/freighter-api` bumped `2.0.0` → `6.0.0` and `FreighterAdapter`
  migrated (v6 returns `{ ...data, error? }` instead of throwing, and
  `getUserInfo` is replaced by `getAddress` / `requestAccess`). No change to the
  adapter's own throw-on-failure contract, and it dedupes the second
  freighter-api copy that `@pollar/stellar-wallets-kit-adapter` already pinned.
- `schema.d.ts` regenerated from sdk-api: the two `/v2/stellar/sep*/sign` paths,
  and the v2 history record now carries `chain` and `fee` (query accepts
  `chain`).

### `@pollar/react`

- The Transaction History modal gains the network picker and address chip the
  Balance / Send modals already have. Selecting a network refetches history
  filtered to that chain (the filter is a server query param, since pagination
  is server-side) and resets the pager to page 1 — page 3 of Stellar is not
  page 3 of Solana. Each row links to its own chain's explorer
  (explorer.solana.com for Solana, stellar.expert for Stellar) and shows the
  unified `{ amount, unit }` fee, so a Solana row reads "5000 lamports" rather
  than being mislabelled XLM. The picker hides itself on a single-chain app,
  like the other modals.
- **The swap sell list is Stellar-only again.** The filter now tests `chain`
  (the same guard the buy list already used) instead of `type`: a SOL row
  passed the `type === 'native'` arm and became a Stellar native sell asset,
  and an SPL/ERC-20 row passed the trustline arm (`trustlineRemoved` is
  Stellar-only, so it is `undefined` off Stellar) and was narrowed to a
  credit_alphanum.
- **A locally-passed `appConfig` is re-applied after mount.** A consumer that
  added or swapped `<PollarProvider appConfig>` after the first render got
  `configStatus: 'ready'` while the context kept serving the value from the
  initial state (stale login settings and chain order). The effect keys on the
  serialized config, so an inline `appConfig={{ ... }}` object literal does not
  re-trigger it on every render.
- **A Solana token send requires the row's mint and `decimals`.** Both are
  optional on `WalletBalanceRecord` and both silent defaults were wrong for a
  token: `mint: null` is dropped from the payload, turning a USDC transfer
  into a native SOL one, and `decimals ?? 9` is SOL's precision, so a
  6-decimal token would be multiplied by 1000. A non-native asset missing
  either now fails the send; the `9` fallback remains only for native SOL.
  sdk-api always populates both fields today, so this is a guard against
  malformed data rather than a live path.

### `@pollar/stellar-wallets-kit-adapter`

- Implements `signStellarMessage` via `kit.signMessage`, so every kit wallet
  that supports message signing can back a `client.stellar.sep53` proof.

### Docs

- The `@pollar/core` README's API reference now covers the full `PollarClient`
  surface.

## 0.11.1

> Stable release. Published under the default `latest` dist-tag
> (`npm i @pollar/core`). Headline: the per-chain wallet rework plus **Solana
> embedded wallets can send** — the atomic tx endpoint went multichain and the
> Send / Receive modals gained the network picker the balance and asset modals
> already had.

### Highlights (since 0.11.0)

- **Every chain reports a full asset list.** The v2 wallet responses moved to a
  `chains` envelope, and each chain now returns its native coin plus every token
  the app enabled - so one loop handles Stellar, Polygon and Solana alike. At
  0.11.0 the non-Stellar chains reported only their native token. Balances gained
  `decimals`, `limit` and `sponsored`.
- **A chain that fails to resolve no longer reads as empty.** A chain carrying
  `error` contributes nothing to the flattened list, and an unreadable balance
  stays `null` instead of being coerced to `'0'`, so the UI can tell
  "unavailable" from "zero". `WalletBalanceRecord.balance` is therefore
  `string | null`.
- **Send on Stellar and Solana.** `sendPayment()` is one entry point across
  chains; Solana embedded sends land through the multichain atomic endpoint, and
  the Send / Receive modals carry the network picker. Polygon is browse-only: it
  has no transfer path yet, so the Send modal blocks it and `sendPayment()`
  returns an error for it.
- **Network picker across every wallet modal.** New `ChainSelect` component and
  `useChains()` hook in `@pollar/react`; the balance, assets, send and receive
  modals filter to the selected chain, and the chain order plus primary address
  come from the app's `/applications/config`.
- **Trustline sponsorship decided server-side.** `setTrustline` drops the
  `sponsored` opt-in flag; the app config decides who pays, with `skipSponsorship`
  to force self-pay (the same opt-out shape as `signTx`).
- **`skipSponsorship` on `signTx`** and a **login modal that surfaces
  loading / error state** when the app config fails to load.

### `@pollar/core` — BREAKING (types only)

- **`TxBuildSignSubmitBody` and `TxBuildSignSubmitContent` are now unions.**
  `POST /v2/tx/build-sign-submit` accepts a `chain` (absent = `STELLAR`) and
  answers with a per-chain shape, so both generated types gained a non-Stellar
  member. Any code that reads a Stellar-only field off them — `resultCode`,
  `estimatedFee`, `options`, the `operation` union — must narrow first:

  ```ts
  const resultCode = 'resultCode' in content ? content.resultCode : undefined;
  ```

  Worth calling out because it does not look like a breaking change from the
  API side: nothing was removed, and the request stays backward-compatible
  (omit `chain` and the endpoint behaves exactly as before). But adding a member
  to a union removes guarantees from whoever reads it. This bit the SDK's own
  `buildAndSignAndSubmitTx`, which is how it was found.

  No runtime behaviour changed, and nothing under `/v1` is affected.

### `@pollar/core`

- `GET /v2/wallet/balance` and `GET /v2/wallet/assets` are read through the
  `chains` envelope (`_flattenBalances` / new `_flattenAssets`), both collapsing
  the per-chain answer into one chain-tagged list. Only Stellar restates the
  session `network`; the other chains ride the same testnet/mainnet choice.
- `WalletBalanceRecord.balance` and `.available` are now `string | null`
  (`null` = the chain could not be read). Callers that parse the balance need a
  null check.
- New `sendPayment(params)` — one entry point for sending, on Stellar and on
  Solana. Stellar routes through `buildAndSignAndSubmitTx`, so external adapters
  and passkey wallets keep the split build → sign → submit flow; chains whose
  signature expires (a Solana blockhash lapses in ~60s) do the whole thing in
  one server-side call and are **embedded-only** for now. An `idempotencyKey`
  is minted per call, because a Solana submit is a single non-idempotent shot
  and a transport retry would otherwise transfer twice. `SendPaymentParams`
  carries a `POLYGON` member for the shape, but there is no transfer path for it
  yet and the call returns an error.
- New `toBaseUnits(amount, decimals)` / `fromBaseUnits(base, decimals)`.
  Balances are reported formatted (`"1.5"`) while base-unit chains take integer
  amounts (`1500000000` lamports), so anything sending to those chains must
  convert. The arithmetic is string + `BigInt`, never float —
  `parseFloat('0.1') * 1e9` is `100000000.00000001`, and at 18 decimals a float
  cannot represent the value at all. More fractional digits than the asset has
  is an error, not a silent truncation, which would send less than was typed.
- `setTrustline` no longer takes a `sponsored` opt-in flag. The app config
  decides who pays server-side: embedded wallets hit `POST /wallet/assets/trustline`
  (the server sponsors or self-pays, then submits), external wallets hit
  `/wallet/assets/trustline/build` and co-sign whichever XDR comes back
  (`sponsorSignedXdr` or a plain `unsignedXdr`). Pass `skipSponsorship` to force
  a self-pay `change_trust`.
- New exported types: `WalletAssetsContent`, `EnabledAssetRecord`,
  `PollarPersistedWallet`, `SendPaymentParams`.
- `signTx` accepts `skipSponsorship`.
- Solana wallet endpoints added to the OpenAPI schema and wired into the client.
- `getWallets()` returns one `WalletInfo` per chain and is surfaced through
  `@pollar/react`'s context.
- The wallet adapter is disconnected on explicit logout.

### `@pollar/react`

- New `ChainSelect` component and `useChains()` hook, exported alongside
  `resolveChain` / `chainsOf` / `addressForChain`. `useChains()` is the single
  source of truth for the app's configured chain order and primary address (from
  `/applications/config`), so the wallet button and every picker agree on which
  chain leads. The wallet-balance, enabled-assets, send and receive templates all
  require `chains` / `selectedChain` / `onSelectChain`; these helpers build them.
  Row keys are chain-qualified, since the same code + issuer can exist on two
  chains.
- `wallets` (one `WalletInfo` per chain) is on the Pollar context, backing every
  network picker.
- `SendModal` and `ReceiveModal` gained the network picker. The address, assets
  and balances all scope to the selected chain, and Send converts the amount on
  base-unit chains and links to that chain's explorer. Polygon is still blocked
  in Send — the backend has no transfer path for it yet.
- `ChainSelect` hides itself when the user holds a wallet on only one chain, so
  a Stellar-only app sees no new control.
- On Solana testnet the wallet-balance modal shows faucet hints: a Solana devnet
  faucet on the native SOL row and Circle's USDC faucet on the USDC row.
- The Assets modal's trustline status pill and Enable/Disable button collapsed
  into a single `Toggle`. Native XLM renders as a locked-on switch: its
  trustline is implicit and cannot be removed.
- Refreshing the Balance and Assets modals no longer blanks the list. The
  previous data stays rendered under a `BusyOverlay` that blocks interaction,
  instead of the list collapsing and reflowing on every refresh.
- `CustomTrustlineModalTemplateProps` is now exported.
- Balances format against each token's own `decimals` (Stellar keeps 7), and a
  `null` balance renders as a dash rather than `0`.
- Stellar-only affordances (trustlines) are gated on the selected chain being
  Stellar.
- The login modal shows loading / error state when the app config request fails.

### `@pollar/solana-wallet-standard-adapter`

- **First published release.** The adapter was already implemented at 0.11.0 but
  never shipped to npm. Login is wired end to end: the adapter declares
  `chain: 'SOLANA'`, which routes `login({ provider })` through SIWS instead of
  Stellar's SEP-10 challenge.

### Packaging and docs

- Every package now declares `license: MIT` and a `repository` with its
  `directory`, so relative README links resolve on npmjs.com. Publish scripts
  added for the four packages that lacked one.
- `docs/1 Pollar react.md` and `docs/2 Pollar core.md` were removed. They were
  hand-maintained copies of the two package READMEs, had drifted to the 0.8/0.9
  API, and contained examples that no longer compile (`pollar.loginWallet()`,
  `<PollarProvider config={...}>`, `new StellarClient({ network })`). The package
  READMEs are the single source of truth; `docs/README.md` points at them.
- Corrected in the READMEs: `/v1` auth endpoint paths (the SDK has been on `/v2`
  since 0.11.0), the `AuthState.step` union, the persisted-wallet shape, the
  `setTrustline` sponsorship model, and the claim that non-Stellar chains report
  only their native token.
- `UPGRADE.md` gained the missing `0.10.x -> 0.11.0` and `0.11.0 -> 0.11.1`
  sections.

## 0.11.0

> Stable release. Published under the default `latest` dist-tag
> (`npm i @pollar/core`). Headline: the SDK goes **multichain** - Solana joins
> Stellar.

### Highlights (since 0.10.1)

- **Multichain balances (Stellar + Solana).** `PollarClient` balances now come
  from the v2 wallet endpoint: each balance is tagged with its `chain`
  (`STELLAR` | `SOLANA` | `POLYGON`) and the response flags `multichain`. Solana
  (SOL) is reported alongside Stellar assets. On non-Stellar chains only the
  native token is reported for now.
- **Sign In With Solana (SIWS) contract in `@pollar/core`.** New SIWS login types
  (`SolanaSignInInput` / `SolanaSignInOutput`, with a raw `signMessage` fallback)
  and `signSolanaTransaction` on the wallet-adapter contract - the Solana
  analogue of Stellar's SEP-10 challenge, for login and sponsored external
  transfers.
- **Chain-aware `WalletAdapter` contract.** The adapter interface is now
  chain-aware, so a single `walletAdapters` array can carry Stellar and Solana
  adapters side by side.
- **New package `@pollar/solana-wallet-standard-adapter` (preview).** Connects
  user-controlled Solana wallets (Phantom, Solflare, Backpack, ...) through the
  Wallet Standard, without bundling a wallet SDK into `@pollar/core`. Phase-0:
  the client-side adapter (discovery, connect, SIWS, message / transaction
  signing) is implemented; full `PollarClient` wiring and the SIWS endpoints
  land next.

### `@pollar/core`

- `WalletChain` type (`STELLAR` | `POLYGON` | `SOLANA`); each balance carries a
  `chain`, and the balance response exposes `multichain` (v2 wallet endpoint).
- SIWS types (`SolanaSignInInput`, `SolanaSignInOutput`,
  `SolanaSignMessageResponse`) and `signSolanaTransaction` on the wallet-adapter
  contract.
- Chain-aware `WalletAdapter` contract: adapters declare their chain so Stellar
  and Solana adapters coexist in one `walletAdapters` array.

### `@pollar/react`

- `WalletBalanceModal` renders multichain balances, tagging each balance with its
  chain. The tag only appears when the app spans more than one chain, so
  single-chain (Stellar-only) apps look unchanged.

### `@pollar/solana-wallet-standard-adapter` (new, preview)

- `solanaWalletStandardAdapters(options?)` discovers every installed Solana wallet
  and returns one `WalletAdapter` each (SSR-safe, returns `[]` without a
  `window`); `SolanaWalletStandardAdapter` for direct use outside `PollarClient`.
- Login uses each wallet's native `solana:signIn` (SIWS). Peer deps:
  `@pollar/core`, the `@wallet-standard/*` packages, and
  `@solana/wallet-standard-features` - no wallet SDK is bundled.

## 0.10.1

> Stable release. Published under the default `latest` dist-tag
> (`npm i @pollar/core`). This is the promotion of the `0.10.1-rc.*` line
> (rc.0 -> rc.12); the per-rc detail is preserved in the sections below.

### Highlights (since 0.10.0)

- **Earn - yield vaults + lending.** New `earn` surface in `@pollar/core`
  (`getEarnProviders` / `getEarnOpportunities` / `getEarnPosition` /
  `earnDeposit` / `earnWithdraw`) unifies DeFindex vaults and Blend pools behind
  one provider-selected API; each opportunity carries its live APY. `@pollar/react`
  ships an `EarnModal` and mirrors the methods on `usePollar()`, with auto-trustline
  on deposit, wallet-balance display and over-spend guards.
- **All swap venues executable.** SDEX and Soroswap builds now run end-to-end
  (`swap()` dispatches on the quote's build shape - a prebuilt XDR goes straight
  to submit, an operation + params quote runs through `runTx`). At 0.10.0 only
  Aquarius was wired. Which venues an app offers is driven by its per-app
  `GET /swap/config`; the `SwapModal` selector enables the available venues and
  supports pasting a custom buy token (code + issuer).
- **Account creation for external wallets.** `createAccount()` builds a sponsored
  `createAccount` (the app sponsor pays the base reserve + fee), the user's own
  wallet adds the new-account signature, and it broadcasts through the submit
  path - so a Freighter / client-side Privy wallet that isn't yet on-chain can be
  funded. The wallet now surfaces `existsOnStellar` + `fundingMode`, and
  `WalletButton` gains a "Create account" action when applicable.
- **Sponsored trustlines for external wallets.** `setTrustline` now routes by the
  asset's `sponsored` flag rather than by wallet type, so external wallets can set
  app-sponsored trustlines (new `POST /wallet/assets/trustline/build`).
- **Bridge (SEP-24) ramp maturation.** The `RampWidget` gained Bridge deposit
  instructions, a ToS step, dynamic required-fields and country lists, a
  country-first input, email + full-name collection, QR-image + expiry rendering,
  and copy / explorer affordances on the transaction.
- **Network derived from the API key.** The SDK no longer sends a `network` field
  on tx / swap / `GET /swap/config` requests; the backend derives it from the API
  key. No caller change required.
- **Async submit + client-side status polling**, a longer per-request timeout for
  the submit-family calls, and a **modal UI/UX standardization** pass (prefixed
  every component class, standardized loading indicators, shared `AssetSelect`,
  copyable address chips, monospace 7-decimal balances).

### `@pollar/core`

- **Earn client methods (Blend + DeFindex).** `getEarnProviders()` returns the
  yield providers this app exposes (empty = Earn disabled); `getEarnOpportunities(provider)`
  lists the vaults/pools with live APY; `getEarnPosition(params)` returns the
  connected wallet's balance + APY and a `withdrawUnit` (asset amount for Blend,
  share count for DeFindex); `earnDeposit` / `earnWithdraw` build the provider's
  XDR server-side, then sign + submit through the `runTx` state machine. Smart
  (passkey) wallets fail fast for now.
- **`createAccount()`** creates an external wallet's classic account on-chain via a
  sponsored `createAccount`; not applicable to embedded (server-created) or smart
  (C-address) wallets.
- **`existsOnStellar` + `fundingMode` surfaced on the wallet.**
- **All swap builds executable.** `swap()` dispatches on the quote build union
  (`invoke_contract | path_payment_strict_send | { unsignedXdr }`); Soroswap XDRs
  submit as-is, Aquarius/SDEX run through `runTx`.
- **Sponsored trustlines** - `setTrustline` routes by the `sponsored` flag; new
  `POST /wallet/assets/trustline/build`.
- **Async submit + client-side tx status polling**, and a longer per-request
  timeout for the submit-family calls (they can outlast the default 10s).
- **`network` dropped from tx / swap / `GET /swap/config` requests** (derived from
  the API key server-side). Request schema decoupled from the internal type.
- OpenAPI types regenerated for the new endpoints.

### `@pollar/react`

- **`EarnModal` + `usePollar()` earn methods** (`getEarnProviders`,
  `getEarnOpportunities`, `getEarnPosition`, `earnDeposit`, `earnWithdraw`,
  `openEarnModal`). Deposits establish the buy-asset trustline automatically (up to
  two signatures); the deposit step shows the wallet balance, guards against
  over-spend, refreshes the balance, and resets tx state when the modal (re)opens.
- **Swap venues enabled in the `SwapModal` route selector** (SDEX + Soroswap +
  Aquarius), paste-a-custom-token (code + issuer), a refresh button, and a shared
  `AssetSelect` used by both the Send and Swap pickers.
- **`RampWidget` (Bridge) maturation** - Bridge deposit instructions and ToS step,
  dynamic `requiredFields` in the contact step, dynamic country list with a
  country-first input, email + full-name collection, QR (`qrBase64`) rendered as an
  image with `expiresAt` as a date/time, copy / explorer on the tx, select fields,
  email validation, and retry re-showing the contact step.
- **"Create account" action in the `WalletButton` dropdown** (shown when the
  external wallet has no on-chain account yet).
- **Tx-history polish** - 3-line rows with a copyable hash and issuer, and Stellar
  addresses rendered as copyable chips.
- **Wallet-balance modal** - copy buttons, issuer, and monospace 7-decimal balances.
- **Modal UI/UX standardization** - every component class is now `pollar-`
  prefixed, loading indicators are standardized (spinner + left-aligned label,
  moved into the asset selects), and modal headers are consistent (X + reload).

### Upgrade notes

- **Additive, non-breaking on top of 0.10.0.** No API removals; existing call
  sites keep working. The `network`-field removal is transparent (the backend
  derives it from the API key).

## 0.10.1-rc.0

> Release candidate. Published under the `next` dist-tag (`npm i @pollar/core@next`).

### `@pollar/core` - features

- **All swap venues wired.** `swap()` now dispatches on the quote's build shape:
  a prebuilt XDR (Soroswap) goes straight to `signAndSubmitTx`, while an
  operation + params quote (Aquarius / SDEX) runs through `runTx`. The swap quote
  build type is a union of `invoke_contract | path_payment_strict_send |
{ unsignedXdr }`. At 0.10.0 only Aquarius was executable.

### `@pollar/react` - features

- **Soroswap + Stellar DEX enabled in the `SwapModal` route selector.** All three
  venues (SDEX, Soroswap, Aquarius) are now selectable. (Soroswap only returns
  quotes when the server has `SOROSWAP_API_KEY` configured.)

### Docs / comments

- **Corrected the "custom auth providers" claim.** The rc.7 note advertised
  registering providers via a `providers: [...]` config field, but no such field
  or registration API exists - `PollarAuthProvider` is an internal contract only.
  Updated the rc.7 CHANGELOG entry and the `PollarAuthProvider` JSDoc
  (`@pollar/core`) accordingly. Custom login still goes through the built-in
  providers and `providerAction(...)`; external wallets through `walletAdapters`.
- **Fixed stale `@pollar/core` JSDoc** that referenced the removed `loginWallet()`
  method and the non-existent `PollarClientConfig.providers` field.
- **`@pollar/privy-adapter` config JSDoc** now states that `redirectUri` is
  reserved / not currently applied, and that `appearance` is web-only (ignored on
  the React Native / Expo entry) - matching the README.

## 0.10.0

> Stable release. Published under the default `latest` dist-tag
> (`npm i @pollar/core`). This is the promotion of the `0.10.0-rc.*` line;
> the per-rc detail is preserved in the sections below.

### Highlights (since 0.9.0)

- **Unified wallet adapters (breaking).** External wallets are now registered as
  a `walletAdapters: WalletAdapter[]` array on `PollarClient`; each adapter
  auto-renders as a login entry and overrides a built-in by its `type`. The old
  singular `walletAdapter` resolver and `loginWallet(id)` method are gone - enter
  any wallet through the unified `login({ provider: id })`. See UPGRADE.md.
- **Multi-venue swaps.** `getSwapQuote()` quotes across SDEX, Soroswap and
  Aquarius and returns routes ranked best-first (`provider: 'auto'`); `swap()`
  sets the buy-asset trustline and executes through the existing `runTx`
  pipeline with on-chain `minReceived` slippage. `@pollar/react` ships a
  `SwapModal` with a venue route selector.
- **SEP-24 on/off-ramps.** New `ramps` endpoints drive the anchor
  deposit/withdraw interactive flow through core, with a `RampWidget` in
  `@pollar/react` (external wallets sign the SEP-24 pending XDR in the widget).
- **Self-driving Privy adapter.** `@pollar/privy-adapter` was reworked from a
  signer skeleton into a full adapter that drives login + embedded-wallet
  creation + signing, on web and React Native / Expo.
- **Network resilience.** Every request now has a client-side timeout (default
  10s) and idempotent-request retry; a refresh timeout no longer logs the user
  out. New typed `PollarNetworkError` + `isPollarNetworkError`.

### New packages

- **`@pollar/accesly-adapter`** - client-side Accesly smart-wallet adapter.
- **`@pollar/privy-server-adapter`** - server-side Privy adapter (formerly named
  `@pollar/privy-adapter` before the client-side rewrite took that name).

### Upgrade notes

- **One-time re-login (SDK only).** The local storage namespace was widened
  (apiKey hash 8 -> 32 hex chars); every user re-authenticates once after the
  host app ships this version. No backend change, no action required.
- See **UPGRADE.md** for migrating off the singular `walletAdapter` / `loginWallet`.

## 0.10.0-rc.10

> Release candidate. Published under the `next` dist-tag (`npm i @pollar/core@next`).
>
> This RC bundles every change since the last published build (`rc.8`): the
> `rc.9` network-timeout/retry work below plus swaps, on/off-ramps, the
> self-driving Privy adapter, and two newly published packages.

### `@pollar/core` - features

- **Multi-venue swaps.** `getSwapQuote(params)` quotes across venues (SDEX,
  Soroswap, Aquarius) and returns `SwapQuote[]` ranked best-first (`provider:
'auto'` picks the best of every available venue); `swap(quote)` establishes
  the buy-asset trustline first (G-address credit assets only) and executes the
  quote through the existing `runTx` transaction state machine, with on-chain
  `minReceived` enforcing slippage.
- **SEP-24 on/off-ramps.** New `ramps` endpoints wire the anchor deposit/withdraw
  interactive flow through core so hosts can drive a ramp from the SDK.

### `@pollar/core` - fixes

- **Swaps fail fast on smart (passkey) wallets.** Smart C-address wallets cannot
  swap yet (the backend smart-account build path only supports `payment`, and the
  AMM router is not yet allowlisted in `SorobanAuthPolicy`), so `swap` now returns
  a clear error instead of the confusing "smart-account build supports only
  payment" from `runTx`.
- **Auth logs surface the real failure.** `redactDeep` now projects an `Error`'s
  non-enumerable `name`/`message`/`stack` (previously it logged `{}` and lost the
  reason) while still redacting enumerable custom props, and the wallet-flow catch
  tags the failing phase (connect/sign/authenticate).

### `@pollar/react` - features

- **`SwapModal`** - a drop-in swap UI over the core swap API, with a route
  selector across venues and a smart-wallet guard. (At 0.10.0 only Aquarius was
  wired; Soroswap and SDEX are enabled in 0.10.1-rc.0.)
- **`RampWidget`** - SEP-24 deposit/withdraw widget wired to the core ramps flow.
- **Self-driving login.** `PrivyLoginSubmodal` and a login-modal refactor that
  renders a login entry per registered wallet adapter and drives interactive
  adapters (e.g. Privy) to completion before running `login({ provider })`.

### `@pollar/privy-adapter` - features

- **Self-driving adapter.** Reworked from a signer skeleton into a full adapter
  that drives email/Google/GitHub login, creates the Stellar embedded wallet, and
  signs via extended-chains `rawSign`. `createPrivyAdapter` + `PrivyAdapterProvider`
  (children optional, for the sibling-mount pattern); a runtime guard throws
  `PrivyAdapterUnsupportedError` on non-React hosts.
- **React Native / Expo support** via `@privy-io/expo` (native entry with in-session
  OAuth), plus a shared factory and dual `tsup` build.
- **Auto-sync + URL cleanup.** The adapter emits its provider auth state so
  `@pollar/react` triggers login on the rising edge (fixes web OAuth redirect and
  persisted Privy sessions); `cleanupOAuthRedirect` strips `privy_oauth_*` params
  from the URL. Gated `[privy-adapter]` debug logger.

### `@pollar/stellar-wallets-kit-adapter` - fixes

- **SSR-safe.** `stellarWalletsKitAdapters()` no longer touches `window` on the
  server (Next.js/Remix); it returns `[]` during SSR and builds the real adapter
  list when the factory re-runs on the client.

### New packages (first publish under `next`)

- **`@pollar/accesly-adapter`** - client-side Accesly smart-wallet adapter
  (single-s naming to match the upstream `@accesly/*` brand).
- **`@pollar/privy-server-adapter`** - server-side Privy adapter (the former
  `@pollar/privy-adapter` before the client-side rewrite took that name).

## 0.10.0-rc.9

> Release candidate. Published under the `next` dist-tag (`npm i @pollar/core@next`).

### `@pollar/core` — fixes

- **HTTP requests can no longer hang forever.** Every SDK call now has a
  client-side request timeout (default **10s**). Previously `fetch` had no
  timeout, so a transient connection stall (a dropped TCP SYN on a flaky mobile
  network at cold start) left `client.refresh()` — and every other call —
  pending indefinitely: it neither resolved nor rejected, trapping callers that
  `await` it (e.g. a returning user stuck on the splash screen). A stalled
  request now rejects with a typed `PollarNetworkError` (`code:
'SDK_NETWORK_TIMEOUT'`) instead.
- **A refresh that times out no longer logs the user out.** A transient network
  timeout during `/auth/refresh` keeps the session intact (the refresh token is
  almost certainly still valid) and rejects with the typed error so the caller
  can fall back to a cached token; the next request or proactive timer refreshes
  once connectivity returns. Genuine refresh failures (4xx/5xx, malformed
  response) still clear the session as before.

### `@pollar/core` — features

- **New `PollarClient` options.** `requestTimeoutMs` (default `10000`; `0`
  disables) tunes the per-attempt timeout, and `retry` (default
  `{ attempts: 2, baseDelayMs: 300 }`) controls automatic backoff retry for
  idempotent, transient-failure requests (token refresh + GETs). Only
  transport-level failures retry — an HTTP response is never retried.
- **Exported `PollarNetworkError` + `isPollarNetworkError`** for programmatic
  handling of timeouts.

## 0.10.0-rc.7

> Release candidate. Published under the `next` dist-tag (`npm i @pollar/core@next`).
>
> **⚠️ One-time re-login on upgrade (SDK only).** The local storage namespace was
> widened — the apiKey hash went from 8 to 32 hex chars (128-bit) — which
> intentionally orphans sessions persisted by older builds. Every user
> re-authenticates ONCE after the host app ships this version; this also flushes
> stale/corrupt session state left by older builds. No migration, no backend
> change, no action required.

### `@pollar/core` — features

- **Custom auth provider contract (`PollarAuthProvider`)** - the extension point
  that backs the built-in Google / GitHub / email flows and `providerAction(...)`.
  Correction (see 0.10.1-rc.0): this shipped as an internal contract only; there
  is no public `providers: [...]` config field to register your own providers.

### `@pollar/core` — fixes

- **React Native token refresh** — the `/auth/refresh` retry after a DPoP
  `use_dpop_nonce` challenge no longer replays an empty body, and a rotated token
  is emitted to `onAuthStateChange` (RN consumers reading
  `getAuthState().session.token` no longer forward a stale access token).
- **DPoP clock-skew compensation** — proofs self-heal a wrong/changed device clock
  from the server `Date` header (bounded, sanitized `iat`) instead of looping on
  `token expired`.
- **Session-lifecycle race hardening** — logout / login / destroy / cross-tab
  events landing mid-flight can no longer resurrect a cleared session, clobber a
  newer one, or write a stale token over it; cancelled logins map cleanly to
  `idle`; reactive read stores reset on logout.
- **External-wallet signing** — SEP-10 challenges are validated before signing
  (including via custom providers); `signAuthEntry` signs on the currently
  configured network; smart-wallet sessions return an explicit error instead of
  hitting the embedded endpoint.
- **Secret redaction** — request/response bodies and error logs no longer print
  access/refresh tokens, the DPoP key, OTPs, or signed XDRs (while keeping
  diagnostic error `code`s).

## 0.9.1-rc.0

> Release candidate. Published under the `next` dist-tag (`npm i @pollar/core@next`).
> No breaking changes since `0.9.0`.

### `@pollar/core` — features

- **All SDK API calls are now logged** — successful requests at `debug`, errors at
  `error` — to aid integration debugging.
- **Backend error codes are mapped to friendly auth messages** so failed logins
  surface human-readable reasons instead of raw codes.

### `@pollar/core` — fixes

- **Native adapter load failures now attach a `cause`**, preserving the original
  error when an Expo / React Native secure-storage adapter fails to load.

### Internal

- Upgraded tooling to TypeScript 6, ESLint 10, and `eslint-plugin-react-hooks` 7,
  plus safe minor dependency bumps.
- Applied Prettier formatting across `core` and `react`.

## 0.9.0

> **⚠️ BREAKING CHANGES (SDK packages only — the SDK API stays backward-compatible).**
>
> - **`session.wallet.type` value `'custodial'` → `'internal'`** in `@pollar/core`.
>   The developer-facing union is now `'internal' | 'smart' | 'external'` (aligns
>   with the DB `SdkUserWalletSource.INTERNAL`). Apps branching on
>   `wallet.type === 'custodial'` must switch to `'internal'`. **The wire is
>   unchanged**: `sdk-api` still emits `'custodial'`, and `@pollar/core` ≥0.9.0
>   remaps it to `'internal'` at the client boundary — so SDKs ≤0.8.x keep
>   working and no coordinated backend deploy is required.
> - The session wallet drops the legacy `publicKey` alias. `session.wallet`
>   now exposes **only `address`** (it always held the same value). Read
>   `session.wallet.address` instead of `session.wallet.publicKey`.
> - The wallet-adapter `ConnectWalletResponse` is now `{ address }` only —
>   `publicKey` is gone. Affects authors implementing a custom `WalletAdapter`.
> - The `sdk-api` `/v1/auth/login` response is **unchanged** and still emits
>   both `publicKey` and `address`, so SDKs ≤0.8.x keep working.
> - `sdk-api` `/tx/*` now accept **either `address` (preferred) or `publicKey`
>   (legacy)** in the request body — `address` wins when both are sent. Old SDKs
>   that send `publicKey` keep working; `@pollar/core` 0.9.0 sends `address`.
>   ⚠️ **Deploy ordering:** ship the `sdk-api` change before/with `@pollar/core`
>   0.9.0, since that core sends `address` and needs a backend that accepts it.
> - Apps consuming `@pollar/react`'s `usePollar().walletAddress` need **no
>   changes** — the field is resolved internally.

### `@pollar/core` — BREAKING

- **`wallet.type` `'custodial'` → `'internal'`.** `PollarPersistedSession.wallet.type`
  and the `isValidSession` check now use `'internal' | 'smart' | 'external'`.
  Code branching on `'custodial'` must switch to `'internal'`. The change is
  **SDK-only**: the `sdk-api` wire still emits `'custodial'`, and core remaps it
  to `'internal'` in `_storeSession` (fresh login) and `readStorage` (legacy
  persisted sessions). The DB enum stays `SdkUserWalletSource.INTERNAL` — no
  migration. This keeps clients ≤0.8.x working while the SDK surface and the DB
  speak one vocabulary.
- **`PollarPersistedSession.wallet.publicKey` removed.** The persisted session
  wallet is now `{ type, address, existsOnStellar?, createdAt?, linkedAt?,
network?, deployTxHash? }`. `address` is the on-chain address for every type
  (G-address internal, C-address smart/passkey, connected pubkey external).
- **`ConnectWalletResponse` is now `{ address: string }`.** The duplicate
  `publicKey` field is gone; the built-in `FreighterAdapter` / `AlbedoAdapter`
  and any custom adapter must return `address` only.

### `@pollar/core` — fixes

- **Login no longer clears the session on every embedded (email/OAuth) login.**
  `authenticate()` validates the raw `/auth/login` wire response with
  `isValidSession()` **before** `_storeSession` remaps `custodial → internal`,
  so the transitional wire value `'custodial'` is tolerated at the guard and the
  flow no longer falls through to the error branch → `clearSession()`
  (`[PollarClient] Session cleared`). Callers still remap it before it reaches
  app code, so the persisted/SDK surface vocabulary is unchanged.

### `@pollar/core` — internal

- **Sessions persisted by older SDKs (≤0.8.x) are migrated transparently.**
  `readStorage` backfills `address` from the legacy `publicKey` key and remaps
  `type: 'custodial'` → `'internal'` before validation, so existing users are
  **not** forced to re-log in on upgrade.
- **`/tx/*` request bodies now send `address`** (was `publicKey`). The backend
  accepts both for backward compat (see the `sdk-api` note above), so this is
  transparent once the matching backend is deployed.
- Removed a dead `smart` local in `_runSmartTx` (assigned, never read).

### Configurable logging — new features (all SDK packages)

- **`logLevel` + `logger` on `PollarClientConfig`.** A new `LogLevel`
  (`silent` < `error` < `warn` < `info` < `debug`, default **`info`**) filters
  SDK logging, and an optional `logger?: PollarLogger` routes logs to a custom
  sink (pino, Sentry breadcrumbs, a test spy…) instead of `console`. Exported
  `createLogger(level, sink?)` and the `LogLevel` / `PollarLogger` types from
  `@pollar/core`. `PollarClient.getLogger()` exposes the configured logger so
  the runtime layer reuses the same level + sink.
- **State-transition chatter is now `debug`.** The per-transition
  `auth:…` / `transaction:…` / `network:…` logs, the session-status retry
  warnings, and "Login cancelled" moved from `info` to `debug`, so the default
  `info` console is much quieter without losing lifecycle logs (Initialized,
  Session stored/restored/cleared, Tokens refreshed). Per-field session
  validation detail dropped to `debug` too.
- **No more double-logged key-manager init failures.** `NobleKeyManager` /
  `WebCryptoKeyManager` no longer `console.error` on init failure — the error
  already propagates to `PollarClient`, which logs it once through the
  configured logger.
- **`@pollar/stellar-wallets-kit-adapter`** gains `logLevel` / `logger` on
  `StellarWalletsKitAdapterOptions` (set once at init — the kit is a global
  singleton). **`@pollar/react`** routes the provider's logs and the modal
  error boundary through the client's logger via `PollarClient.getLogger()`.

### `@pollar/react` — BREAKING

- **`walletAddress` now derives from `session.wallet.address`** instead of
  `session.wallet.publicKey`. The public `usePollar().walletAddress` value is
  identical — no consumer change needed. The internal session-equality check
  compares `wallet.address`.

### `@pollar/stellar-wallets-kit-adapter` — BREAKING

- **`connect()` returns `{ address }` only** (matches the new
  `ConnectWalletResponse`). Requires `@pollar/core@^0.9.0` /
  `@pollar/react@^0.9.0` (peer ranges pinned).

### `@pollar/privy-adapter` — release alignment

- **Version bump to `0.9.0` only — no functional changes.** Republished so all
  `@pollar/*` packages share a single `0.9.0` release line. The adapter API,
  config fields, and error envelope are identical to `0.8.1`.

### Migration

```ts
// Reading the wallet address off the auth state (core, headless):
client.onAuthStateChange((s) => {
  if (s.step !== 'authenticated') return;
  // BEFORE (≤0.8.x): s.session.wallet.publicKey
  // AFTER  (0.9.0):  s.session.wallet.address
  const addr = s.session.wallet.address;
});
```

Custom `WalletAdapter` authors:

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

`@pollar/react` consumers using `usePollar().walletAddress`: **no change**.

## 0.8.3

### `@pollar/core` — new features

- **Session resume on cold start — sessions are revalidated and the profile is
  repopulated after a reload/reopen.** Until now, `_restoreSession()` rehydrated
  the session entirely from storage and went straight to `authenticated` without
  telling the server, so (1) a session revoked elsewhere (logout on another
  device, family revoked) still showed as `authenticated` until the next request
  401'd, and (2) `getUserProfile()` returned `null` after a cold reload because
  PII lives in memory only and was never re-fetched. On restore the client now
  fires `GET /auth/session/resume` in the background (non-blocking — startup
  never waits on it):
  - **200** → the in-memory profile is repopulated (`getUserProfile()` stops
    being `null`) and the session is marked `verified`.
  - **revoked family / 401** → the existing refresh-on-401 path clears the
    session, so the client converges to `idle` instead of showing a stale
    `authenticated`.
  - **offline / network error** → the session is **not** cleared; it stays
    optimistic and is revalidated on the next `visibilitychange` or request.
    Resume goes through the normal authed client, so it coalesces with any
    in-flight refresh and (being a GET) is auto-retried after a token refresh. The
    endpoint never rotates the refresh token or creates a new family.
- **`AuthState.authenticated` now carries `verified: boolean`** — `false` while
  a restored session is still optimistic (pre-revalidation), `true` after a
  fresh login/refresh or a successful resume. Gate sensitive actions on it.

### `@pollar/react` — new features

- **`usePollar().verified`** exposes the new `verified` flag so apps can gate
  sensitive actions (e.g. signing) until the cold-start session is confirmed.

## 0.8.2

### `@pollar/core` — new features

- **`POLLAR_CORE_VERSION` export + version in the init log.** The package version
  is injected at build time (tsup `define`) and exported as
  `POLLAR_CORE_VERSION` (e.g. `'0.8.2'`, `'dev'` when running unbundled). The
  `PollarClient` startup log now includes it:
  `[PollarClient] Initialized v0.8.2 — endpoint: …, network: …`. Named per
  package so it won't collide with a future `POLLAR_REACT_VERSION`, letting apps
  report both in one diagnostics line.

### `@pollar/core` — fixes

- **SHA-256 no longer requires `crypto.subtle` — React Native runs in Expo Go.**
  `sha256` ran on `crypto.subtle.digest('SHA-256')`, which is absent on
  React Native / Hermes unless `react-native-quick-crypto` (a native module that
  forces an Expo **dev build**) is installed. Since SHA-256 is on the hot path
  (DPoP `ath`, API-key namespace hashing, JWK thumbprints, `NobleKeyManager`),
  nothing worked on Expo Go. `sha256` now runs on pure-JS
  [`@noble/hashes`](https://github.com/paulmillr/noble-hashes) (`@noble/hashes/sha2`),
  already present via `@noble/curves`, now a direct dependency. The function keeps
  its `async` signature, so call sites are unchanged. `react-native-quick-crypto`
  becomes optional — install it only to upgrade to non-extractable WebCrypto keys.
- **Drop deprecated `@noble/curves/p256` import.** `NobleKeyManager` imported
  `p256` from `@noble/curves/p256`, deprecated in `@noble/curves` 1.9.x
  (TS6385). Switched to the supported `@noble/curves/nist` entry; the `p256`
  object and its API are identical.
- **Expo SecureStore storage adapter no longer throws on the SDK's namespaced
  keys.** `createSecureStoreAdapter()` passed keys straight to
  `expo-secure-store`, but SecureStore only accepts keys matching
  `[A-Za-z0-9._-]` while the SDK namespaces its keys with `:`
  (`pollar:<apiKeyHash>:session`, `pollar:<apiKeyHash>:walletType`,
  `pollar:dpop-key:<apiKeyHash>`). Every read/write failed with an
  `Invalid key` error on React Native / Expo. The adapter now sanitizes each
  key (disallowed characters → `_`) before calling SecureStore. The transform
  is deterministic and collision-free for the SDK's fixed key templates. No
  migration needed — the adapter never persisted anything under the rejected
  keys. The `react-native-keychain` adapter was unaffected (Keychain `service`
  names allow `:`).

## 0.8.1

### `@pollar/core` — new features

- **React Native / Expo runtime support.** The DPoP path no longer assumes a
  browser-grade runtime, so the SDK now boots on React Native / Hermes once the
  documented polyfills are registered. Three pieces:
  - **`randomUUID()` with a fallback.** Prefers the secure-context
    `crypto.randomUUID`, and falls back to a manual RFC 4122 v4 build via
    `crypto.getRandomValues` for environments where `randomUUID` is missing
    (older RN/Hermes where `react-native-get-random-values` provides
    `getRandomValues` but not `randomUUID`, and insecure HTTP origins). Throws
    only when no secure random source exists at all.
  - **Runtime-agnostic abort helpers.** `abortError()` builds an `AbortError`
    via the native `DOMException` when present and falls back to a plain `Error`
    tagged `name = 'AbortError'` on Hermes (where `DOMException` is not a
    global). `throwIfAborted(signal)` replaces `signal.throwIfAborted()`, which
    is absent on older RN `AbortSignal` polyfills. The
    `error.name === 'AbortError'` contract the rest of the SDK relies on is
    preserved everywhere.
  - **Non-streaming session-status fallback.** A new `waitForSessionReady`
    transport picks the SSE stream on web and one-shot polling of
    `/auth/session/status/{id}/poll` (`pollUntilFound`) on React Native — whose
    `fetch` exposes no readable `response.body` — so login completes without a
    streaming body. Backoff and abort semantics match the SSE path.

- **Terminal session-status handling.** A login session that is invalid or
  expired now resets the flow to an `error` state instead of waiting forever.
  Both transports surface `SessionStatusError` (`INVALID_CLIENT_SESSION_ID` /
  `EXPIRED_CLIENT_ID`, from SSE `error` events or 404/410 on the poll endpoint),
  which the auth flow maps to two new `AUTH_ERROR_CODES`: **`SESSION_EXPIRED`**
  and **`SESSION_INVALID`**. Applies to web and React Native alike.
- The README gains a full **React Native runtime requirements** section listing
  the four Web primitives the DPoP proof needs (`crypto.getRandomValues`,
  `crypto.subtle.digest`, `TextEncoder`/`TextDecoder`, spec-compliant `URL`) and
  the polyfills that provide them (`react-native-get-random-values`,
  `react-native-quick-crypto`, `react-native-polyfill-globals`).

### `@pollar/react` — fixes

- **`onWalletConnect` is now optional on `<LoginModalTemplate>`.** The prop
  changed from required to `onWalletConnect?: (id: WalletId) => void` and
  defaults to a no-op. Consumers that drive the wallet picker entirely through
  `ui.renderWallets` no longer have to thread a handler they don't use.

### `@pollar/privy-adapter` — new features

- **Operation allowlist.** The adapter signs through Privy `rawSign`, so only the
  transaction _hash_ ever reaches Privy and Privy cannot enforce per-operation
  policy — the adapter is the only place that can. Two new optional, fully
  backward-compatible config fields let you cap what `/wallets/sign` will sign:
  - `allowedOperations?: string[]` — explicit allowlist of stellar-sdk operation
    type names (e.g. `['changeTrust', 'payment']`). `undefined` (default) keeps the
    legacy behavior: any non-fee-bump transaction is signed.
  - `restrictToTrustlines?: boolean` — shortcut that allows the trustline preset
    (`changeTrust` + the `beginSponsoringFutureReserves` / `endSponsoringFutureReserves`
    sandwich) **and** additionally requires at least one `changeTrust`. When both
    fields are set, the effective allowlist is the union of the two and the
    changeTrust requirement still applies.

  Validation runs after the transaction is parsed and before any Privy round-trip,
  so a disallowed transaction never reaches signing. The existing fee-bump
  rejection is unchanged.

- **New error code `TX_OPERATION_NOT_ALLOWED` (HTTP 403).** Returned when a
  transaction contains an operation outside the allowlist, or is missing a
  `changeTrust` while `restrictToTrustlines` is on. The response carries a `reason`
  naming the offending operation: `{ "code": "TX_OPERATION_NOT_ALLOWED", "success": false, "reason": "..." }`.

## 0.8.0

> **⚠️ BREAKING CHANGES.**
>
> - `<PollarProvider>` props are reshaped: `config` is now `client` (and accepts
>   either a `PollarClient` instance or a `PollarClientConfig`), `styles` moves
>   under `appConfig.styles`, and the remote `/applications/config` fetch is now
>   opt-out by passing `appConfig` (even `{}`). New `ui.renderWallets` slot lets
>   external picker components replace the default Freighter/Albedo list.
> - `@pollar/stellar-wallets-kit-adapter` now **requires** `network` — the
>   `Networks.TESTNET` default is gone. Per-call `networkPassphrase` overrides
>   are rejected if they don't match init.
> - `@pollar/core` external-wallet `submitTx` no longer hits Horizon directly —
>   all submissions route through `/tx/submit`. The same call may now resolve to
>   `pending` instead of `success` / `error` (previously synchronous-only).

### `@pollar/react` — BREAKING

- **`<PollarProvider>` shape**:
  - `config: PollarClientConfig` → `client: PollarClient | PollarClientConfig`. Pass
    the config inline (provider constructs the client) or a pre-built `PollarClient`
    (testing, reusing the client outside React). The client is locked at first render.
  - `styles?: PollarStyles` → moved under `appConfig.styles`.
  - New `appConfig?: PollarConfig`. Presence is the opt-out switch for the remote
    `/applications/config` fetch: if you pass it (even `{}`), no fetch happens and
    missing fields fall back to the defaults baked into `LoginModalTemplate`. If you
    don't pass it, the SDK fetches `/applications/config` on mount (current behavior).
  - New `ui?: { renderWallets?: RenderWalletsSlot }`.
- **Fetch errors are no longer silenced**. Failures of `getAppConfig()` now log via
  `console.error('[PollarProvider] getAppConfig failed', err)` instead of swallowing.
- **Three-level styles merge removed**. The previous
  `{ ...fetched.styles, ...propStyles, providers: { ...remote, ...local } }` merge is
  gone. Either pass `appConfig` (no remote) or don't (full remote). No silent overlay.

### `@pollar/react` — new features

- **`renderWallets` slot.** New `ui.renderWallets?: RenderWalletsSlot` prop on
  `<PollarProvider>`. When provided, replaces the hardcoded Freighter+Albedo buttons
  in the LoginModal wallet picker. The slot receives `{ onConnect, authState }` and
  is expected to render a list of wallet buttons that call `onConnect(walletId)` on
  click. Default behavior is unchanged when the slot is not provided.
- New public types `RenderWalletsProps`, `RenderWalletsSlot` exported from the
  package root.

### Migration

```tsx
// BEFORE (0.7.x)
<PollarProvider config={{ apiKey, walletAdapter }} styles={{ theme: 'dark' }}>

// AFTER (0.8.0) — common case (no remote-config fetch)
<PollarProvider
  client={{ apiKey, walletAdapter }}
  appConfig={{ styles: { theme: 'dark' } }}
>

// AFTER (0.8.0) — keep the remote /applications/config fetch
<PollarProvider client={{ apiKey, walletAdapter }}>

// AFTER (0.8.0) — power user, pre-built client
const client = new PollarClient({ apiKey, walletAdapter });
<PollarProvider client={client} appConfig={{ styles: { theme: 'dark' } }}>
```

### `@pollar/react` — fixes

- **Provider props are read directly in the context value** instead of via a
  stale ref — `<PollarProvider>` now updates without remounting when callers
  swap `adapters` / `ui` references between renders.
- **Timers cleared on unmount** in `<PollarProvider>` and the session change
  effect uses explicit equality so identical sessions don't trigger spurious
  re-renders.

### `@pollar/stellar-wallets-kit-adapter` — BREAKING

- **`network` is now required** on `StellarWalletsKitAdapterOptions` (and on
  `createStellarWalletsKitBundle`). The previous `Networks.TESTNET` default is
  gone — `ensureInit` throws if `network` is missing on first init. The kit is
  a global singleton so picking the network silently would risk signing
  real-looking transactions on the wrong chain. Pass `Networks.TESTNET` or
  `Networks.PUBLIC` explicitly.
- **Per-call `networkPassphrase` overrides are rejected** when they don't match
  the init network. `signTransaction()` / `signAuthEntry()` throw instead of
  silently signing on the wrong chain.

### `@pollar/stellar-wallets-kit-adapter` — new features

- **`<KitWalletPicker>` and `createStellarWalletsKitBundle`** on the new
  `@pollar/stellar-wallets-kit-adapter/picker` subpath. Drop the bundle into
  `<PollarProvider>`'s new `renderWallets` slot to render the full Stellar
  Wallets Kit wallet list (Albedo, Bitget, CactusLink, Fordefi, Freighter,
  Hana, HotWallet, Klever, Lobstr, OneKey, Rabet, xBull, plus any custom
  modules):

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

- **New `picker?: KitPickerOptions`** on `StellarWalletsKitAdapterOptions`:
  `wallets` (subset to show), `order` (`'as-given' | 'installed-first' | 'alphabetical'`),
  `showInstalledOnly`, `labels` (per-id overrides), `layout` (`'grid' | 'list'`),
  `theme` (`{ accent?, mode? }`). The resolver itself ignores `picker` — only
  `<KitWalletPicker>` reads it.

- **Wallet availability uses `ISupportedWallet.isAvailable` directly** (the
  flag the kit already populates from each module's `isAvailable()` probe).
  No second-pass probing per render.

### `@pollar/stellar-wallets-kit-adapter` — fixes

- **Second-init network mismatch is now flagged.** Calling
  `stellarWalletsKit({ network })` a second time with a different network logs
  a clear warning instead of silently keeping the first init's network.

### `@pollar/stellar-wallets-kit-adapter` — packaging

- React is now an **optional peer dependency**. The root export
  (`stellarWalletsKit`) stays headless — consumers that only need the
  `WalletAdapterResolver` continue to work without installing React.
  Only the `/picker` subpath pulls in `react` / `react-dom` / `@pollar/react`.
- Bumped to `0.8.0`. Existing `stellarWalletsKit({ network })`-only consumers
  do not need to change anything beyond making the `network` argument
  explicit if they were relying on the testnet default.

### `@pollar/core` — BREAKING (behavior)

- **`submitTx` always routes through `/tx/submit`.** External wallets no longer
  submit directly to the public RPC; both embedded and external paths now go
  through sdk-api. Wins:
  - end-to-end `tx_records` persistence with full phase lifecycle so the
    developer dashboard can show every tx at
    `/apps/:id/monitor/transactions`,
  - idempotency tracking via `submissionToken` (returned by `signTx`),
  - one response shape (`SUCCESS` / `PENDING` / `FAILED`) shared by both
    flows. External-wallet callers may now observe `pending` where they
    previously only ever got `success` or `error`.

  Cost: ~50–150 ms extra latency vs. the legacy direct-Horizon path.

### `@pollar/core` — new features

- **Proactive token refresh with a visibility-aware scheduler.** Tokens are
  refreshed before they expire instead of on the first 401. The scheduler
  pauses when the tab is hidden and resumes when it becomes visible again, so
  background tabs don't churn refreshes.
- **`onStorageDegrade` subscription** — opt-in telemetry hook on
  `PollarClientConfig` (mirrored on `<PollarProvider>` config). Fires when the
  client falls back from secure storage (e.g. IndexedDB → in-memory) so apps
  can surface the degradation to users / dashboards.
- **Wallet adapter resolver timeout.** `PollarClient` now times out
  `walletAdapter(id)` resolutions so a stuck resolver can't hang the login
  flow indefinitely. The timeout produces a regular auth error that flows
  through the existing error surface.

### `@pollar/core` — fixes

- **Only idempotent methods retry after a post-refresh 401.** The auto-retry
  path previously re-ran any method that returned 401 after a token refresh;
  it now restricts retries to idempotent verbs (`GET`, `HEAD`, `OPTIONS`,
  `PUT`, `DELETE`) so POST/PATCH calls aren't accidentally double-applied
  server-side.
- **Login abort signal threaded through the wallet resolver.** Cancelling a
  login now also cancels the wallet adapter resolution, instead of leaving
  the resolver running until completion.

### `@pollar/privy-adapter` — fixes

- **Self-heal wallet cache on stale entries.** If a cached wallet id no longer
  exists at Privy, the adapter clears the entry and recreates it on the next
  sign instead of repeatedly hitting Privy with a 404.
- **Per-`userId` mutex on `POST /wallets/create`.** Concurrent wallet-creation
  requests for the same user are serialised so the burst doesn't create
  duplicate wallets at Privy.
- **`PrivyClient` construction is coalesced.** Multiple concurrent first calls
  share one client init instead of racing N parallel constructions.
- **Raw error messages dropped from HTTP responses.** Errors from Privy and
  internal stack traces are replaced with a generic message; the full error
  still goes to the server logs. Package marked `"private": false` but
  **server-side only** — importing in a browser bundle leaks credentials.
- **`@privy-io/node` pinned to `~0.18.0`** to avoid surprise 0.19+ behaviour
  changes mid-release.

## 0.7.2

Adds a per-call outcome API so headless callers can `await` a transaction and
inspect the result instead of subscribing to `onTransactionStateChange`. Adds
split `signTx` / `submitTx` for both wallet types, a one-shot atomic path
for embedded flows, and a richer `TransactionState` vocabulary so modal UIs
can render every phase honestly (including the previously-elided "submitted
to network, waiting for ledger" intermediate state). Existing `0.7.x`
consumers that don't render `TransactionState` themselves keep working
unchanged.

### `@pollar/core` — new features

- **`buildTx` and `signAndSubmitTx` now return outcomes.** Their return types
  changed from `Promise<void>` to `Promise<BuildOutcome>` and
  `Promise<SubmitOutcome>` respectively. The state-machine emissions (used by
  `TransactionModal`, `SendModal`, and any consumer subscribed to
  `onTransactionStateChange`) are preserved exactly as before. Callers that
  previously did `await client.signAndSubmitTx(xdr)` and ignored the resolved
  value keep working.
- **`signTx(unsignedXdr)`** and **`submitTx(signedXdr, { submissionToken? })`** —
  split-flow primitives that return `SignOutcome` / `SubmitOutcome`. External
  wallets sign locally via the adapter and submit directly to Stellar RPC.
  Embedded wallets go through new sdk-api endpoints (`/tx/sign`,
  `/tx/submit`) so the wallet-service tracks the lifecycle and enforces
  idempotency by `submissionToken` (mapped to `idempotencyKey` server-side).
- **`buildAndSignAndSubmitTx(operation, params, options?)`** and its alias
  **`runTx(...)`** — one method that picks the optimal path per wallet type:
  - External wallets: composes `buildTx + signAndSubmitTx` client-side,
    preserving `building → signing → success` state-machine transitions.
  - Embedded wallets: single round-trip to `/tx/build-sign-submit`. The
    signed XDR never leaves the backend. Skips intermediate state-machine
    transitions — if you need granular UI feedback, use `buildTx`, `signTx`,
    `submitTx` separately instead.
- New result types: `BuildOutcome`, `SignOutcome`, `SubmitOutcome`,
  `TxSignBody`, `TxSignContent`, `TxSubmitSignedBody`,
  `TxBuildSignSubmitBody`, `TxBuildSignSubmitContent`. OpenAPI schema
  regenerated against `sdk-api` — adds `/tx/sign`, `/tx/submit`,
  `/tx/build-sign-submit` paths.

### `@pollar/react` — new features

- **Context exposes the new methods.** `usePollar()` now returns `signTx`,
  `submitTx`, `buildAndSignAndSubmitTx`, and `runTx` in addition to the
  existing `buildTx` / `signAndSubmitTx`. Return types match the core SDK.
- **`usePollarAdapter` returns outcomes.** `WrappedAdapter<T>` methods now
  resolve to `Promise<SubmitOutcome>` instead of `Promise<void>`. Adapter
  callers can inspect `result.status` to branch on `success` / `pending` /
  `error` without subscribing to the global state.

### `TransactionState` vocabulary

The `TransactionState` discriminated union grew from 6 step values to 11:

**Added**:

- `signing` (already existed but now emitted by `signTx` directly, not just `signAndSubmitTx`)
- `signed` — signed XDR in hand, waiting for `submitTx`
- `submitting` — pushing signed XDR to the network
- `submitted` — Horizon ack received, ledger confirmation pending (previously misreported as `success`)
- `signing-submitting` — compound state for `signAndSubmitTx` embedded (atomic `/tx/sign-and-send` round-trip — the SDK can't observe the sign/submit boundary inside)
- `building-signing-submitting` — compound state for `runTx` / `buildAndSignAndSubmitTx` embedded (atomic `/tx/build-sign-submit` round-trip)

**Changed**:

- `error` now carries a required `phase: TxErrorPhase` discriminator so modals can offer "retry from this step" and label which phase failed.
- `external?: true` flag removed from the union — it was an internal discriminator that became unnecessary once `buildData` was threaded through every transition. Custom UIs that read `state.external` should branch on the presence of `state.buildData` instead.

### Migration notes

- **No breaking runtime behavior for 0.5 / 0.6 / 0.7.1 consumers.** Existing
  `await client.signAndSubmitTx(xdr)` calls keep working — only the resolved
  value is different (was `void`, is now `SubmitOutcome`), which is fine for
  callers that ignore it.
- If you previously annotated `Promise<void>` explicitly somewhere
  (`const p: Promise<void> = client.signAndSubmitTx(...)`), TypeScript will
  flag it after upgrading. Drop the annotation or update it to
  `Promise<SubmitOutcome>`.
- **If you render `TransactionState` in a custom UI** (not using the built-in
  `TransactionModal` / `SendModal`): your exhaustive `switch (state.step)`
  will produce a TypeScript error after upgrading because it doesn't cover
  the 5 new step values. Add cases for `signed`, `submitting`, `submitted`,
  `signing-submitting`, `building-signing-submitting` — or add a `default`
  branch for forward compatibility. At runtime, an unhandled step just
  means your modal won't render anything for it; no error is thrown.
- **`state.external` removed.** If you keyed UI off it, switch to
  `'buildData' in state ? state.buildData : null` (the same buildData
  threading the SDK uses internally).
- The built-in `TransactionModal` and `SendModal` already handle every new
  state — if you use them as-is, no UI changes needed.

## 0.7.1

Patch release on top of 0.7.0 — adds a distribution-rules surface to `@pollar/core` and
`@pollar/react`, and fixes the auto-retry path that silently broke for any request with
a body (POST/PUT/PATCH) once the original `Request.body` stream had been consumed by
`fetch()`.

### `@pollar/core` — new features

- **Distribution rules.** Two new endpoints on `PollarClient`:
  - `listDistributionRules(): Promise<DistributionRule[]>` — returns the rules visible
    to the calling sdk-user, each decorated with `claimable: boolean` and (when not
    claimable) a `reason` `ErrorCode` the UI maps to a friendly message.
  - `claimDistributionRule({ ruleId }): Promise<DistributionClaimContent>` — claims a
    rule for the authenticated user and returns the Stellar tx hash once the payment
    is submitted.
- New types: `DistributionRule`, `RulePeriod`, `DistributionClaimBody`,
  `DistributionClaimContent`, `DistributionRulesState`.
- OpenAPI schema regenerated against `sdk-api` — adds `/distribution/rules` and
  `/distribution/claim` paths and refreshes the `409` envelope shape on existing
  operations.

### `@pollar/core` — fixes

- **Auto-retry on `401` / DPoP nonce challenge now works for POST/PUT/PATCH.** The
  previous implementation called `originalRequest.clone()` inside `_retryRequest`,
  which throws `Request body is already used` once `fetch()` has consumed the body
  stream — meaning every request with a body silently failed to retry after a refresh
  or a `use_dpop_nonce` challenge. `onRequest` now snapshots the body into a
  `WeakMap<Request, ArrayBuffer>` _before_ `fetch` disturbs it, and `_retryRequest`
  builds a brand-new `Request` with the cached body, fresh headers, and a fresh DPoP
  proof. The `X-Pollar-Retried` header guard was dropped — `openapi-fetch` only runs
  `onResponse` once per request, so it was redundant.
- `buildTx` no longer swallows its catch silently; the underlying error is logged via
  `console.error` before the transaction state flips to `error`.

### `@pollar/react` — new features

- **New: `DistributionRulesModal`.** Drop-in UI that lists every distribution rule
  available to the logged-in user, with a per-row claim button. Handles loading,
  empty / error states, per-row `claiming` spinner, per-row claim errors, and a
  "claimed" badge once a claim succeeds. Available via the new
  `openDistributionRulesModal()` action on `usePollar()`. The pure presentational
  `DistributionRulesModalTemplate` is exported alongside for consumers who want to swap
  the chrome while keeping the wiring.

### Internal infra

- New `stellar-wallets-kit-adapter:publish` script in the root `package.json` so the
  adapter ships through the same `npm publish --access public` path as the other
  packages.
- Removed stale top-level `yalc.lock`.

## 0.7.0

> **⚠️ BREAKING CHANGE.** This release ships sender-constrained tokens via DPoP (RFC 9449). The persisted session shape,
> the storage namespace, the `Authorization` scheme, and the `AuthState.session` type all change. Sessions written by
> 0.6.x are invalidated — every user re-logs in once. The full threat model and residual-risk write-up will live at
> [docs.pollar.xyz](https://docs.pollar.xyz).

### Why

The 0.6.x SDK persisted access + refresh tokens and PII (email, names, avatar, providers) in `localStorage`. Any XSS in
any consumer page meant full account takeover and a 30-day refresh window. 0.7.0 mitigates that by:

1. **Binding tokens to a per-session keypair** (DPoP). A token stolen out of `localStorage` is useless without the
   corresponding private key — which is non-extractable on web and Keychain/Keystore-backed on native.
2. **Removing PII from storage entirely** — held in memory only, fetched after auth.
3. **Rotating refresh tokens single-use** with family revocation on reuse.

We did _not_ move the refresh token to an HttpOnly cookie because that requires `SameSite=None; Secure` cross-domain
cookies, which Safari ITP and Firefox ETP block by default — fatal for an SDK that runs on arbitrary consumer domains.

### Server requirement

This SDK requires `sdk-api` ≥ Phase 5 (DPoP middleware + `cnf.jkt` issuance + `POST /v1/auth/refresh`). Older API
deployments will reject DPoP-bound requests with `401 SDK_AUTH_DPOP_REQUIRED`. Coordinate the API deploy before bumping
the SDK in consumers.

The session-lifecycle endpoints (`POST /v1/auth/logout`, `GET /v1/auth/sessions`,
`DELETE /v1/auth/sessions/{familyId}`) and the stripped SSE payload land in the same server release. Earlier `sdk-api`
deployments return 404 on the new paths; the SDK's `logout()` continues to clear local state even when the server call
fails.

### Breaking changes

- **Persisted session shape** — the `data.{mail,first_name,last_name,avatar,providers}` subtree is no longer written to
  storage. PII now lives in memory on `PollarClient`, accessible via `client.getUserProfile()`. **Old `pollar:session`
  blobs from 0.6.x are invalid against the new validator and are silently dropped — every user re-logs in once.**
- **Storage namespace** — keys moved from `pollar:session` and `pollar:walletType` to `pollar:${apiKeyHash}:session` and
  `pollar:${apiKeyHash}:walletType` so multiple SDK instances on the same origin don't collide.
- **`AuthState.authenticated.session` type** changed from `PollarApplicationConfigContent` to `PollarPersistedSession`.
  Code that read `authState.session.data.mail` (or any other `data.*` field) breaks at compile time. Migrate to
  `client.getUserProfile()`.
- **`Authorization` scheme** changed from `Bearer <AT>` to `DPoP <AT>` for any token issued with `dpopJwk` in the login
  request. Tokens issued without `dpopJwk` keep the legacy `Bearer` path (compat hatch during rollout).
- **HTTPS required** — DPoP needs `SubtleCrypto` and `crypto.randomUUID`, both of which require a secure context. The
  SDK fails fast on HTTP origins. In React Native, import `react-native-get-random-values` at app entry.
- **React Native users must inject storage** — `defaultStorage()` only autodetects `localStorage`. RN apps pass
  `createSecureStoreAdapter()` (Expo) or `createKeychainAdapter()` (`react-native-keychain`).
- **`PollarClient.logout()` returns `Promise<void>`** (was `void`). Existing fire-and-forget call sites keep working,
  but consumers that want to observe the server-side revocation must now `await` the call.
- **SSE session-status payload trimmed** — `/auth/session/status/{clientSessionId}` no longer emits `user.id` or
  `data.*`. Identity data is delivered exclusively through the authenticated `/auth/login` response. Code that read PII
  from the SSE stream must migrate to `client.getUserProfile()` after login completes.
- **Adapter types renamed** — `EscrowFn` → `AdapterFn` and `EscrowAdapter` → `PollarAdapter` in `@pollar/core`. The
  `PollarAdapters` umbrella type keeps its name but now indexes `PollarAdapter` instead of `EscrowAdapter`. Consumers
  who imported `EscrowFn` / `EscrowAdapter` (introduced in 0.5.3) must rename their imports. The runtime contract is
  unchanged — only the type names move — so the migration is mechanical.

### `@pollar/core` — new features

- **Pluggable `Storage` adapter.** `defaultStorage()` autodetects `localStorage` on web with in-memory fallback for SSR,
  private browsing, sandboxed iframes, and quota errors. New sub-path exports for native:
  - `@pollar/core/adapters/expo` → `createSecureStoreAdapter()` (default
    `keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` so iCloud Keychain backup can't exfiltrate the key)
  - `@pollar/core/adapters/react-native-keychain` → `createKeychainAdapter()`
- **Pluggable `KeyManager`.** Per-session ECDSA P-256 keypair backing every DPoP proof.
  - `WebCryptoKeyManager` — `subtle.generateKey({extractable: false})`, `CryptoKeyPair` persisted in IndexedDB store
    `pollar-keys`. Private key bytes never leave the browser's crypto context.
  - `NobleKeyManager` — `@noble/curves` p256 + `@noble/hashes` sha256. Private scalar (32 bytes) stored through the
    injected `Storage` adapter.
  - `defaultKeyManager(storage, apiKeyHash)` — picks WebCrypto if `subtle.generateKey` exists, else Noble.
- **DPoP proof builder.** `buildProof({htm, htu, accessToken?, nonce?}, keyManager)` produces a compact JWS that
  consumers can attach to outgoing requests. Cross-validated against `jose` 5.x.
- **`normalizeHtu(url)`** — RFC 9449 §4.3 + RFC 3986 §6.2 canonicalization (lowercase scheme/host, default port elision,
  trailing slash preserved, query/fragment/userinfo stripped, IPv6 brackets preserved).
- **`computeJwkThumbprint(jwk)`** — RFC 7638 thumbprint matching `jose.calculateJwkThumbprint`.
- **Race-safe `client.refresh()`** — singleton in-flight promise; concurrent 401 retries coalesce into one
  `/v1/auth/refresh` call.
- **Auto-refresh on 401.** Request middleware retries once after a successful refresh; second 401 propagates and clears
  the session.
- **`DPoP-Nonce` rotation tracking.** Server-issued nonces are captured from response headers and threaded into
  subsequent proofs; `use_dpop_nonce` challenges trigger an automatic retry.
- **`PollarClient.destroy()`** — detaches the cross-tab `storage` listener and aborts in-flight logins. Fixes a
  long-standing memory leak.
- **`getUserProfile()`** — returns the in-memory `PollarUserProfile` (email, names, avatar, providers). `null` until
  `/auth/login` completes; never written to storage.
- **`onStorageDegrade` callback** — notified the first time `localStorage` falls back to in-memory mode, for telemetry.
- **Server-side logout.** `PollarClient.logout({ everywhere? })` now calls `POST /v1/auth/logout` to revoke the
  refresh-token family on the server before clearing local storage. Server revocation is best-effort: a failed POST
  still clears local state, the orphan refresh token then sits unused until its natural expiry. Pass `everywhere: true`
  to revoke every active session for the user; the `logoutEverywhere()` shorthand wraps that case.
- **Sessions list + revoke.** `PollarClient.listSessions()` returns `SessionInfo[]` (one entry per active refresh-token
  family) and `PollarClient.revokeSession(familyId)` revokes a specific one. Each row carries `familyId`, `createdAt`,
  `lastUsedAt`, `userAgent`, `ipHash`, `deviceLabel`, `expiresAt`, plus a `current: boolean` flag identifying the local
  session. Revoking the current family does not immediately clear local state — the next 401 will trigger an automatic
  refresh, which fails (family revoked) and clears the session.
- **`PollarClientConfig.deviceLabel`** — optional UI-friendly label sent at `/auth/login` time and recorded on the
  server-side refresh-token row so the sessions list can show "iPhone — Safari" instead of the raw user agent.
- **OAuth popup hardening** — `loginOAuth` severs `window.opener` after opening the popup and after each navigation;
  the popup-blocked fallback uses `noopener,noreferrer`. Cross-origin pages opened by the popup can no longer
  navigate back into the parent.
- **Exponential backoff on the session-status SSE stream** — `streamUntilFound` doubles its retry delay on consecutive
  failures (200 ms → 5 s) and resets the floor on any successful chunk. The happy path is unchanged.
- **Pluggable wallet-adapter resolver.** `PollarClientConfig.walletAdapter?: WalletAdapterResolver` lets consumers
  inject external wallet implementations (Stellar Wallets Kit, custom modules, hardware wallets) without bundling
  them into `@pollar/core`. The resolver is invoked lazily on connect with the requested wallet id and returns a
  `WalletAdapter` (sync or `Promise`). When omitted, only the built-in `freighter` / `albedo` adapters are reachable.
- **New `WalletId` type.** `WalletId = WalletType | (string & {})` widens the accepted wallet identifier from the
  internal enum to any opaque string id (e.g. `'xbull'`, `'lobstr'`, `'walletconnect'`) used by external adapter
  packages, while keeping autocomplete on the enum values. `WalletAdapter.type` was widened from `WalletType` to
  `WalletId` accordingly — relevant only to consumers who implement custom adapters.
- New exports: `Storage`, `KeyManager`, `PublicEcJwk`, `PollarPersistedSession`, `PollarUserProfile`,
  `OnStorageDegrade`, `BuildProofArgs`, `SessionInfo`, `WalletId`, `WalletAdapterResolver`.

### `@pollar/core` — fixes

- **Drop `userId` from `[PollarClient] Session stored` log** — leaked user identity to console / DevTools.
- **Cross-tab `storage` event listener** is now removed in `destroy()`. Previously leaked one closure per `PollarClient`
  instance.
- **`signAndSubmitTx` no longer reads `data.providers.wallet.address`** — that field is identical to `wallet.publicKey`
  for external wallets, and the latter is now the single source of truth.

### `@pollar/react`

- **`PollarClientConfig` extension threads through `PollarProvider`** — `storage`, `keyManager`, and `onStorageDegrade`
  can be passed via the provider's `config` prop.
- **`sessionState` type narrowed** — context value's session is now `PollarPersistedSession | null`. Consumers reading
  `sessionState.data.*` need to migrate to `pollarClient.getUserProfile()`.
- **`walletAddress` simplified** — for both external and embedded wallets, derived from
  `sessionState.wallet.publicKey`.
- **New: `SessionsModal`** — drop-in active-sessions UI. Lists every refresh-token family for the current user with
  device metadata, marks the local session, and offers per-row revoke + a "Sign out everywhere" button. Available via
  the new `openSessionsModal()` action on `usePollar()`. The pure presentational `SessionsModalTemplate` is exported
  for consumers who want to swap the chrome while keeping the wiring.

### `@pollar/privy-adapter` — new package

Stateless HTTP proxy that lets `sdk-api` sign Stellar transactions through a Privy server-wallet account without the
Privy app secret leaving the integrator's infrastructure. Runs as a sidecar to `sdk-api`; Privy is treated as a remote
signer reached over an authenticated localhost-style channel rather than a client-side dependency.

- `createPollarPrivyAdapter(config)` boots a Hono server (default port `3001`) exposing
  `POST /wallets/create`, `POST /wallets/sign`, `GET /wallets/:userId/address`, and `GET /health`. Returns `{ start, stop }`
  for lifecycle control.
- Bearer auth via `pollarApiSecret` on every `/wallets/*` route; configurable body-size cap (`maxBodyBytes`, default
  64 KiB) and per-request timeout (`requestTimeoutMs`, default 10 s).
- Per-userId wallet-address LRU cache (1 000 entries, 10 min TTL) so repeated sign calls don't hit Privy on the hot path.
- Maps Pollar `userId` → Privy DID through `custom_auth` linked accounts so wallets are namespaced per Pollar tenant.
- Stable error envelope: discriminated `SuccessCode` / `ErrorCode` enums (`VALIDATION_ERROR`,
  `INTERNAL_SERVER_ERROR`, …), shared response middleware, optional `onError(error, ctx)` hook for upstream telemetry.
- Dependencies: `@privy-io/node`, `@stellar/stellar-sdk@^15`, `hono`, `@hono/node-server`, `lru-cache`, `zod`. Node ≥ 20.

### `@pollar/stellar-wallets-kit-adapter` — new package

Plugs [Stellar Wallets Kit](https://stellarwalletskit.dev) into Pollar so additional wallet modules (xBull, Lobstr,
Rabet, Albedo, Freighter, Hana, Klever, Bitget, CactusLink, Fordefi, HotWallet, OneKey, and opt-in Ledger / Trezor /
WalletConnect) become reachable through Pollar's `WalletAdapter` contract without bundling the kit into `@pollar/core`.

- `stellarWalletsKit(options?): WalletAdapterResolver` — factory you hand to `PollarClientConfig.walletAdapter`.
  Options: `network` (defaults to `Networks.TESTNET`) and `modules` (defaults to the 12 zero-setup modules; pass an
  explicit list to add Ledger / Trezor / WalletConnect, which need extra wiring).
- `StellarWalletsKitAdapter` class — direct `WalletAdapter` implementation that delegates `connect` / `signTransaction` /
  `signAuthEntry` to the kit, calling `setWallet(id)` before each operation so a single `StellarWalletsKit.init(...)`
  can drive many modules.
- One-shot lazy `init` — the kit is initialised the first time the resolver is invoked, so importing the package has
  no startup cost.
- Peer deps: `@creit.tech/stellar-wallets-kit@^2.0.0` and `@pollar/core@*`. The kit is **not** bundled; consumers bring
  the version they want.

### Internal infra

- New direct dep in `@pollar/core`: `@noble/curves@~1.9.7` (pinned to patch range; supply-chain-conscious — the
  package publishes npm provenance / sigstore signatures). `@noble/hashes@1.8.0` is pulled transitively through
  `@noble/curves` and used by the Noble key-manager / DPoP proof builder.
- New optional peer deps: `expo-secure-store >=12`, `react-native-keychain >=8`. Both marked
  `peerDependenciesMeta.optional=true`; web users never see them.
- `tsup` build now produces three entries: `dist/index`, `dist/adapters/expo-secure-store`,
  `dist/adapters/react-native-keychain`. Adapters are dynamic-imported so web bundlers strip the RN deps entirely.

### Migration guide

**Web (most consumers):**

```ts
// 0.6.x
import { PollarClient } from '@pollar/core';

const client = new PollarClient({ apiKey });

// 0.7.x — same code; storage and keyManager autodetect on web.
const client = new PollarClient({ apiKey });
```

If you read PII off the session, switch to:

```ts
// before
const email = pollarClient.session?.data?.mail;

// after
const email = pollarClient.getUserProfile()?.mail;
```

**React Native (Expo):**

```ts
import { PollarClient } from '@pollar/core';
import { createSecureStoreAdapter } from '@pollar/core/adapters/expo';
import 'react-native-get-random-values'; // at app entry

const storage = await createSecureStoreAdapter();
const client = new PollarClient({ apiKey, storage });
```

**React Native (`react-native-keychain`):**

```ts
import { createKeychainAdapter } from '@pollar/core/adapters/react-native-keychain';

const storage = await createKeychainAdapter();
const client = new PollarClient({ apiKey, storage });
```

### Known limitations

- The in-memory `jti` replay cache is per-process. Multi-pod API deployments need a Redis-backed cache before any
  meaningful traffic — under load with N pods, a captured proof is replayable up to N times within the `iat` window.
- Native key material is bytes-in-Keychain, not Secure-Enclave/StrongBox-bound. A device-level compromise (jailbreak /
  root) can still exfiltrate the key. A hardware-backed `KeyManager` is on the roadmap for a future release.
- The in-flight access token survives until its natural TTL (≤10 min for DPoP-bound tokens) after `logout()`. A
  Redis-backed jti denylist on `sdk-api` would invalidate it instantly; until that's wired up, the refresh-token
  revocation alone closes the long-tail window.
- Refresh-token cleanup is not automated — expired rows accumulate in `refresh_tokens`. A scheduled
  `DELETE FROM refresh_tokens WHERE expires_at < now()` job is recommended; trivial to write but intentionally left to
  deploy operations to schedule.

## 0.6.0

### `@pollar/react`

#### New features

- **New:** `SendModal` — full send flow within a single modal: asset picker (grouped by app-enabled vs. other), amount
  input with available balance hint, destination address, and inline transaction status (build → sign → success/error)
  without opening a secondary modal
- **New:** `ReceiveModal` — displays the connected wallet address as a QR code with copy-to-clipboard support; no
  external QR dependency required for consumers
- **New:** `TxStatusView` — shared transaction status component extracted from `TransactionModal` and reused by
  `SendModal`; renders the full build/sign/success/error lifecycle with XDR toggle, hash copy, and explorer link
- **New:** `WalletButton` dropdown now includes **Send** and **Receive** actions that open the respective modals
  directly
- **New:** Inline transaction spinner in `WalletButton` — a small animated arc appears to the right of the wallet
  address during in-progress transactions; button width and layout are unaffected
- **New:** `TxHistoryModal` auto-fetches transaction history on open (first page, offset 0)
- **New:** ESLint configuration (`eslint.config.mjs`) with `typescript-eslint` and `eslint-plugin-react-hooks` — covers
  both TypeScript and React hooks rules across the package

#### Breaking changes — context API renames

The following names exported from `usePollar()` have been renamed for consistency and clarity:

| Before                 | After                  |
| ---------------------- | ---------------------- |
| `transaction`          | `tx`                   |
| `openTransactionModal` | `openTxModal`          |
| `config`               | `appConfig`            |
| `openRampWidget`       | `openRampModal`        |
| `refreshBalance`       | `refreshWalletBalance` |

#### Improvements

- **Perf:** `getClient` and `refreshWalletBalance` are now wrapped in `useCallback` with stable deps — consumers can
  safely include them in `useEffect` dependency arrays without triggering unnecessary re-runs
- **Perf:** `adapters` prop uses a `useRef` pattern inside the provider — prevents `useMemo` from recomputing the
  context value when the consumer passes an unstable `adapters` reference
- **Refactor:** Context value object reorganized by domain (session, auth, transactions, wallet balance, network, KYC,
  ramp, config) with inline comments
- **Fix:** `TransactionModal` no longer auto-opens when transaction state changes — call `openTxModal()` explicitly when
  needed
- **Fix:** QR code rendering does not require consumers to install any additional package — `qr.js` is bundled and the
  `react-qr-code` source is vendored internally

## 0.5.3

### `@pollar/core`

- **New:** `EscrowFn`, `EscrowAdapter`, and `PollarAdapters` types — generic adapter contract for wrapping external
  signing functions (e.g. Trustless Work SDK)

### `@pollar/react`

- **New:** `adapters` prop on `PollarProvider` — accepts any named set of adapters; adapter functions receive params,
  return an unsigned XDR, and Pollar handles signing and submission automatically
- **New:** `createPollarAdapterHook(key)` — factory that generates a fully-typed hook (e.g. `usePollarEscrow`) mirroring
  the adapter's API with automatic XDR signing built in
- **New:** Explorer link on each row in `TxHistoryModal` — opens the transaction on `stellar.expert` with the correct
  network (testnet/mainnet)
- **Fix:** Unified CSS variables and base class across all modals via `shared.css` — eliminates duplicated style
  declarations
- **Fix:** Transaction explorer URL in `TransactionModal` now correctly resolves network from
  `buildData.summary.network` before falling back to context network

## 0.5.2

### `@pollar/core`

- **Refactor:** `client.ts` — internal improvements and minor API adjustments
- **New:** Additional type exports in `types.ts`
- **Fix:** `schema.d.ts` updated to reflect latest API spec

### `@pollar/react`

- **Refactor:** `WalletButton` split into logic and template layers — `WalletButton.tsx` handles state and behavior,
  `WalletButtonTemplate.tsx` handles rendering only
- **Refactor:** `WalletBalanceModal` split into logic and template layers — `WalletBalanceModalTemplate.tsx` added as a
  pure presentational component
- **Refactor:** `TransactionModal` and `TransactionModalTemplate` updated
- **Fix:** `tsup.config.ts` — replaced `import pkg from './package.json'` with `readFileSync` to resolve `TS2732` error;
  replaced unsupported `jsx` option with `esbuildOptions`
- **Fix:** `tsconfig.json` — added `resolveJsonModule: true`
- **Refactor:** `context.tsx` and `index.ts` updated to export new template components and types
- **New:** `WalletBalanceModalTemplate`, `WalletButtonTemplate` exported from `@pollar/react`

### Docs

- **New:** `docs/1 Pollar react.md` — full API reference for `@pollar/react`: `PollarProvider`, `usePollar()`, all modal
  entry points, components, and template components
- **New:** `docs/2 Pollar core.md` — full API reference for `@pollar/core`: `PollarClient` constructor, auth flows,
  transactions, wallet balance, tx history, KYC, ramps, and all exported types

## 0.5.1

### `@pollar/core`

- **New:** External wallet support (Freighter, Albedo, etc.) — users can now sign and submit transactions directly from
  their own wallet without Pollar holding the keys
- **Refactor:** `signAndSubmitTx()` now handles both embedded (social/email login) and external wallet flows —
  `signAndSubmitExternalTx()` removed
- **Fix:** Connecting with an external wallet no longer triggers embedded wallet creation on the backend

### `@pollar/react`

- **Refactor:** `TransactionModal` UI updates — design improvements to the modal layout and styles
- **Refactor:** `signAndSubmitExternalTx` removed from context; consumers use `signAndSubmitTx` for all flows

## 0.5.0

### `@pollar/core`

- **New:** `getKycProviders(country)` — fetches available KYC providers for a given country _(not yet implemented on
  backend)_
- **New:** `resolveKyc(providerId, level)` — starts a KYC session or returns `alreadyApproved` if the user is already
  verified _(not yet implemented on backend)_
- **New:** `pollKycStatus(providerId, options)` — polls KYC verification result with configurable interval and timeout
  _(not yet implemented on backend)_
- **New:** `getRampsQuote(params)` — fetches on/off-ramp quotes from available providers _(not yet implemented on
  backend)_
- **New:** `createOnRamp(body)` — initiates an on-ramp transaction and returns payment instructions _(not yet
  implemented on backend)_
- **New:** `fetchTxHistory(params)` — fetches paginated transaction history for the authenticated user
- **New:** `getBalance()` — fetches Stellar account balances via `StellarClient`
- **New:** Types: `KycProvider`, `KycStatus`, `KycStartResponse`, `RampDirection`, `RampQuote`, `PaymentInstructions`,
  `RampsOnrampBody`, `TxHistoryRecord`, `TxHistoryState`, `WalletBalanceRecord`, `WalletBalanceContent`
- **Refactor:** `transaction` and `txHistory` state now managed inside `PollarClient` and exposed via `onStateChange` —
  consumers no longer need to track these externally
- **Refactor:** `helpers.ts` removed; logic inlined into `client.ts`

### `@pollar/react`

- **New:** `KycModal` — full identity verification flow: provider selection, iframe/form verification, status polling,
  and result display with `KycStatus` badge _(UI only — backend not yet implemented, uses mock data)_
- **New:** `RampWidget` — buy/sell crypto UI: direction tabs, amount/currency/country inputs, provider route selection,
  and payment instructions display _(UI only — backend not yet implemented, uses mock data)_
- **New:** `TxHistoryModal` — paginated transaction history with refresh and prev/next pagination
- **New:** `WalletBalanceModal` — displays Stellar account balances with refresh support
- **New:** `shared.css` — single source of truth for shared modal styles: `@keyframes`, `.pollar-overlay`, header
  layout, close button, refresh button, primary/secondary buttons, spinner, empty/error states, footer, and status
  banner — eliminates duplicate CSS across all modals
- **Refactor:** `context.tsx` exposes `txHistory`, `transaction`, `getBalance`, and `walletAddress` directly from the
  provider — no more redundant state in consuming components
- **Refactor:** All modal CSS files cleaned up to remove duplicates; each modal only defines styles unique to it
- **Fix:** `PollarModalFooter` and `ModalStatusBanner` now reliably styled in any modal, independent of whether
  `LoginModal` CSS is loaded

## 0.4.5

### `@pollar/core`

- **Refactor:** Auth flow functions extracted from `client.ts` into `src/client/auth/` folder (`authenticate.ts`,
  `emailFlow.ts`, `oauthFlow.ts`, `walletFlow.ts`, `deps.ts`)
- **New:** `AUTH_ERROR_CODES` constant and `AuthErrorCode` type exported from `@pollar/core` — covers
  `SESSION_CREATE_FAILED`, `EMAIL_SEND_FAILED`, `EMAIL_VERIFY_FAILED`, `EMAIL_CODE_EXPIRED`, `EMAIL_CODE_INVALID`,
  `AUTH_FAILED`, `WALLET_CONNECT_FAILED`, `WALLET_AUTH_FAILED`, `UNEXPECTED_ERROR`
- **New:** `AuthState` error step now includes `errorCode: AuthErrorCode` and optional `clientSessionId`/`email` for
  retryable email code errors
- **New:** `login(options: PollarLoginOptions)` unified entry point on `PollarClient` — routes to email, OAuth, or
  wallet flow
- **Fix:** `cancelLogin()` now always resets auth state to `idle`, making back navigation reliable from any step
- **Fix:** `verifyEmailCode()` now works from `error` state when `errorCode` is `EMAIL_CODE_INVALID` or
  `EMAIL_CODE_EXPIRED`, enabling retries without restarting the flow
- **Fix:** Email code verification correctly extracts error codes from 4xx response bodies (`error.error`) in addition
  to 200 response bodies
- **New:** `initOAuthSession()` split from `loginOAuth()` — session creation is now a separate callable step (mirrors
  `initEmailSession`)

### `@pollar/react`

- **Change:** `beginEmailLogin()` no longer called on modal open — session is created on email submit instead, reducing
  unnecessary API calls
- **New:** Back button (←) on the email code input screen — cancels the flow and returns to the main login screen
- **Fix:** `EMAIL_CODE_INVALID` and `EMAIL_CODE_EXPIRED` errors keep the code input visible so the user can retry
  without dismissing the modal
- **Fix:** Retry button hidden when error is `EMAIL_CODE_INVALID` or `EMAIL_CODE_EXPIRED` (user retries inline)
- **Fix:** Code input fields are cleared automatically on `EMAIL_CODE_INVALID` so the user can enter a new code

## 0.4.4

- Fix OAuth popup blocked on Safari/Brave iOS: `window.open` is now called before any `await` to preserve the user
  gesture context

## 0.4.3

- Authentication via Google, GitHub, Email OTP, Stellar wallets
- PollarClient with transaction building and submission
- StellarClient for Horizon queries
- React provider, hook, and WalletButton component
- Typed event system for state management

## 0.3.x

- Initial SDK structure and Pollar API integration
- Basic authentication flows

## 0.2.x

- Monorepo setup with Turborepo
- Core package scaffolding

# `@pollar` smoke tests

Quick, self-contained scripts that exercise the SDK. They are NOT a substitute for
unit tests - they are regression guards for the critical paths (DPoP proof
construction, refresh singleton, session lifecycle, KeyManager initialization,
signing, ramps, KYC, cards and the modals around them).

Most files import the **built** packages (`packages/*/dist`), not `src/`. A few
(`smoke-card-stage`, `smoke-registration-fix`, `smoke-provider-registration`, `smoke-form-fields`,
`smoke-email-code-input`, `smoke-kyc-modal`, `smoke-cosign-modal`, `smoke-earn-review`,
`smoke-rn-kyc`, `smoke-rn-ramp`, `smoke-rn-bridge-modal`, `smoke-rn-modal-options`, `smoke-clipboard-explorer`) transpile the component sources on
the fly with `typescript`.

## How to run

From the repo root:

```bash
# Run all smoke tests. `pretest:smoke` runs `npm run build` first.
npm run test:smoke
```

The other suites, also part of CI:

```bash
# The unit tests of @pollar/core in packages/core/tests (node:test, no build needed).
npm run test:unit
# The jest suite of @pollar/react-native (reads the built @pollar/core).
npm run test:native
# The type check of the example apps (reads the built packages).
npm run test:examples
```

`packages/privy-adapter` and `packages/privy-server-adapter` have suites of their
own (`npm test --workspace <name>`); CI does not run them.

To run an individual file (build first with `npm run build` when it reads `dist/`):

```bash
node tests/smoke-keys.cjs
node tests/smoke-client.cjs
node tests/smoke-providers.cjs
node tests/smoke-session-races.cjs
```

`npm run test:smoke` is `tests/run-smoke.cjs`, which holds the list and stops at the
first file that fails. It runs, in order: `smoke-keys`, `smoke-client`, `smoke-api-v3`,
`smoke-wallet-less`, `smoke-rail-wallets`, `smoke-send-payment`, `smoke-solana-swap`, `smoke-solana-earn-swap`,
`smoke-earn-review`, `smoke-tx-review`, `smoke-card-funding-solana`, `smoke-bridge`, `smoke-bridge-modal`,
`smoke-rn-bridge-modal`, `smoke-send-create-account`, `smoke-cosign`,
`smoke-cosign-third-party`, `smoke-cosign-modal`, `smoke-providers`, `smoke-session-races`, `smoke-resume`,
`smoke-lifecycle` (with `--expose-gc`), `smoke-invariants`, `smoke-cross-document`,
`smoke-react`, `smoke-react-suspense`, `smoke-card-secrets`, `smoke-card-stage`, `smoke-registration-fix`, `smoke-provider-registration`,
`smoke-form-fields`, `smoke-kyc`, `smoke-kyc-modal`, `smoke-email-code-input`, `smoke-login-modal`,
`smoke-passkey`, `smoke-rn-kyc`, `smoke-rn-adapters`, `smoke-wallet-adapters`, `smoke-rn-ramp`, `smoke-rn-modal-options`, `smoke-ramp-chain-types`, `smoke-template-props`,
`smoke-ramp-client`, `smoke-ramp-stellar-signing`, `smoke-ramp-widget`,
`smoke-modal-options`, `smoke-host-modal-portal`, `smoke-modal-keyboard`, `smoke-modal-details`,
`smoke-clipboard-explorer`,
`smoke-custom-ramp`, the
`test:custom-ramp-example` type check, `smoke-migrate` and `check-comment-ascii`.

## What each file covers

### Session, keys and requests

#### `smoke-keys.cjs`

`KeyManager` low-level behavior:

- `getPublicJwk`, `sign`, `getThumbprint` auto-init the manager if `init()`
  has not been called yet (guards an OAuth flow that calls `getPublicJwk`
  before `_initialize` resolves)
- Concurrent `init()` calls share one in-flight promise (no double work)
- `reset()` clears state and the next call generates a fresh keypair
- RFC 7638 thumbprint matches `jose.calculateJwkThumbprint` byte-for-byte
- base64url roundtrip with edge cases (empty, 0xff, multi-byte)
- htu normalization round-trip across IPv6, default ports, trailing slashes

#### `smoke-client.cjs`

`PollarClient` request-path behavior:

- `client.ready()` resolves after the keypair is initialized and any persisted
  session restored
- Authenticated requests carry `Authorization: DPoP <AT>` + `DPoP: <proof>`
- Proof claims (`htm`, `htu`, `iat`, `ath`) match what the server expects
- `DPoP-Nonce` is captured from each response and threaded into the next proof
- The refresh request omits `ath` and `Authorization` (RFC 9449 section 5)
- 10 concurrent `client.refresh()` calls coalesce into **one** `/auth/refresh`
  request (race-safe singleton)
- The persisted session does NOT contain `data.*` PII fields
- Storage keys are namespaced by `apiKeyHash`
- `client.logout()` clears storage and rotates the keypair when it dropped its own session row
- A wallet restored mid-provisioning is polled until its account lands:
  `onWalletStateChange` replays `CREATING` on subscribe, reports `READY` when
  the account reaches the ledger, updates `getWallet()`, and stops polling
- `onWalletStateChange` also hears a value that arrived with the session
  rather than through the poll: a sibling tab's `READY` adopted via the
  `storage` event, and the value a cold-start restore finds for a subscriber
  that came before `ready()` - each exactly once, never repeated by the poll or
  the resume that follows
- the watch under adversarial conditions, one sub-block per way it could strand
  a UI on "preparing your account":
  - a restored session whose access token is ALREADY expired refreshes inline
    and never reaches `_resume`, so that branch arms the watch itself
  - two `/wallet/state` checks in flight resolve out of order: the older answer
    does not walk `READY` back to `CREATING`, and the losing call reports the
    value that won, so the watch does not keep polling a finished job
  - a provisioning value outside the union is neither applied nor persisted.
    The last assertion is the point: the row still restores on the next load,
    which is what writing it would have cost
  - a subscriber that throws (on the replay inside `subscribe()` AND on a later
    transition) costs the others nothing
  - a `/tx/build` 409 keeps its `code`, so `isWalletNotReady(buildOutcome)`
    recognizes the one failure it exists to name

#### `smoke-api-v3.cjs`

Every SDK request goes to `/v3`, and a retiring API version or an app out of
credits is reported to the developer once.

#### `smoke-wallet-less.cjs`

A session with no wallet (an app that creates wallets on demand) and
`PollarClient.createWallet()`.

#### `smoke-rail-wallets.cjs`

`getWallets()` lists the wallet the user signed in with and the rail wallets a
ramp created (`rail: true`); `hasWallet()` leaves rail wallets out.

#### `smoke-providers.cjs`

Built-in auth providers + wallet-adapter dispatch (wallets are registered
through `config.walletAdapters`):

- The built-in email provider drives through `login()` / `providerAction()`;
  blank-email and wrong-step guards fire before the API is hit
- Wallet-adapter dispatch (`login({ provider: adapter.type })`): an unknown
  provider maps to a clean error, `cancel` during a wallet flow maps to `idle`
  not `error`, and a synchronously-throwing adapter is handled
- `listWalletAdapters` sanitizes adapter `iconUrl`; email verify maps the
  server's `EXPIRED` / `INVALID` codes; client-side SEP-10 refuses a non-zero-seq
  challenge

#### `smoke-session-races.cjs`

Session-lifecycle race safety (each block exercises one concurrency guard):

- `destroy()` mid-refresh discards the rotated token; `refresh()` no-ops after
  `destroy()`; `getAuthState()` returns a defensive clone
- `logout()` aborts an in-flight session resume so it cannot re-emit
  `authenticated` after going `idle`; a concurrent request survives a rejecting
  refresh
- DPoP nonce challenge is classified case-insensitively; cross-tab rotation keeps
  `verified` without re-resuming; a legacy 8-hex session is not restored;
  cross-tab logout propagates even when this tab's storage is degraded

#### `smoke-resume.cjs`

Session resume across "page loads" - DPoP key binding (guards against a reload
logging the user out with `thumbprint-mismatch`). Runs against a mock server that
verifies the binding (nonce challenge + proof-JWK thumbprint vs the `cnf.jkt`
computed from the login's `dpopJwk`) and an in-memory IndexedDB shim that
survives across client instances:

- A fresh `PollarClient` over the same Storage + IndexedDB resumes: the resume
  proof's thumbprint equals the token's `cnf.jkt`, and concurrent resume
  triggers (visibility flaps) coalesce into a single request
- A 403 on resume keeps the session, unverified; a genuinely revoked one (401
  on resume and on the refresh behind it) clears to `idle`
- With IndexedDB unavailable, login warns that the keypair cannot persist, and
  the next load clears the doomed session locally via the persisted `dpopJkt`
  check - no resume round trip, no phantom `authenticated` emission
- A 5xx resume keeps the optimistic session and backs off instead of bursting
- `logout()` rotates the DPoP keypair; a failure-path clear does not
- Cross-tab logout -> fresh login: the sibling tab resyncs its stale in-memory
  key cache to the rotated shared key and resumes the new session instead of
  clearing it
- `logout()` aborts an in-flight login - the held `/auth/login` response cannot
  resurrect the session after the user logged out
- The persisted `dpopJkt` equals the server's `cnf.jkt` even when the key
  manager reports a different key at store time (simulated mid-login rotation)
- `getThumbprint()` called while `init()` is mid-flight (keypair assigned, JWK
  export pending) joins the in-flight init instead of throwing

Cross-document and logout-race guards:

- `logout()` is async and consumers do not await it (`@pollar/react` fires it
  from the login modal and the wallet button). A login that completes inside that
  window must survive: the teardown is guarded on the session generation.
- The DPoP keypair is shared per origin + API key, so `logout()` rotates it only
  when it actually dropped its own session row.
- A logout propagates to sibling clients in the SAME document; browsers deliver
  `storage` events only to other documents, so a second instance (React
  StrictMode leaves one behind) is notified in-process instead.
- The `DPoP-Nonce` is persisted, so only the first reload pays the
  `use_dpop_nonce` challenge.
- A superseded logout leaves the wallet adapter connected (registered adapters
  are per-type singletons, so disconnecting could cut the connection the
  mid-logout login is using); an owned external logout disconnects exactly once.

#### `smoke-lifecycle.cjs`

Teardown leaves nothing behind. `PollarClient` registers itself in a MODULE-level
registry so an in-document logout can reach sibling instances, and a module-level
map holding client references leaks unless registration and deregistration agree
exactly. Observed through behavior, never private state:

- the "another client is already active" warning fires for two live clients
  (positive control - the assertions below are worthless without it)
- 25 construct/destroy cycles leave no entry behind, and `destroy()` is idempotent
- `destroy()` detaches the cross-tab `storage` listener, and a destroyed client
  is not reached by a sibling's teardown
- a destroyed client is garbage-collectable (needs `--expose-gc`, which the npm
  script passes; skipped, not failed, without it), and a server-side client is
  never retained

#### `smoke-invariants.cjs`

Randomized operation order against fixed properties. The session bugs this
guards against share one shape: an `await` window lets two pieces of state
disagree. Scenario tests pin the known cases; this one goes after the unknown
ones. It drives seeded random sequences of login / logout / un-awaited logout
racing a login / refresh / revalidate / reload / second instance / cross-tab
clear / revocation, and after every step asserts:

- I1 a persisted session's `dpopJkt` is the `cnf.jkt` the server really bound
- I2 the keypair a persisted session names still exists locally
- I3/I4 `authenticated` always carries a session, and that session has a token
- I5 a client never returns to a session it logged out of

Deterministic: a seeded PRNG picks the operations and every mock delay is fixed,
so a failing seed replays with `node tests/smoke-invariants.cjs <seed>`.

#### `smoke-cross-document.cjs`

Cross-document (cross-tab) session semantics + persist-queue races - the two
things the other suites' mocks cannot express: real `storage`-event delivery
(every same-origin document EXCEPT the writer; each client gets its own
"document" with its own window and listener set) and a storage adapter whose
session writes can be held, giving the `_persistSession` queue actual depth.

- Positive control: the writing document never hears its own event
- A login in one document is adopted by idle siblings in the others
- A STALE document's teardown (logout / failed refresh / 401 resume) cannot
  remove the row a fresh login owns, nor destroy that login's keypair
- A foreign `localStorage.clear()` (`key === null`) and events from a
  different storage area (`sessionStorage`) are ignored
- [known limitation, pinned] an external PHYSICAL deletion of the very row a
  client holds reads as a logout - an explicit logout signal (backlog) is what
  would distinguish it
- Triple race: a held login write + a queued login-over-login write + logout -
  the row is removed via ownership-by-session-history and the key rotates
- `destroy()` discards a refresh mutation still queued behind a held write
- `logout()` with the login's persist still queued: no resurrection, no
  leftover row

#### `smoke-react.cjs`

`PollarProvider` client lifecycle, rendered through jsdom + `react-dom/client`.
Deliberately NOT `react-test-renderer`: that renderer does not enable
StrictMode's double-render, so the central assertion would pass without the
scenario ever running. Block 0 is a positive control that proves the
double-invocation happens here.

- StrictMode leaves exactly ONE live client, and nothing from that mount
  outlives it. The config is written as an INLINE literal inside a component
  StrictMode also double-renders, because that is what consumers write; hoisting
  it would hand both passes the same object for a reason the SDK does not
  control and the assertion would stop meaning anything.
- unmount destroys a provider-built client, and leaves a consumer-passed one alive
- five mount/unmount cycles leak no `storage` listeners
- a wallet restored mid-provisioning reaches the consumer when its account
  lands. The session comparison and the context memo must BOTH carry
  `provisioning`: either one omitting it swallows the transition, and every
  screen built on it stays frozen on "preparing" forever
- the not-ready banner follows the chain the wallet button SHOWS, not Stellar by
  assumption. The same session is mounted twice, changing only the app's
  configured chain order: Stellar-first warns, Solana-first does not. A unit
  pass over `walletNotReadyReason` covers the chain-still-unknown case, which
  `/config` leaves open on every cold start

The StrictMode block guards against an orphan `PollarClient`: a provider that
builds the client in a `useState` initializer gets it double-invoked by
StrictMode, React keeps one and the other is never destroyed - it outlives the
provider's unmount holding a `storage` listener, a refresh loop and a registry
entry. Two live clients on one API key share a session row and a DPoP keypair,
which is the precondition for every session-teardown bug in `@pollar/core`.

#### `smoke-react-suspense.cjs`

The other way React discards a render: a child suspends under a Suspense
boundary above the component that renders the provider, with the README's inline
`client={{ apiKey }}`. Runs on React's development build and then starts itself
again on the production build, so it uses no `act()`.

- one client, one session resume, one `storage` listener, no "another client"
  warning; the same under StrictMode
- two providers with different API keys get a client each, and so do two whose
  configs differ in a logger
- a render that never commits leaves no client running: it is destroyed after
  five seconds
- a child suspended for longer than that: the render after it builds a client
  of its own, and only that one is live
- a render that commits after its client was given up gets another (the wait is
  held and ended from a layout effect, which runs before the provider's effect)
- two providers with the same config share one client, which outlives the first
  of them to unmount

### Payments, swaps and co-signing

#### `smoke-send-payment.cjs`

`PollarClient.sendPayment` on Solana and Polygon: the wallet is taken from
`wallets[]` (`session.wallet` is the Stellar one by contract), and the body the
atomic route gets carries the chain's own asset field.

#### `smoke-solana-swap.cjs`

Solana swaps. The venues and the quote are asked for with `chain: 'SOLANA'`; an
external wallet's swap is built by the backend (`/swap/build`), signed in the
connected wallet and submitted under the same idempotency key (`/tx/submit`); a
refused build signs nothing, and a user with no Solana wallet never reaches the
backend. The co-signed build (a 202) is not run here.

#### `smoke-solana-earn-swap.cjs`

Earn on Solana and Solana swaps that deliver to another chain. The Earn reads
ask with `chain=SOLANA` and a busy provider (503) is asked again; an external
wallet signs the build and submits it under the build key, a co-signed wallet's
build is its co-sign request, and a refusal comes back as its code. The swap
options carry the destination chains, a quote and its build carry
`destinationChain`, an expired quote is refused before anything is built, and a
swap's status is read by its idempotency key. It also checks how a ramp screen
words a Pix code, a transfer reference, a Pix key and a verification the
provider is reviewing.

#### `smoke-send-create-account.cjs`

The Send modal's step for a Stellar destination with no account, rendered from
the template with `step: 'create-account'`: it offers to create the account with
the XLM being sent, or to wait for another wallet to fund it, and a non-XLM
asset, which cannot create an account, only gets the explanation and the way
back. The lookup that leads the modal to this step is not run here.

#### `smoke-cosign.cjs`

co-signed wallets from the client's side: the device key lives apart
from the DPoP key and survives a logout; the X-Stamp verifies as a DER ECDSA
signature; the Stellar transaction hash is recomputed from the envelope without
a parser; under `cosignManual` a 202 `SDK_COSIGN_PENDING` becomes a
`cosign_pending` outcome and an `awaiting_cosign` tx state, approve verifies the
payload and proposes the co-signing request, reject closes it; by default the client
settles the vote itself (a transaction and an auth entry, each voted on the hash
the device computed), leaves wallet setup listed at login for the user and rejects a
mismatching payload; card funding from a co-signed wallet; `confirmation: 'prompt'`
asks before any signature.

#### `smoke-cosign-third-party.cjs`

What a co-signed device reads before it votes on a request a third party built:
each shape is accepted as built and refused once tampered with. An
`EVM_AUTHORIZATION` is the EIP-7702 tuple delegating to Simple7702Account on the
network's chain, with its digest recomputed; an EVM batch is the wallet calling
itself with `executeBatch`, exactly the calls the request states; an Earn
transaction on Solana and a cross-chain swap are paid by the account the request
names, signed by the user and that payer alone, and move nothing at the top
level anywhere but into the protocol; a ramp sale paid by the app's fee wallet
is still the one token transfer the request states. The EVM vectors are viem's
output, so no network is needed.

#### `smoke-cosign-modal.cjs`

The co-signed wallet prompt, web and React Native: the real modals, with the
client faked the way core behaves. A refresh of the pending list hands back new
objects for the same requests and lands before the slower co-signing check; the
check must survive it and enable Approve. A refused approval and a failed read
of the recovery modal show the sentence the server answered with, not its code.

#### `smoke-earn-review.cjs`

The Earn approval and result, web and React Native. A co-sign request or a
signature confirmation for `earn_deposit` or `earn_withdraw` reads as "Deposit
into USDC vault" (or "Withdraw 0.2 USDC" for an opportunity the app has not
listed), with the asset, the network and the opportunity's APY after fees, and
never shows the raw operation or the protocol. The fee line follows the
request: "The app pays the network fee" when it is sponsored, "You pay the
network fee" when the wallet pays, nothing when nobody has said yet. The result
says what happened ("Deposited 1 USDC into the USDC vault on Solana") in the
three languages.

### Cards

#### `smoke-card-funding-solana.cjs`

Funding a card from Solana. `fundCard({ chain: 'SOLANA' })` asks for that chain;
an external wallet signs the transfer the backend built and submits it under its
idempotency key (`/tx/submit`), and the funding is read again; a wallet that
declines leaves the funding `cancelled` with nothing submitted; a custodial
wallet's funding comes back as is.

#### `smoke-card-secrets.cjs`

Card secrets reveal, both engines. Node's own crypto plays the provider: a real
RSA-2048 key unwraps the `sessionId` (RSA-OAEP, SHA-1), then encrypts a PAN and a
CVC with the recovered AES-128 key (GCM, tag appended), and the session must
open both. The `js` engine is the one React Native runs, where there is no
WebCrypto.

#### `smoke-card-stage.cjs`

`cardStage` in `@pollar/react` and `@pollar/react-native`: which stage the card
modal shows (the steps, the provider form, or nothing) for each combination of
card holder and onboarding steps.

### Bridge

#### `smoke-bridge.cjs`

The USDC bridge between the user's own wallets. `bridge()` starts a transfer
with its idempotency key; `signBridgeStep` signs the SIGNATURE action through
the handler registered for its chain and encoding and sends it for the action
the user saw; an action that changed is refused before anything is signed; and
`pollBridgeTransfer` reads until the transfer settles.

#### `smoke-bridge-modal.cjs`

The options `openBridgeModal` takes in `@pollar/react`: the modal opens on the
direction and amount given, a direction the user cannot bridge in falls back to
the first one offered, opening on none after some leaves nothing behind,
`onSuccess` hears the USDC arrive once, the card has a width of its own in the
bundled stylesheet and stacks its two chain pickers under 360px, and the
balance is read when the modal opens and is the bridged USDC's, by issuer.

#### `smoke-rn-bridge-modal.cjs`

The same options on the React Native `<BridgeModal>`: the direction and amount
given, a direction the user cannot move in falling back to the first one
offered, an amount that is not a plain decimal left out, `onSuccess` heard
once when the USDC arrives, and the balance read once when the modal opens and
taken from the USDC of the known issuer.

### KYC and requirement forms

#### `smoke-kyc.cjs`

The core KYC calls: typed errors, idempotency key, and settled polling (an
approval the vendor gave while Pollar still records it settles on its own).

#### `smoke-kyc-modal.cjs`

The web KYC modal: gate option opened directly, error codes, manual review,
expiry.

#### `smoke-rn-kyc.cjs`

The React Native KycModal with `react-native` mocked as plain components: the
hosted KYC page goes to the system browser and the status is checked on return
to the app.

#### `smoke-rn-adapters.cjs`

The React Native storage and visibility adapters as built (`dist`, CJS and ESM),
loaded next to fake `expo-secure-store`, `react-native-keychain` and
`react-native` packages: each imports its peer statically, never through
`import()`, which Metro bundles apart with a second copy of React Native; the
web and main entries reach none of them; storage reads, writes, key
sanitizing, size limits and the device-only default; AppState transitions; and
a missing peer fails naming it.

#### `smoke-wallet-adapters.cjs`

The two wallet adapters as built. `@pollar/stellar-wallets-kit-adapter` with
the kit replaced by a recorder: every signature names the network the kit was
initialised with, a wallet reports the address it connected and never another
module's, and a second factory call with another `modules` list warns and
builds adapters for the modules the kit holds. `@pollar/solana-wallet-standard-adapter`
with fake wallets in the real Wallet Standard registry: only Solana wallets
become adapters, `onSolanaWalletsChange` hands out a new list when one
registers or goes away, and a signature uses the account the wallet lists after
the user switched. Sign In With Solana on that adapter: a wallet with
`solana:signIn` signs the server's input itself, one with only
`solana:signMessage` signs the same sign-in as its exact message text, and one
with neither throws.

#### `smoke-registration-fix.cjs`

`registrationFixOf` and `REGISTRATION_COPY` in both React packages: a
`KYC_REGISTRATION_MISSING_DATA` error maps to the fields and forms the user has
to fix.

#### `smoke-provider-registration.cjs`

The web `ProviderRegistrationModal` against a mocked client: registering with a
route's provider states the fields the consent screen listed, a
`KYC_REGISTRATION_CONSENT_INVALID` reads the list again and asks for the
consent again, and a card provider's registration takes no list.

#### `smoke-form-fields.cjs`

`localFieldError`, `localFieldErrors` and `visibleFields` in both React packages:
pattern, length and number range are checked before sending, while an empty
value and a pattern the engine cannot compile are left to the server.

#### `smoke-email-code-input.cjs`

The 6-box email code input. OTP autofill on iOS and Android writes the whole
code into the focused box through an input event, not a paste event, and the
whole code must survive and be submitted. The pure helpers cover the code landing before,
after or over a digit already in the box; the mounted input drives real
`beforeinput` and `input` events, so a code that replaces the selected digit,
one typed beside it, and an autofill over six filled boxes each submit what
the user sees.

#### `smoke-login-modal.cjs`

The login modal of `@pollar/react` over a real client, with sdk-api's answers to
a refused email code (a 4xx `{ code, success: false }`): for a wrong code, an
expired one and an address locked after too many wrong codes, the boxes are
emptied and the reason is shown in English, Spanish and Portuguese. A failure
with no backend code (a wallet challenge the server did not issue) reads in
the modal's language too.

#### `smoke-passkey.cjs`

Passkeys in the browser, over a software authenticator behind
`navigator.credentials` that verifies the user only when it is told to, as a real
one may:

- The ceremonies: a signature requires the user verified and a wallet recovery
  only prefers it, with the domain, challenge and passkeys each one sends
- A signature in English, Spanish and Portuguese: the review, the click, then the
  passkey; closing it sends nothing
- The sign-in, and the ways-to-sign-in modal: add, remove, turn signing on and
  off, and get out after losing the passkey
- The receive modal on mainnet of a user with one passkey and no other way in

### Ramps

#### `smoke-ramp-chain-types.cjs`

Type-checks `ramp-chain.types.ts` against the built declarations: every `chain`
field in the ramp API paths is the closed `RampChain` union
(`'STELLAR' | 'POLYGON' | 'SOLANA'`), the React Native entry exports the same
catalog, and ramp amounts are strings.

#### `smoke-template-props.cjs`

Type-checks `template-props.types.ts` against the built declarations of
`@pollar/react` and `@pollar/react-native`: `waiting` is optional on the custody
move template, so an app that renders the template itself still compiles.

#### `smoke-ramp-client.cjs`

The v3 ramp client: the paths and bodies on `/v3/ramps`, a quote with no route
and a refused payee kept as typed errors, the UI helpers, signing a leg only
through a registered handler and only for the action the user saw, and polling
at the server's pace until the order settles.

#### `smoke-ramp-stellar-signing.cjs`

`assertRampStellarSigner` reads a Stellar ramp transaction without a Stellar
library and lets the user's wallet sign only what spends from the user's own
account. The fixtures are built with `@stellar/stellar-sdk`, which the tests use
and core does not.

#### `smoke-ramp-widget.cjs`

The React RampWidget: route, quote, the fields a quote asks for, the order with
its QR, an explicit Authorize, resuming a pending order, an app out of credits,
the options `openRampModal` takes, country names in the modal's language, a
list that closes when a country is picked, a cancelled order titled as
cancelled, and a language that changes at runtime.

#### `smoke-modal-options.cjs`

The options the React `open*Modal` actions take, through the real provider: the
send, swap, earn, receive, history and card modals open on them, an option the
app or wallet cannot use falls back to the default, opening on none after some
leaves nothing behind, a swap token that loads late is still picked, a Stellar
swap draws what is sold and the least that arrives in its confirmation and its
outcome, and `onSuccess` / `onFunded` hear the outcome once. Also what the
modals do around a request with no answer:

- a card issue keeps one key per card asked for: the same key after no answer
  and over a failed read of the cards, a new one after a refusal, a success,
  another name or a modal opened again; a key the server holds unanswered goes
  again a bounded number of times, and never for a modal that is gone
- a custody move with no answer, or that the server says already runs, is held
  while its state is read: until it moved, failed, ended with wallets left, or
  3 minutes passed (the clock is moved under the watch)
- the custody move template offers the move when `waiting` is left out
- a refused move, swap quote and reward show the server's sentence
- Send and Receive say when the Stellar wallet waits for its app to fund it
- the send, balance and swap modals draw a token's logo by its issuer or mint, and
  its letters when it is not a known one or the image does not load
- a history row shows its memo, who paid its fee when that is known, and a
  bridge's direction
- Sign & Send and Retry are the yes of their own signature, in the send and the
  transaction modal, and answer no other confirmation

#### `smoke-host-modal-portal.cjs`

The provider's prompts over a host modal, with React Aria's real
`useModalOverlay` (what HeroUI uses), which marks everything outside it `inert`.
A confirmation raised while that modal is open renders as a direct child of
body marked `data-react-aria-top-layer`, is neither inert nor aria-hidden,
keeps focus, and confirms on a press, and the press does not dismiss the host
modal. Needs `react-aria` and `react-stately` (root dev dependencies).

#### `smoke-modal-keyboard.cjs`

A Pollar modal for the keyboard, on the overlay every modal shares: opening one
moves focus into it and closing it puts focus back where it was; Tab and
Shift+Tab stay inside; the page behind does not scroll and gets its own
`overflow` back; Escape closes the top modal when its backdrop would, and
with a signature prompt over a modal it closes neither. Also the modal error
boundary of `@pollar/react` and `@pollar/react-native`: a modal that throws is
closed once, after the render.

#### `smoke-modal-details.cjs`

The built templates of `@pollar/react`, mounted in jsdom: a card is a dialog
with a name (a region when it is shown in the page), a sent transaction links
to its explorer with the details folded, the swap shows no rate while a quote
loads and tells two assets with one code apart by their issuer, the send asset
list answers the arrow keys, Home, End and Escape (which closes the list and
not the modal), the history with no network says there is nothing to show, and
a failed Create account says so in the wallet menu. From source: the sentence
a failure is shown as (`lib/error-text.ts`) and the one reading of a typed send
amount. From the bundle: the wallet button's rules keep their order.

#### `smoke-rn-ramp.cjs`

The React Native RampWidget with `react-native` mocked as plain components:
route, quote, the fields a quote asks for, the order, its payment code, an
explicit signature, the order kept while closed, the options `openRampModal`
takes, country names, and the provider's runtime language.

#### `smoke-rn-modal-options.cjs`

The options the React Native `open*Modal` actions take: the send, swap, earn
panels and the history open on them (the send memo, a Solana swap quoted in base
units, the earn tab, the history network), the swap's Max, venue, enabled-asset
and user-added buy assets with the trustline notice, an option the app or wallet
cannot use falls back to the default, and `onSuccess` hears the outcome once. A
Stellar swap that waits for a yes is drawn from its quote, and the trustline it
adds first asks as itself.

#### `smoke-custom-ramp.cjs` and `test:custom-ramp-example`

`@pollar/core/ramps`: `defineRampAdapter` rejects an incomplete adapter,
`RampAdapterError` is recognized across the CJS, ESM and React Native builds,
`defineRampAdapterRegistration` is exported, and every application ramp call goes
to the Pollar backend. The `test:custom-ramp-example` script type-checks
[`examples/custom-ramp`](../examples/custom-ramp) under strict settings.

#### `smoke-clipboard-explorer.cjs`

Two helpers of `@pollar/react`, transpiled from source. The clipboard write of
the card modal: a card number or CVC is taken off after its time only while
the clipboard still holds it (read only when the browser already granted the
read, else while it is the last value the SDK wrote), a plain copy is never
cleared, and a browser that refuses the clear rejects nothing. And
`chainOfTxHash`: the explorer `<TransactionModal>` opens follows the shape of
the hash (Stellar, Polygon, Solana, Hedera).

### Tooling

#### `smoke-migrate.cjs`

`@pollar/migrate` on fixture apps (also `npm test -w @pollar/migrate`). The
release it targets is the one this checkout builds, and the list of exports the
CLI checks matches the build (`generate-exports.cjs --check`). On an app on
0.5.3: the release is read from `package.json`, a report without `--fix` writes
nothing, `--fix` rewrites the code and the `@pollar/*` ranges idempotently, and
unrelated code is left untouched. On smaller fixtures: `wallet.publicKey` is
renamed on a session and left alone on another library's wallet, a range that
already accepts the target is not touched and a peer range is never rewritten,
a package left behind is reported once core moved, and the command line's exit
codes (`--check`, a missing directory, a directory without `package.json`).

#### `check-comment-ascii.cjs`

Style guard, not a smoke test: asserts that code comments (every
`.ts`/`.tsx`/`.css` under `packages/`, minus the generated `schema.d.ts`) and every
`package.json` description use only keyboard-typeable ASCII characters - no em
dashes, box-drawing header lines, arrows or section signs. String literals are
exempt on purpose: UI copy is a product decision. Runs at the end of
`npm run test:smoke` and lists every violation on failure.

## What's not covered

- Real network requests (`fetch` is mocked). No live vendor requests or
  transactions are made.
- Real WebCrypto in browsers (uses Node's WebCrypto via the `index.rn.js`
  entry for `NobleKeyManager` paths, since Node lacks `indexedDB`).
- Full OAuth popup flow (Google / GitHub redirect).

## Requirements

- Node 20 or later (the SDK runtime floor)
- Built `dist/` (`npm run test:smoke` builds it; run `npm run build` before a
  single file)
- No external services - tests are fully self-contained

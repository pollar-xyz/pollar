import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  describeRampAction,
  rampFailureNeedsSupport,
  rampFailureReason,
  rampSupportContact,
  rampFieldError,
  rampFieldValid,
  rampLegNote,
  rampLegStatus,
  rampLegTimeLeft,
  rampPaymentTimeLeft,
  rampCountdown,
  rampNextApproval,
  rampStepStatusText,
  rampStepTitle,
  rampNoRouteText,
  rampOrderReceive,
  rampOrderRequirement,
  rampOrderResolutionText,
  rampQuoteRate,
  rampOrderStopped,
  rampCanRequote,
  rampRequoteRequest,
  rampLegTitle,
  rampResolutionText,
  rampRouteRejectionText,
  rampWalletStep,
} from '../src/ramps/workflow';
import { setServerClockOffset } from '../src/lib/server-clock';

const usdc = { kind: 'asset' as const, code: 'USDC', identifier: 'GA5Z', chain: 'STELLAR' as const };
const bob = { kind: 'fiat' as const, currency: 'BOB', rail: 'QR', country: 'BO' };

test('a leg retrying on its own is active; only a leg that stopped is failed', () => {
  const failure = { code: 'RPC_UNAVAILABLE', retryable: true, resolutionOwner: 'POLLAR', resolutionAction: 'automatic_retry' };
  assert.equal(rampLegStatus({ status: 'ACTIVE', failure } as never), 'active');
  assert.equal(rampLegStatus({ status: 'HELD', failure } as never), 'failed');
  assert.equal(rampLegStatus({ status: 'FAILED', failure: null } as never), 'failed');
  assert.equal(rampLegStatus({ status: 'COMPLETED', failure: null } as never), 'done');
  assert.equal(rampLegStatus({ status: 'PENDING', failure: null } as never), 'pending');
});

test('what the user receives is the last leg, as received once it is, else as planned and marked estimated', () => {
  const leg = (amountOutActual: string | null) => ({ to: usdc, amountOutPlanned: '14.2', amountOutActual });
  assert.deepEqual(rampOrderReceive({ legs: [leg(null)] } as never), { amount: '14.2', unit: 'USDC', estimated: true });
  assert.deepEqual(rampOrderReceive({ legs: [leg('14.19')] } as never), { amount: '14.19', unit: 'USDC', estimated: false });
  assert.deepEqual(rampOrderReceive({ legs: [{ to: bob, amountOutPlanned: '100', amountOutActual: null }] } as never), {
    amount: '100',
    unit: 'BOB',
    estimated: true,
  });
  assert.equal(rampOrderReceive({ legs: [] } as never), null);
});

test('an order stops moving on its own once final, or held with no next read', () => {
  assert.equal(rampOrderStopped({ state: 'processing', nextPollAfter: '2026-10-23T12:00:00Z' }), false);
  assert.equal(rampOrderStopped({ state: 'processing', nextPollAfter: null }), true);
  assert.equal(rampOrderStopped({ state: 'completed', nextPollAfter: null }), true);
  // Every leg done and the state not final yet: the server is closing it.
  const done = [{ status: 'COMPLETED' }] as never;
  assert.equal(rampOrderStopped({ state: 'settling_onchain', nextPollAfter: null, legs: done, failure: null }), false);
  assert.equal(rampOrderStopped({ state: 'completed', nextPollAfter: null, legs: done, failure: null }), true);
  assert.equal(rampOrderStopped({ state: 'processing', nextPollAfter: null, legs: [{ status: 'HELD' }] as never }), true);
});

test('a new quote is for an order that failed on a changed price, never for one held with funds on the way', () => {
  const failure = { resolutionAction: 'accept_new_quote' } as never;
  assert.equal(rampCanRequote({ state: 'failed', failure }), true);
  assert.equal(rampCanRequote({ state: 'processing', failure }), false);
  assert.equal(rampCanRequote({ state: 'failed', failure: { resolutionAction: 'start_again' } as never }), false);
  assert.equal(rampCanRequote({ state: 'failed', failure: null }), false);
  const held = { failure, legs: [{ status: 'HELD' }] } as never;
  assert.match(rampOrderResolutionText(held)!, /^We are looking into it\. Your funds are safe/);
  assert.equal(
    rampOrderResolutionText({ failure, legs: [{ status: 'FAILED' }] } as never),
    'The price changed. Get a new quote to continue.',
  );
});

test("the request that quotes an order again is the order's own pair and amount, in either direction", () => {
  const usdt = { kind: 'asset' as const, code: 'USDT', identifier: '0xc2', chain: 'POLYGON' as const };
  const buy = {
    direction: 'ONRAMP',
    legs: [
      { from: bob, to: usdt, amountInPlanned: '250' },
      { from: usdt, to: usdc, amountInPlanned: '35.5' },
    ],
  } as never;
  assert.deepEqual(rampRequoteRequest(buy), {
    direction: 'ONRAMP',
    fiat: { currency: 'BOB', rail: 'QR', country: 'BO' },
    asset: { code: 'USDC', identifier: 'GA5Z', chain: 'STELLAR' },
    amount: { value: '250', denomination: 'in' },
  });
  const sell = {
    direction: 'OFFRAMP',
    legs: [
      { from: usdc, to: usdt, amountInPlanned: '40' },
      { from: usdt, to: bob, amountInPlanned: '39.9' },
    ],
  } as never;
  assert.deepEqual(rampRequoteRequest(sell), {
    direction: 'OFFRAMP',
    fiat: { currency: 'BOB', rail: 'QR', country: 'BO' },
    asset: { code: 'USDC', identifier: 'GA5Z', chain: 'STELLAR' },
    amount: { value: '40', denomination: 'in' },
  });
  assert.equal(rampRequoteRequest({ direction: 'ONRAMP', legs: [] } as never), null);
  assert.equal(
    rampRequoteRequest({ direction: 'ONRAMP', legs: [{ from: usdt, to: usdc, amountInPlanned: '1' }] } as never),
    null,
  );
});

test('a field is complete when filled and, for an email, well-formed; an optional one may stay blank', () => {
  assert.equal(rampFieldValid({ type: 'text' }, ' '), false);
  assert.equal(rampFieldValid({ type: 'text', optional: true }, ''), true);
  assert.equal(rampFieldValid({ type: 'email' }, 'ana@pollar.xyz'), true);
  assert.equal(rampFieldValid({ type: 'email', optional: true }, 'not-an-email'), false);
  for (const bad of [
    '@pollar.xyz',
    'ana@',
    'ana@pollar',
    'ana@.xyz',
    'ana@pollar.',
    'a@b@pollar.xyz',
    'ana maria@pollar.xyz',
  ]) {
    assert.equal(rampFieldValid({ type: 'email' }, bad), false, bad);
  }
  assert.equal(rampFieldValid({ type: 'email' }, 'ana.maria+ramps@mail.pollar.xyz'), true);
  // Linear on a long hostile input (the pattern CodeQL flagged: "!@!." then many "!.").
  const started = Date.now();
  rampFieldValid({ type: 'email' }, '!@!.' + '!.'.repeat(50_000));
  assert.ok(Date.now() - started < 100);
});

test('a field with a pattern is complete only when the whole value matches it; one this runtime cannot read checks nothing', () => {
  const account = { type: 'text' as const, pattern: '\\d{5,20}' };
  assert.equal(rampFieldValid(account, '1234567890'), true);
  assert.equal(rampFieldValid(account, ' 12345 '), true, 'trimmed first');
  assert.equal(rampFieldValid(account, '1234'), false, 'too short');
  assert.equal(rampFieldValid(account, '12345a'), false, 'the whole value, not a part of it');
  assert.equal(rampFieldValid({ ...account, optional: true }, ''), true);
  assert.equal(rampFieldValid({ type: 'text', pattern: '(' }, 'x'), true);

  const field = { ...account, label: 'Bank account number', hint: 'Digits only, 5 to 20.' };
  assert.equal(rampFieldError(field, ''), null, 'blank is incomplete, not wrong');
  assert.equal(rampFieldError(field, '123456'), null);
  assert.equal(rampFieldError(field, '12-34'), 'Check the bank account number: Digits only, 5 to 20.');
  assert.equal(rampFieldError({ type: 'email', label: 'Email' }, 'nope'), 'Enter a valid email address.');
});

test("a payment's window is part of how the action is shown", () => {
  const order = {
    state: 'awaiting_payment',
    pendingAction: {
      kind: 'FIAT_PAYMENT',
      actionId: 'pay',
      legIndex: 0,
      expiresAt: '2026-10-23T12:10:00.000Z',
      instructions: { kind: 'qr', payload: 'QR', amount: '20', currency: 'BOB' },
    },
  };
  assert.equal(describeRampAction(order as never).expiresAt, '2026-10-23T12:10:00.000Z');
  assert.equal(describeRampAction({ state: 'processing', pendingAction: null } as never).expiresAt, null);
});

test('a QR payment without its rendered code says the code is missing; one with it does not', () => {
  const pay = (instructions: Record<string, unknown>) => ({
    state: 'awaiting_payment',
    pendingAction: { kind: 'FIAT_PAYMENT', actionId: 'pay', legIndex: 0, expiresAt: null, instructions },
  });
  const qr = { kind: 'qr', payload: '/9j/4AAQ', amount: '18', currency: 'BOB' };
  const image = { mediaType: 'image/jpeg', encoding: 'base64', data: '/9j/4AAQ', inlineSafe: false };
  const scannable = { kind: 'opaque', payload: null, payloadLabel: null, image };
  assert.equal(describeRampAction(pay(qr) as never).codeMissing, true);
  assert.equal(describeRampAction(pay({ ...qr, scannable }) as never).codeMissing, false);
  const bank = { kind: 'bank_transfer', amount: '18', currency: 'MXN', details: [], reference: null };
  assert.equal(describeRampAction(pay(bank) as never).codeMissing, false, 'a bank transfer has no code to miss');
});

test("a payment's own page is offered beside its code or account, and is the payment when it is all there is", () => {
  const pay = (instructions: Record<string, unknown>, expiresAt: string | null = null) => ({
    state: 'awaiting_payment',
    pendingAction: { kind: 'FIAT_PAYMENT', actionId: 'pay', legIndex: 0, expiresAt, instructions },
  });
  const page = 'https://pay.example/o/1';
  const qr = describeRampAction(pay({ kind: 'qr', payload: 'x', amount: '18', currency: 'BOB', link: page }) as never);
  assert.deepEqual([qr.link, qr.linkLabel, qr.codeMissing], [page, 'Open payment page', false], 'the page is a way to pay');
  const bank = describeRampAction(
    pay({ kind: 'bank_transfer', amount: '1000', currency: 'MXN', details: [], reference: null, link: page }) as never,
  );
  assert.deepEqual([bank.link, bank.linkLabel], [page, 'Open status page']);
  const hosted = describeRampAction(pay({ kind: 'hosted', url: page, amount: '18', currency: 'BOB' }) as never);
  assert.deepEqual([hosted.title, hosted.link, hosted.linkLabel], ['Pay 18 BOB', page, 'Pay on the provider page']);
  const unsafe = describeRampAction(
    pay({ kind: 'hosted', url: 'javascript:alert(1)', amount: '18', currency: 'BOB' }) as never,
  );
  assert.deepEqual([unsafe.link, unsafe.codeMissing], [null, true], 'a page that is not https is never opened');
});

test('a payment past its window shows neither its code, its account nor its page', () => {
  const image = { mediaType: 'image/png', encoding: 'base64', data: 'iVBORw0KGgo', inlineSafe: false };
  const scannable = { kind: 'opaque', payload: null, payloadLabel: null, image };
  const view = describeRampAction({
    state: 'awaiting_payment',
    pendingAction: {
      kind: 'FIAT_PAYMENT',
      actionId: 'pay',
      legIndex: 0,
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      instructions: { kind: 'qr', payload: 'x', amount: '18', currency: 'BOB', scannable, link: 'https://pay.example/o/1' },
    },
  } as never);
  assert.deepEqual([view.paymentClosed, view.scannable, view.link, view.codeMissing], [true, null, null, false]);
});

test('a verification with nothing to open says what the provider asks for, only for the steps still on the user', () => {
  const kyc = (steps: unknown, url: string | null = null) =>
    describeRampAction({
      state: 'awaiting_payment',
      pendingAction: { kind: 'KYC', actionId: 'k', legIndex: 0, steps, url },
    } as never);
  const abroad = kyc([
    { stepId: 'abroad-kyc', status: 'required', url: null, instructions: 'Complete verification directly with Abroad.' },
  ]);
  assert.deepEqual([abroad.link, abroad.note], [null, 'Complete verification directly with Abroad.']);
  assert.equal(kyc([{ status: 'awaiting_provider', instructions: 'We are reviewing.' }]).note, null, 'waiting is not a task');
  assert.equal(kyc([{ purpose: 'verification' }]).note, null);
  const hosted = kyc([], 'https://kyc.example/start');
  assert.deepEqual([hosted.linkLabel, hosted.note], ['Complete verification', null]);
});

test('an expired provider order reads differently once the funds moved: the user tries again, nothing is lost', () => {
  const failure = {
    code: 'PROVIDER_ORDER_EXPIRED',
    retryable: false,
    resolutionOwner: 'END_USER',
    resolutionAction: 'start_again',
  };
  const failed = rampOrderResolutionText({ failure, legs: [{ status: 'FAILED' }] } as never);
  const held = rampOrderResolutionText({ failure, legs: [{ status: 'COMPLETED' }, { status: 'HELD' }] } as never);
  assert.match(failed!, /nothing was charged/);
  assert.match(held!, /funds are safe in your wallet: try again/);
  assert.equal(rampOrderResolutionText({ failure: null, legs: [] } as never), null);
  const other = { ...failure, resolutionAction: 'contact_pollar' };
  assert.equal(
    rampOrderResolutionText({ failure: other, legs: [{ status: 'HELD' }] } as never),
    rampOrderResolutionText({ failure: other, legs: [{ status: 'FAILED' }] } as never),
  );
});

test('a dropped route that needs a wallet names the step and, to set one up, its chain', () => {
  const failure = (resolutionAction: string, detail?: string) =>
    ({ failure: { code: 'X', legIndex: 0, retryable: false, resolutionOwner: 'END_USER', resolutionAction, detail } }) as never;
  assert.deepEqual(rampWalletStep(failure('set_up_wallet', 'POLYGON')), {
    action: 'set_up_wallet',
    chain: 'POLYGON',
    label: 'Set up wallet',
    busyLabel: 'Setting up…',
  });
  assert.equal(rampWalletStep(failure('set_up_wallet', 'STELLAR')), null, 'never a Stellar wallet');
  assert.equal(rampWalletStep(failure('set_up_wallet')), null);
  assert.equal(rampWalletStep(failure('migrate_custody'))!.label, 'Move wallet');
  assert.equal(rampWalletStep(failure('create_wallet'))!.label, 'Create wallet');
  assert.equal(rampWalletStep(failure('add_trustline')), null);
});

test('a wallet with no way to be recovered asks for recovery, on a dropped route and on a held order', () => {
  const failure = {
    code: 'WALLET_RECOVERY_REQUIRED',
    legIndex: 1,
    retryable: false,
    resolutionOwner: 'END_USER',
    resolutionAction: 'set_up_recovery',
  } as never;
  assert.deepEqual(rampWalletStep({ failure }), {
    action: 'set_up_recovery',
    chain: null,
    label: 'Set up recovery',
    busyLabel: 'Opening…',
  });
  assert.match(rampOrderResolutionText({ failure, legs: [{ status: 'HELD' }] } as never)!, /recovered/);
});

test('a provider leg that paid out a substitute says so, and why the next step converts it', () => {
  const usdcPolygon = { kind: 'asset' as const, code: 'USDC', identifier: '0x3c49', chain: 'POLYGON' as const };
  const funds = (asset: string) => ({ chain: 'POLYGON', address: '0x8FD8', asset, amount: '1.98' });
  const leg = (kind: string, fundsLocation: unknown) => ({ kind, to: usdcPolygon, fundsLocation }) as never;
  assert.match(rampLegNote(leg('PROVIDER_ONRAMP', funds('USDT')))!, /sent USDT instead of USDC.*nothing is lost/);
  assert.equal(rampLegNote(leg('PROVIDER_ONRAMP', funds('USDC'))), null);
  assert.equal(rampLegNote(leg('PROVIDER_ONRAMP', null)), null);
  assert.equal(rampLegNote(leg('SWAP', funds('USDT'))), null);
});

test('no route: a verification the user cannot act on says it waits, never asks to verify', () => {
  const failure = { resolutionAction: 'complete_verification' };
  const kyc = (status: string, reviewReason?: string) =>
    ({ failure, requirement: { type: 'KYC', status, ...(reviewReason ? { reviewReason } : {}) } }) as never;
  const verify = 'Complete the identity verification to continue.';
  const review = 'Your verification is under review. You do not need to do anything; refresh later to check again.';

  assert.equal(rampNoRouteText([kyc('pending', 'DUPLICATE_DOCUMENT'), kyc('pending', 'DUPLICATE_DOCUMENT')]), review);
  assert.equal(rampNoRouteText([kyc('pending', 'DUPLICATE_DOCUMENT'), kyc('rejected')]), review);
  assert.equal(
    rampNoRouteText([kyc('rejected'), kyc('rejected')]),
    'Your identity verification was not approved, so no route is available.',
  );
  assert.equal(rampNoRouteText([kyc('none'), kyc('pending', 'DUPLICATE_DOCUMENT')]), verify);
  assert.equal(rampNoRouteText([{ failure } as never]), verify);
});

test('no route the app must fix never sends the user to support with an order id that does not exist', () => {
  for (const resolutionAction of ['fund_gas_wallet', 'enable_signing_mode']) {
    const text = rampNoRouteText([{ failure: { resolutionAction } } as never]);
    assert.match(text, /not available/);
    assert.doesNotMatch(text, /support|order id/);
  }
});

// The Brazil on-ramp of 2026-12-04: the provider answered 525 for weeks, and every route
// said it was retrying on its own while nothing retried.
test('a route dropped because its provider is down says it is unavailable, never that it retries', () => {
  const down = { code: 'PROVIDER_UNAVAILABLE', resolutionAction: 'automatic_retry' };
  const trustline = { code: 'WALLET_TRUSTLINE_MISSING', resolutionAction: 'add_trustline' };
  const unavailable = 'This route is not available right now. Try again later or choose another route.';

  assert.equal(rampRouteRejectionText(down), unavailable);
  assert.equal(
    rampRouteRejectionText(down, 'es'),
    'Esta ruta no está disponible en este momento. Intenta más tarde o elige otra ruta.',
  );
  // An order that failed keeps the retry text: there, the engine does retry.
  assert.equal(rampResolutionText(down), 'Retrying on its own. You do not need to do anything.');
  assert.equal(rampRouteRejectionText(trustline), rampResolutionText(trustline));

  assert.equal(
    rampNoRouteText([{ failure: down }, { failure: down }] as never),
    'Payments with this method are not available right now. Try again later.',
  );
  assert.equal(
    rampNoRouteText([{ failure: down }, { failure: trustline }] as never),
    'No route is available right now. Check what each route needs, or try again later.',
  );
});

test('an amount out of a route limits names the bound; without one the user is only asked for another amount', () => {
  const below = {
    code: 'LIMIT_BELOW_MINIMUM',
    resolutionAction: 'change_amount',
    limit: { min: '1450', max: '14500', side: 'in' as const, currency: 'ARS' },
  };
  assert.equal(rampResolutionText(below), 'This route takes at least 1,450 ARS. Try a larger amount.');
  assert.equal(
    rampResolutionText({ ...below, code: 'LIMIT_ABOVE_MAXIMUM' }),
    'This route takes at most 14,500 ARS. Try a smaller amount.',
  );
  assert.equal(
    rampResolutionText({ ...below, limit: { min: '1234567.5', max: null, side: 'out', currency: 'BOB' } }),
    'This route pays out at least 1,234,567.5 BOB. Try a larger amount.',
  );
  const bare = 'This amount is outside what the route accepts. Try another amount.';
  assert.equal(rampResolutionText({ code: 'LIMIT_BELOW_MINIMUM', resolutionAction: 'change_amount' }), bare);
  // A bound the failure does not break is not the reason: no number is shown for it.
  assert.equal(rampResolutionText({ ...below, code: 'LIMIT_ABOVE_MAXIMUM', limit: { ...below.limit, max: null } }), bare);

  assert.equal(rampNoRouteText([{ failure: below } as never]), 'This route takes at least 1,450 ARS. Try a larger amount.');
  assert.equal(
    rampNoRouteText([{ failure: below }, { failure: { ...below, limit: { ...below.limit, min: '2000' } } }] as never),
    'No route can take this amount right now. Try another amount.',
  );
  assert.equal(rampNoRouteText([]), 'There is no route for this currency and asset right now. Choose another one.');
});

const usdtPolygon = { kind: 'asset' as const, code: 'USDT', identifier: '0xc213', chain: 'POLYGON' as const };
const usdcOnPolygon = { kind: 'asset' as const, code: 'USDC', identifier: '0x3c49', chain: 'POLYGON' as const };
const step = (kind: string, status: string, signs = true) => ({ kind, status, signs, hash: null });

test('the next approval is the next step the user signs, else the next leg that signs', () => {
  const swap = {
    kind: 'SWAP',
    status: 'AWAITING_ACTION',
    from: usdtPolygon,
    to: usdcOnPolygon,
    signingMode: 'COSIGNED',
    steps: [step('approve', 'awaiting_approval'), step('swap', 'pending')],
  };
  const bridge = { kind: 'BRIDGE', status: 'PENDING', from: usdcOnPolygon, to: usdc, signingMode: 'COSIGNED', steps: [] };
  const provider = { kind: 'PROVIDER_ONRAMP', status: 'COMPLETED', from: bob, to: usdtPolygon, signingMode: null, steps: [] };
  assert.equal(rampNextApproval({ legs: [provider, swap, bridge] } as never), 'Swap USDT to USDC');
  const swapping = { ...swap, steps: [step('approve', 'done'), step('swap', 'awaiting_approval')] };
  assert.equal(rampNextApproval({ legs: [provider, swapping, bridge] } as never), 'Send to Stellar');
  const burning = {
    ...bridge,
    status: 'AWAITING_ACTION',
    steps: [step('burn', 'awaiting_approval'), step('attestation', 'pending', false), step('mint', 'pending', false)],
  };
  assert.equal(rampNextApproval({ legs: [provider, { ...swap, status: 'COMPLETED' }, burning] } as never), null);
  // An off-ramp's payment to the provider is signed by the user: it is the next approval until its leg starts.
  const payout = {
    kind: 'PROVIDER_OFFRAMP',
    status: 'PENDING',
    from: usdcOnPolygon,
    to: bob,
    signingMode: 'COSIGNED',
    steps: [],
  };
  assert.equal(rampNextApproval({ legs: [swapping, payout] } as never), rampLegTitle(payout as never));
  assert.equal(rampNextApproval({ legs: [{ ...payout, status: 'AWAITING_ACTION' }] } as never), null);
  assert.equal(rampNextApproval({ legs: [{ ...payout, kind: 'PROVIDER_ONRAMP' }] } as never), null);
});

test('deadlines are read on the server clock, not on a device clock that runs behind', () => {
  const inFive = new Date(Date.now() + 5 * 60_000).toISOString();
  const sign = { kind: 'SIGNATURE', actionId: 'a', legIndex: 0, chain: 'STELLAR', payload: {}, summary: '', expiresAt: inFive };
  const pending = { state: 'processing', pendingAction: sign } as never;
  assert.equal(describeRampAction(pending).canSign, true);
  // The device runs ten minutes behind the server: by the server's clock the signature lapsed.
  setServerClockOffset(600);
  try {
    assert.equal(describeRampAction(pending).canSign, false);
    assert.equal(rampPaymentTimeLeft(inFive), 0);
  } finally {
    setServerClockOffset(0);
  }
  assert.equal(describeRampAction(pending).canSign, true);
});

test('a chain step reads in the user terms, with what it is doing now', () => {
  const leg = { from: usdcOnPolygon, to: usdc };
  assert.equal(rampStepTitle({ kind: 'burn' }, leg as never), 'Send from Polygon');
  assert.equal(rampStepTitle({ kind: 'mint' }, leg as never), 'Arrives on Stellar');
  assert.equal(rampStepStatusText({ status: 'awaiting_approval', signs: true }), 'Waiting for your approval');
  assert.equal(rampStepStatusText({ status: 'confirming', signs: false }), 'In progress');
});

test('a running leg counts down its quoted time and stops at zero once late', () => {
  const startedAt = '2026-10-24T13:43:00.000Z';
  const at = (seconds: number) => Date.parse(startedAt) + seconds * 1000;
  assert.equal(rampLegTimeLeft({ etaSeconds: 30, startedAt }, at(12)), 18);
  assert.equal(rampLegTimeLeft({ etaSeconds: 30, startedAt }, at(45)), 0);
  assert.equal(rampLegTimeLeft({ etaSeconds: null, startedAt }, at(1)), null);
});

test('a missing trustline names the asset the route delivers; a detail that is not CODE:ISSUER names none', () => {
  const ars = 'ARS:GCLAJ3NUQJPUIXMOP6EEQOOK556X6JUBSQEDGIYN2QD4MBEF3EVKCMDR';
  assert.equal(
    rampResolutionText({ code: 'WALLET_TRUSTLINE_MISSING', resolutionAction: 'add_trustline', detail: ars }),
    'Your Stellar wallet must trust ARS to receive it. Add the ARS trustline and try again.',
  );
  const generic = 'Your Stellar wallet must trust the asset this route delivers. Add its trustline and try again.';
  assert.equal(
    rampResolutionText({ resolutionAction: 'add_trustline', detail: 'the Stellar wallet does not trust USDC' }),
    generic,
  );
  assert.equal(rampResolutionText({ resolutionAction: 'add_trustline' }), generic);
  assert.equal(
    rampNoRouteText([{ failure: { resolutionAction: 'add_trustline', detail: ars } }] as never),
    rampResolutionText({ resolutionAction: 'add_trustline', detail: ars }),
  );
});

test('a missing wallet names the network it is missing on; an unknown or absent detail keeps the generic text', () => {
  assert.equal(
    rampResolutionText({ code: 'WALLET_MISSING', resolutionAction: 'link_wallet', detail: 'STELLAR' }),
    'This route needs a Stellar wallet, which this account does not have. Choose another network.',
  );
  assert.equal(
    rampResolutionText({ code: 'WALLET_MISSING', resolutionAction: 'link_wallet', detail: 'SOLANA' }, 'es'),
    'Esta ruta necesita una billetera de Solana, que esta cuenta no tiene. Elige otra red.',
  );
  const generic = 'This route needs a wallet on another network.';
  assert.equal(rampResolutionText({ resolutionAction: 'link_wallet', detail: 'no STELLAR wallet' }), generic);
  assert.equal(rampResolutionText({ resolutionAction: 'link_wallet' }), generic);
});

test('an order that stopped says so in its title, never "Processing"', () => {
  assert.equal(describeRampAction({ state: 'failed', pendingAction: null } as never).title, 'Transfer did not go through');
  assert.equal(
    describeRampAction({ state: 'refunded', pendingAction: null } as never, 'es').title,
    'Transferencia reembolsada',
  );
  const held = { state: 'processing', pendingAction: null, nextPollAfter: null, failure: { code: 'PROVIDER_REJECTED' } };
  assert.equal(describeRampAction(held as never).title, 'On hold');
  assert.equal(describeRampAction({ state: 'processing', pendingAction: null } as never).title, 'Processing');
});

test('a stopped leg names why, and only a failure nobody but support can fix asks for support', () => {
  assert.equal(
    rampFailureReason({ code: 'PROVIDER_ORDER_EXPIRED' }, 'es'),
    'El pago no se hizo a tiempo, así que la orden se canceló.',
  );
  assert.equal(rampFailureReason({ code: 'INTERNAL_ERROR' }), null);
  assert.equal(rampFailureNeedsSupport({ resolutionAction: 'pollar_follows_up' }), true);
  assert.equal(rampFailureNeedsSupport({ resolutionAction: 'start_again' }), false);
});

test("the client's support contact wins whole; without one, the dashboard's, which defaults to Pollar's email", () => {
  const app = { email: 'support@pollar.xyz', url: null };
  assert.deepEqual(rampSupportContact({ url: 'https://help.app' }, app), { url: 'https://help.app' });
  assert.deepEqual(rampSupportContact(undefined, app), { email: 'support@pollar.xyz' });
  assert.deepEqual(rampSupportContact({}, { email: 'help@app.com', url: 'https://help.app' }), {
    email: 'help@app.com',
    url: 'https://help.app',
  });
  assert.equal(rampSupportContact(null, undefined), null);
});

test('a failed order that waits on a step of the user offers to open it; a form reads as details to correct', () => {
  const failure = {
    legIndex: 0,
    code: 'PROVIDER_VERIFICATION_REQUIRED',
    retryable: false,
    resolutionOwner: 'END_USER',
    resolutionAction: 'complete_verification',
    detail: '409 EMAIL_TAKEN',
  };
  const form = {
    corridorId: 'c',
    position: 1,
    completed: 0,
    total: 1,
    type: 'FORM',
    optionId: 'f',
    status: 'none',
  };
  const order = (requirement?: unknown) =>
    ({ failure: { ...failure, ...(requirement ? { requirement } : {}) }, legs: [] }) as never;

  const fix = rampOrderRequirement(order(form), 'es');
  assert.deepEqual([fix?.action, fix?.requirement.optionId], ['Corregir mis datos', 'f']);
  assert.equal(
    rampOrderResolutionText(order(form), 'es'),
    'Algunos de tus datos no fueron aceptados. Corrígelos y vuelve a intentarlo.',
  );
  // A KYC reads as on a route: verify, or nothing to do while it is under review.
  const kyc = rampOrderRequirement(order({ ...form, type: 'KYC', status: 'none' }), 'en');
  assert.ok(kyc?.action);
  assert.equal(rampOrderRequirement(order({ ...form, type: 'KYC', status: 'rejected' }), 'en')?.action, null);
  // Without a step the order keeps its resolution text and offers nothing to open.
  assert.equal(rampOrderRequirement(order(), 'en'), null);
  assert.equal(rampOrderResolutionText(order(), 'es'), 'Completa la verificación de identidad para continuar.');
});

test('a payment deadline two days out counts down in hours, never as a bare time of day', () => {
  // Coral's deposit window: created 2026-12-17 15:36:56 UTC, open until the 19th at the same time.
  const now = Date.parse('2026-12-17T15:37:00Z');
  const left = rampPaymentTimeLeft('2026-12-19T15:36:56.648+00:00', now)!;
  assert.equal(rampCountdown(left), '47 h 59 min 57 s');
  assert.equal(rampCountdown(rampPaymentTimeLeft('2026-12-19T15:36:56.648+00:00', now + 1000)!), '47 h 59 min 56 s');
  assert.equal(rampCountdown(65), '01 min 05 s');
  assert.equal(rampCountdown(9), '09 s');
  assert.equal(rampPaymentTimeLeft('2026-12-17T15:00:00Z', now), 0);
  assert.equal(rampPaymentTimeLeft(null, now), null);
});

test("a quote's rate leaves out the fees the user pays out of the amount, and names them apart", () => {
  const fee = (amount: string, currency: string, payer = 'END_USER', settlement = 'INLINE') => ({
    beneficiary: payer === 'END_USER' ? 'PROVIDER' : 'POLLAR',
    payer,
    settlement,
    basis: 'CRYPTO_OUT',
    basisAmount: '0',
    basisCurrency: currency,
    amount,
    currency,
    usdValue: null,
  });
  // The quote of 2026-12-21: 1,000 ARS for 0.113578 USDC, 0.45 USDT taken by the provider, 0.25 USD of Pollar's on the app.
  const quote = {
    amountIn: '1000',
    amountOut: '0.113578',
    legs: [{ providerFees: [fee('0.45', 'USDT'), fee('0.25', 'USD', 'APPLICATION', 'CREDITS')] }],
  } as never;
  const buy = rampQuoteRate(quote, { direction: 'ONRAMP', assetCode: 'USDC', fiatCurrency: 'ARS', language: 'en' });
  assert.deepEqual(buy, { rate: '1 USDC ≈ 1,774.38 ARS', fees: '0.45 USDT', feeLabel: 'Fee' });
  assert.equal(
    rampQuoteRate(quote, { direction: 'ONRAMP', assetCode: 'USDC', fiatCurrency: 'ARS', language: 'es' }).feeLabel,
    'Comisión',
  );

  // A sale: the crypto fee comes out of what is sent; a fee in the fiat out of what is paid.
  const sale = { amountIn: '11.5', amountOut: '18785', legs: [{ providerFees: [fee('0.45', 'USDT')] }] } as never;
  assert.equal(
    rampQuoteRate(sale, { direction: 'OFFRAMP', assetCode: 'USDT', fiatCurrency: 'ARS', language: 'en' }).rate,
    '1 USDT ≈ 1,700 ARS',
  );
  const pix = { amountIn: '101', amountOut: '20', legs: [{ providerFees: [fee('1', 'BRL')] }] } as never;
  assert.equal(
    rampQuoteRate(pix, { direction: 'ONRAMP', assetCode: 'BRLA', fiatCurrency: 'BRL', language: 'en' }).rate,
    '1 BRLA ≈ 5 BRL',
  );
  // Without fees of the user's the rate is the plain ratio, and nothing is named apart.
  const plain = rampQuoteRate({ amountIn: '100', amountOut: '20', legs: [{ providerFees: [] }] } as never, {
    direction: 'ONRAMP',
    assetCode: 'USDC',
    fiatCurrency: 'BOB',
  });
  assert.deepEqual([plain.rate, plain.fees], ['1 USDC ≈ 5 BOB', null]);
});

test('a payout account being verified is said as such, in the user language, naming no provider', () => {
  // A Dynerox sale waits on the user's CLABE (a 0.01 MXN test deposit); the generic "the provider is reviewing" said nothing.
  const view = (language: 'en' | 'es') =>
    describeRampAction(
      {
        state: 'created',
        pendingAction: {
          kind: 'KYC',
          actionId: 'k',
          legIndex: 0,
          steps: [
            { stepId: 'payout-account', purpose: 'verification', status: 'awaiting_provider', url: null, instructions: 'x' },
          ],
          url: null,
        },
      } as never,
      language,
    );
  assert.equal(view('es').title, 'Verificando tu cuenta bancaria');
  assert.match(view('es').note ?? '', /depósito de prueba/);
  assert.equal(view('en').title, 'Verifying your bank account');
  assert.doesNotMatch(view('es').note ?? '', /dynerox/i);
});

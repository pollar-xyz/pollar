// The backend codes the SDK turns into a message the end user can read.
// Run with `npm test` in packages/core (or `npm run test:unit` at the root).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authErrorMessage, resolveAuthError } from '../src/client/auth/errorMessages';
import {
  appUnavailableMessage,
  cosignRefusalMessage,
  onChainErrorCode,
  transactionErrorMessage,
} from '../src/lib/tx-error-messages';
import { AUTH_ERROR_CODES } from '../src/types';

test("an app out of Pollar credits (402) tells the user to reach the app's support, as every other flow does", () => {
  const resolved = resolveAuthError('SDK_CREDITS_INSUFFICIENT', 'fallback');
  assert.notEqual(resolved.message, 'fallback');
  assert.equal(resolved.message, transactionErrorMessage('SDK_CREDITS_INSUFFICIENT'));
  assert.match(resolved.message, /app's support/);
  assert.equal(resolved.errorCode, AUTH_ERROR_CODES.AUTH_FAILED);
});

test('an app with an overdue Pollar bill (402) reads the same as one out of credits', () => {
  const resolved = resolveAuthError('SDK_BILLING_OVERDUE', 'fallback');
  assert.equal(resolved.message, resolveAuthError('SDK_CREDITS_INSUFFICIENT', 'fallback').message);
  assert.equal(transactionErrorMessage('SDK_BILLING_OVERDUE'), transactionErrorMessage('SDK_CREDITS_INSUFFICIENT'));
  assert.equal(appUnavailableMessage({ code: 'SDK_BILLING_OVERDUE' }), transactionErrorMessage('SDK_CREDITS_INSUFFICIENT'));
});

test('an unknown code keeps the fallback, bucketed by its domain', () => {
  assert.deepEqual(resolveAuthError('TX_SOMETHING_NEW', 'fallback'), {
    message: 'fallback',
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  });
});

test('a payment to an account that does not exist says so, from the operation code behind txFailed', () => {
  assert.equal(onChainErrorCode('txFailed', 'paymentNoDestination'), 'TX_DESTINATION_NOT_FOUND');
  assert.equal(onChainErrorCode('op_no_destination,tx_failed'), 'TX_DESTINATION_NOT_FOUND');
  const message = transactionErrorMessage('TX_DESTINATION_NOT_FOUND');
  assert.match(message, /doesn't exist/);
  assert.match(message, /created and funded/);
  assert.equal(transactionErrorMessage(null, 'txFailed,paymentNoDestination'), message);
});

test('a bare on-chain code never reaches the screen', () => {
  assert.equal(onChainErrorCode('txFailed'), undefined);
  assert.equal(transactionErrorMessage(null, 'txFailed'), 'Something went wrong. Please try again.');
  assert.equal(transactionErrorMessage(null, 'The memo is too long.'), 'The memo is too long.');
});

test("the wallet provider's refusal shows its own reason, without the provider's code", () => {
  const refused = (message?: string) => ({
    code: 'SDK_COSIGN_SIGNER_REJECTED',
    body: message === undefined ? {} : { message },
  });
  assert.equal(
    cosignRefusalMessage(refused('TKY error 3: email is already set to user@fixture.invalid (Details: [])')),
    'The wallet provider refused the request: email is already set to user@fixture.invalid.',
  );
  assert.equal(
    cosignRefusalMessage(refused('Turnkey error 7: quorum not met  (Details: [])  ')),
    'The wallet provider refused the request: quorum not met.',
  );
  // Linear on a long hostile input (the pattern CodeQL flagged: many spaces).
  const started = Date.now();
  cosignRefusalMessage(refused('x' + ' '.repeat(50_000) + 'y'));
  assert.ok(Date.now() - started < 100);
  assert.equal(cosignRefusalMessage(refused()), transactionErrorMessage('SDK_COSIGN_SIGNER_REJECTED'));
  // An API that predates SDK_COSIGN_SIGNER_REJECTED answers the same refusal with the old code and the full name.
  assert.equal(
    cosignRefusalMessage({ code: 'SDK_COSIGN_TURNKEY_REJECTED', body: { message: 'Turnkey error 3: policy denied' } }),
    'The wallet provider refused the request: policy denied.',
  );
  assert.equal(cosignRefusalMessage({ code: 'SDK_COSIGN_UPSTREAM_ERROR', body: { message: 'x' } }), null);
  assert.equal(cosignRefusalMessage(new Error('x')), null);
});

test('an email the app refuses says why, in each language, under one bucket', () => {
  for (const code of ['EMAIL_DISPOSABLE_NOT_ALLOWED', 'EMAIL_BLOCKED']) {
    const resolved = resolveAuthError(code, 'Failed to send code');
    assert.notEqual(resolved.message, 'Failed to send code');
    assert.equal(resolved.errorCode, AUTH_ERROR_CODES.EMAIL_NOT_ALLOWED);
    for (const language of ['es', 'pt'] as const) {
      assert.notEqual(authErrorMessage(code, language), authErrorMessage(code, 'en'));
    }
  }
  assert.match(authErrorMessage('EMAIL_DISPOSABLE_NOT_ALLOWED', 'es') ?? '', /correos temporales/);
});

test('the codes a signing call ends in have a sentence in every language, not the developer text', () => {
  const codes = [
    'SDK_CONFIRMATION_DECLINED',
    'SDK_CONFIRMATION_UNAVAILABLE',
    'TRUSTLINE_HAS_BALANCE',
    'INSUFFICIENT_FUNDS_FOR_TRUSTLINE',
    'SDK_WALLET_NOT_READY',
    'SDK_WALLET_REQUIRED',
    'TX_INVALID_SIGNED_XDR',
    'SOROBAN_AUTH_SIGN_FAILED',
    'SDK_SWAP_NO_ROUTE',
    'SDK_SWAP_QUOTE_ERROR',
    'SDK_CARDS_FUNDING_WALLET_NOT_READY',
  ];
  for (const language of ['en', 'es', 'pt'] as const) {
    const generic = transactionErrorMessage(null, null, language);
    const seen = new Set<string>();
    for (const code of codes) {
      const message = transactionErrorMessage(code, null, language);
      assert.notEqual(message, generic, `${code} in ${language}`);
      seen.add(message);
    }
    assert.equal(seen.size, codes.length, `each code says its own thing in ${language}`);
  }
  // What the client puts in `details` for a prompt nobody shows is for the developer: the user reads the catalog's.
  const developer = "confirmation is 'prompt' but nothing shows the prompt: mount PollarProvider or subscribe";
  assert.doesNotMatch(transactionErrorMessage('SDK_CONFIRMATION_UNAVAILABLE', developer, 'es'), /PollarProvider/);
  assert.match(transactionErrorMessage('SDK_CONFIRMATION_DECLINED', 'the user declined the transaction', 'pt'), /cancelou/);
});

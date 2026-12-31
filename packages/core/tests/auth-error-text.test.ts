// The line a login modal shows for a failed login, in its language.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authStateErrorMessage } from '../src/client/auth/errorMessages';
import { AUTH_ERROR_CODES, type AuthErrorCode } from '../src/types';

test('a backend code the catalog knows reads in the language asked', () => {
  const state = {
    message: 'english from the flow',
    errorCode: AUTH_ERROR_CODES.EMAIL_CODE_INVALID,
    code: 'INVALID_EMAIL_CODE',
  };
  assert.match(authStateErrorMessage(state, 'en'), /isn't right/);
  assert.match(authStateErrorMessage(state, 'es'), /no es correcto/);
  assert.match(authStateErrorMessage(state, 'pt'), /não está certo/);
});

test('without a known code, English keeps the message of the flow and the others get the text of the bucket', () => {
  const state = { message: 'Wallet connection failed', errorCode: AUTH_ERROR_CODES.WALLET_CONNECT_FAILED };
  assert.equal(authStateErrorMessage(state, 'en'), 'Wallet connection failed');
  assert.match(authStateErrorMessage(state, 'es'), /billetera/);
  assert.match(authStateErrorMessage(state, 'pt'), /carteira/);
  assert.match(authStateErrorMessage({ ...state, code: 'SOMETHING_NEW' }, 'es'), /billetera/);
});

test('every bucket has a text in Spanish and Portuguese', () => {
  for (const errorCode of Object.values(AUTH_ERROR_CODES) as AuthErrorCode[]) {
    for (const language of ['es', 'pt'] as const) {
      const text = authStateErrorMessage({ message: 'english', errorCode }, language);
      assert.notEqual(text, 'english', `${errorCode} in ${language}`);
      assert.ok(text.length > 10);
    }
  }
});

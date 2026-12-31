// sendEmailCode turns sdk-api's refusal of an address into its own error state,
// carrying the backend code so the login modals can say why in their language.
// Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendEmailCode, verifyAndAuthenticate } from '../src/client/auth/emailFlow';
import { AUTH_ERROR_CODES, type AuthProviderContext, type AuthState } from '../src/types';

async function stateAfter(response: { data?: unknown; error?: unknown }): Promise<AuthState> {
  const states: AuthState[] = [];
  const ctx = {
    api: { POST: async () => response },
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    signal: new AbortController().signal,
    setAuthState: (state: AuthState) => states.push(state),
  } as unknown as AuthProviderContext;
  await sendEmailCode('someone@fldubai.com', 'session-1', ctx);
  return states[states.length - 1]!;
}

test('a disposable or blocklisted address ends in EMAIL_NOT_ALLOWED with the backend code', async () => {
  for (const code of ['EMAIL_DISPOSABLE_NOT_ALLOWED', 'EMAIL_BLOCKED']) {
    const state = await stateAfter({ error: { code, success: false } });
    assert.equal(state.step, 'error');
    if (state.step !== 'error') return;
    assert.equal(state.errorCode, AUTH_ERROR_CODES.EMAIL_NOT_ALLOWED);
    assert.equal(state.code, code);
    assert.notEqual(state.message, 'Failed to send code');
  }
});

test('a rate limit stays a retryable send failure, says to wait and keeps the login session', async () => {
  const state = await stateAfter({ error: { code: 'RATE_LIMITED', success: false } });
  assert.equal(state.step, 'error');
  if (state.step !== 'error') return;
  assert.equal(state.errorCode, AUTH_ERROR_CODES.EMAIL_SEND_FAILED);
  assert.match(state.message, /Wait a minute/);
  assert.equal(state.code, 'RATE_LIMITED');
  assert.ok(state.clientSessionId, 'the same session can send again');
});

test('any other failure stays a retryable send failure', async () => {
  const state = await stateAfter({ error: { code: 'SOMETHING_UNKNOWN', success: false } });
  assert.equal(state.step, 'error');
  if (state.step !== 'error') return;
  assert.equal(state.errorCode, AUTH_ERROR_CODES.EMAIL_SEND_FAILED);
  assert.equal(state.message, 'Failed to send code');
});

test('a code goes out, the flow moves on to entering it', async () => {
  const state = await stateAfter({ data: { success: true } });
  assert.equal(state.step, 'entering_code');
});

async function verifyStateAfter(response: { data?: unknown; error?: unknown }): Promise<AuthState> {
  const states: AuthState[] = [];
  const ctx = {
    api: { POST: async () => response },
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    signal: new AbortController().signal,
    setAuthState: (state: AuthState) => states.push(state),
    authenticate: async () => {
      states.push({ step: 'authenticating' });
    },
  } as unknown as AuthProviderContext;
  await verifyAndAuthenticate('123456', 'session-1', 'someone@example.com', ctx);
  return states[states.length - 1]!;
}

// sdk-api answers each of these with a 4xx `{ code, success: false }`, which
// openapi-fetch hands over as `error`.
test('a wrong code ends in EMAIL_CODE_INVALID, on the same login session', async () => {
  const state = await verifyStateAfter({ error: { code: 'INVALID_EMAIL_CODE', success: false } });
  assert.equal(state.step, 'error');
  if (state.step !== 'error') return;
  assert.equal(state.errorCode, AUTH_ERROR_CODES.EMAIL_CODE_INVALID);
  assert.equal(state.code, 'INVALID_EMAIL_CODE');
  assert.equal(state.clientSessionId, 'session-1');
  assert.equal(state.email, 'someone@example.com');
});

test('an expired code ends in EMAIL_CODE_EXPIRED', async () => {
  const state = await verifyStateAfter({ error: { code: 'EMAIL_CODE_EXPIRED', success: false } });
  assert.equal(state.step, 'error');
  if (state.step !== 'error') return;
  assert.equal(state.errorCode, AUTH_ERROR_CODES.EMAIL_CODE_EXPIRED);
  assert.equal(state.code, 'EMAIL_CODE_EXPIRED');
  assert.match(state.message, /expired/);
});

test('too many wrong codes says to wait, as a verify failure with the backend code', async () => {
  const state = await verifyStateAfter({ error: { code: 'EMAIL_CODE_LOCKED', success: false } });
  assert.equal(state.step, 'error');
  if (state.step !== 'error') return;
  assert.equal(state.errorCode, AUTH_ERROR_CODES.EMAIL_VERIFY_FAILED);
  assert.equal(state.code, 'EMAIL_CODE_LOCKED');
  assert.match(state.message, /Wait 15 minutes/);
});

test('any other verify failure stays the generic retryable one', async () => {
  const state = await verifyStateAfter({ error: { code: 'INTERNAL_SERVER_ERROR', success: false } });
  assert.equal(state.step, 'error');
  if (state.step !== 'error') return;
  assert.equal(state.errorCode, AUTH_ERROR_CODES.EMAIL_VERIFY_FAILED);
  assert.equal(state.code, undefined);
  assert.ok(state.clientSessionId);
});

test('a verified code goes on to authenticate', async () => {
  const state = await verifyStateAfter({ data: { success: true, code: 'SDK_EMAIL_CODE_VERIFIED' } });
  assert.equal(state.step, 'authenticating');
});

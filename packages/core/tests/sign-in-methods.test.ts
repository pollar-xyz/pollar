// The ways one account is signed in to: what each change sends, what it refuses
// before sending, and that every answer updates whether the user signs with a
// passkey. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/client-runtime';
import { registrationOf } from '../src/client/auth/passkeyFlow';
import { SignInMethods } from '../src/client/sign-in-methods';
import type { PasskeyCeremony, PasskeyRegistration, SignInMethodsState } from '../src/types';

const state = { methods: [], passkeySigning: { active: true } } as unknown as SignInMethodsState;
const created = { id: 'cred-1', response: { clientDataJSON: 'cdj', attestationObject: 'att', transports: ['internal', 7] } };

function methods(options: { refuse?: Record<string, string>; passkey?: PasskeyCeremony | null; proven?: string | null } = {}) {
  const calls: Array<[string, unknown]> = [];
  const seen: SignInMethodsState[] = [];
  const held: Array<PasskeyRegistration | null> = [];
  let sessions = 0;
  const call = (method: string) => async (path: string, init?: { body?: unknown; params?: { path?: unknown } }) => {
    calls.push([`${method} ${path}`, init?.body ?? init?.params?.path ?? null]);
    const code = options.refuse?.[path];
    if (code) return { error: { success: false, code } };
    if (path === '/auth/session') return { data: { content: { clientSessionId: `cs-${++sessions}` } } };
    if (path === '/auth/passkeys/challenge') return { data: { content: { challenge: 'chal' } } };
    return { data: { content: state } };
  };
  const passkey: PasskeyCeremony | null =
    options.passkey === undefined ? async () => ({ kind: 'register', response: created }) : options.passkey;
  const api = new SignInMethods({
    api: { GET: call('GET'), POST: call('POST'), DELETE: call('DELETE') } as never,
    requireSession: async () => {},
    passkey: () => passkey,
    proveProvider: async () => (options.proven === undefined ? 'cs-oauth' : options.proven),
    onState: (s) => seen.push(s),
    onPasskeyCreated: (r) => held.push(r),
  });
  return { api, calls, seen, held, paths: () => calls.map(([path]) => path) };
}

test('adding a passkey answers the challenge of a session of its own, and the wallet gets it too', async () => {
  const modes: string[] = [];
  const made = methods({
    passkey: async ({ challenge, mode }) => {
      modes.push(`${mode} ${challenge}`);
      return { kind: 'register', response: created };
    },
  });
  assert.equal(await made.api.addPasskey(), state);
  assert.deepEqual(modes, ['register chal']);
  assert.deepEqual(made.calls, [
    ['POST /auth/session', null],
    ['POST /auth/passkeys/challenge', { clientSessionId: 'cs-1' }],
    ['POST /auth/identities/passkey', { clientSessionId: 'cs-1', response: created }],
  ]);
  assert.deepEqual(made.held, [
    { challenge: 'chal', credentialId: 'cred-1', clientDataJson: 'cdj', attestationObject: 'att', transports: ['internal'] },
  ]);
  assert.deepEqual(made.seen, [state]);
});

test('it signs too only when asked', async () => {
  const made = methods();
  await made.api.addPasskey({ signs: true });
  await made.api.addPasskey({ signs: false });
  const bodies = made.calls.filter(([path]) => path === 'POST /auth/identities/passkey').map(([, body]) => body);
  assert.deepEqual(
    bodies.map((body) => (body as { signs?: boolean }).signs),
    [true, undefined],
  );
});

test('a closed or refused passkey is not kept as a way to recover the wallet', async () => {
  const closed = methods({
    passkey: async () => {
      throw Object.assign(new Error('closed'), { name: 'NotAllowedError' });
    },
  });
  await assert.rejects(closed.api.addPasskey(), { name: 'NotAllowedError' });
  assert.ok(!closed.paths().includes('POST /auth/identities/passkey'));

  const refused = methods({ refuse: { '/auth/identities/passkey': 'PASSKEY_VERIFICATION_FAILED' } });
  await assert.rejects(refused.api.addPasskey(), { code: 'PASSKEY_VERIFICATION_FAILED' });
  assert.deepEqual([closed.held, closed.seen, refused.held, refused.seen], [[], [], [], []]);
});

test('a device with no passkeys sends nothing', async () => {
  const made = methods({ passkey: null });
  assert.equal(made.api.passkeyAvailable, false);
  await assert.rejects(made.api.addPasskey(), { code: 'SDK_COSIGN_PASSKEY_UNAVAILABLE' });
  assert.deepEqual(made.calls, []);
});

test('turning passkey signing on and off, listing and removing each keep the new state', async () => {
  const made = methods();
  await made.api.list();
  await made.api.signWithPasskey('i-1');
  await made.api.signWithClick();
  await made.api.remove('i-2');
  assert.deepEqual(made.calls, [
    ['GET /auth/identities', null],
    ['POST /auth/passkeys/signing', { enabled: true, identityId: 'i-1' }],
    ['POST /auth/passkeys/signing', { enabled: false }],
    ['DELETE /auth/identities/{identityId}', { identityId: 'i-2' }],
  ]);
  assert.equal(made.seen.length, 4);
});

test('an email joins the account with the session its code proved, once', async () => {
  const made = methods();
  await assert.rejects(made.api.confirmEmail('123456'), { code: 'NO_READY_CLIENT_ID' });
  assert.deepEqual(made.calls, [], 'no code was sent, so there is nothing to check');
  await made.api.startEmail('me@fixture.invalid');
  await made.api.confirmEmail('123456');
  assert.deepEqual(made.calls, [
    ['POST /auth/session', null],
    ['POST /auth/email', { clientSessionId: 'cs-1', email: 'me@fixture.invalid' }],
    ['POST /auth/email/verify-code', { clientSessionId: 'cs-1', code: '123456' }],
    ['POST /auth/identities', { clientSessionId: 'cs-1' }],
  ]);
  await assert.rejects(made.api.confirmEmail('123456'), { code: 'NO_READY_CLIENT_ID' });
});

test('a wrong code can be typed again, and an email that was not sent leaves none waiting', async () => {
  const refuse: Record<string, string> = { '/auth/email/verify-code': 'INVALID_EMAIL_CODE' };
  const made = methods({ refuse });
  await made.api.startEmail('me@fixture.invalid');
  await assert.rejects(made.api.confirmEmail('000000'), { code: 'INVALID_EMAIL_CODE' });
  delete refuse['/auth/email/verify-code'];
  assert.equal(await made.api.confirmEmail('123456'), state);

  const unsent = methods({ refuse: { '/auth/email': 'EMAIL_SEND_FAILED' } });
  await assert.rejects(unsent.api.startEmail('me@fixture.invalid'), { code: 'EMAIL_SEND_FAILED' });
  await assert.rejects(unsent.api.confirmEmail('123456'), { code: 'NO_READY_CLIENT_ID' });
});

test('a lost passkey: the emailed code turns signing off and adds no method', async () => {
  const made = methods();
  await made.api.startEmail('me@fixture.invalid');
  await made.api.signWithClickByEmail('123456');
  assert.deepEqual(made.calls.at(-1), ['POST /auth/passkeys/signing', { enabled: false, clientSessionId: 'cs-1' }]);
  assert.ok(!made.paths().includes('POST /auth/identities'));
});

test('a provider joins with the session its page proved, and a page that did not open adds nothing', async () => {
  const made = methods();
  await made.api.addProvider('github');
  assert.deepEqual(made.calls, [['POST /auth/identities', { clientSessionId: 'cs-oauth' }]]);
  const blocked = methods({ proven: null });
  await assert.rejects(blocked.api.addProvider('google'), { code: 'SESSION_CREATE_FAILED' });
  assert.deepEqual(blocked.calls, []);
});

test("the server's refusals keep their code, and change nothing here", async () => {
  for (const [path, code, run] of [
    ['/auth/identities', 'SDK_IDENTITY_IN_USE', (m: SignInMethods) => m.addProvider('google')],
    ['/auth/identities/{identityId}', 'SDK_LAST_SIGN_IN_METHOD', (m: SignInMethods) => m.remove('i-1')],
    ['/auth/passkeys/signing', 'SDK_PASSKEY_SIGNING_ENFORCED', (m: SignInMethods) => m.signWithClick()],
  ] as const) {
    const made = methods({ refuse: { [path]: code } });
    await assert.rejects(run(made.api), { code });
    assert.deepEqual(made.seen, []);
  }
});

test('a registration missing what the wallet needs is not kept', () => {
  assert.equal(registrationOf('chal', null), null);
  assert.equal(registrationOf('chal', { id: 'c', response: { clientDataJSON: 'cdj' } }), null);
  assert.equal(registrationOf('chal', { response: created.response }), null);
  assert.deepEqual(
    registrationOf('chal', { ...created, response: { ...created.response, transports: undefined } })?.transports,
    [],
  );
});

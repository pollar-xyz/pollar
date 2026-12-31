// Which requests ask for a passkey, and what the prompt's answers turn into.
// sdk-api holds the rule (its `approvalRule`); a request missing here is refused
// there, so a user who signs with a passkey could not use it. Run with `npm test`
// in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/client-runtime';
import { PasskeyApprover } from '../src/client/passkey-signing';
import type { RecoveryPasskeyCeremony, SignInMethodsState } from '../src/types';

type Get = RecoveryPasskeyCeremony['get'];
const answer = { credentialId: 'cred-1', authenticatorData: 'ad', clientDataJson: 'cd', signature: 'sg' };
const signIn = (active: boolean): SignInMethodsState => ({
  methods: [],
  passkeySigning: { mode: 'OPTIONAL', active, setupRequired: false, credentialIds: active ? ['cred-1'] : [] },
});

function approver(options: { active?: boolean; get?: Get | null; list?: () => unknown; approval?: unknown } = {}) {
  const asked: Array<{ method: string; path: string; body: string }> = [];
  const prompts: Array<Parameters<Get>[0]> = [];
  const changes: Array<SignInMethodsState | null> = [];
  let reads = 0;
  const instance = new PasskeyApprover({
    api: () =>
      ({
        GET: async () => {
          reads++;
          return { data: { content: options.list ? await options.list() : signIn(options.active ?? true) } };
        },
        POST: async (_path: string, { body }: { body: (typeof asked)[number] }) => {
          asked.push(body);
          if (options.approval) return options.approval;
          return { data: { content: { required: true, approvalId: 'a-1', challenge: 'chal', credentialIds: ['cred-1'] } } };
        },
      }) as never,
    ceremony: () =>
      options.get === null
        ? undefined
        : {
            create: async () => assert.fail('signing creates no passkey'),
            get: async (request) => {
              prompts.push(request);
              return options.get ? options.get(request) : answer;
            },
          },
    onChange: (state) => changes.push(state),
  });
  const approve = (method: string, path: string, body = '{}') => instance.approve(method, `https://api.test${path}`, body);
  return { instance, approve, asked, prompts, changes, reads: () => reads };
}

const EXPORT = '{"path":"/public/v1/submit/export_wallet"}';

for (const [method, path, body] of [
  ['POST', '/v3/tx/build-sign-submit'],
  ['POST', '/v3/tx/sign'],
  ['POST', '/v3/tx/sign-and-send'],
  ['POST', '/v3/tx/sign-auth-entry'],
  ['POST', '/v3/stellar/sep53/sign'],
  ['POST', '/v3/wallet/transfer'],
  ['POST', '/v3/wallet/solana/transfer'],
  ['POST', '/v3/wallet/signer/build'],
  ['POST', '/v3/wallet/signer/submit'],
  ['POST', '/v3/solana/program-calls'],
  ['POST', '/v3/bridge/transfers'],
  ['POST', '/v3/cards/funding'],
  ['POST', '/v3/ramps/orders'],
  ['POST', '/v3/cosign/custody/migration'],
  ['POST', '/v3/cosign/custody/step'],
  ['POST', '/v3/cosign/relay', EXPORT],
  ['POST', '/v3/auth/identities'],
  ['POST', '/v3/auth/identities/passkey'],
  ['DELETE', '/v3/auth/identities/i-1'],
  ['POST', '/v3/auth/passkeys/signing'],
] as const) {
  test(`${method} ${path}${body ? ' (wallet export)' : ''} carries an approval of that request`, async () => {
    const made = approver();
    const header = await made.approve(method, path, body);
    assert.deepEqual(made.asked, [{ method, path, body: body ?? '{}' }]);
    assert.deepEqual(made.prompts, [{ challenge: 'chal', allowCredentials: ['cred-1'], userVerification: 'required' }]);
    assert.deepEqual(JSON.parse(Buffer.from(header!, 'base64url').toString()), { approvalId: 'a-1', ...answer });
  });
}

test('what only reads, quotes, or follows an approved order asks for nothing', async () => {
  const made = approver();
  for (const path of [
    '/v3/tx/build',
    '/v3/tx/submit',
    '/v3/swap/quote',
    '/v3/bridge/quote',
    '/v3/ramps/quotes',
    '/v3/ramps/orders/o-1/cancel',
    '/v3/ramps/orders/o-1/legs/0/signature',
    '/v3/solana/program-calls/simulate',
    '/v3/wallet/provision',
    '/v3/wallet/assets/trustline',
    '/v3/auth/refresh',
    '/v3/auth/logout',
    // The approval itself: asking for one here would never end.
    '/v3/auth/passkeys/approval',
    // A signature or a setup step: its own stamp, not an approval.
    '/v3/cosign/relay',
  ]) {
    assert.equal(await made.approve('POST', path), null, path);
  }
  assert.equal(made.prompts.length + made.asked.length + made.reads(), 0);
});

test('a user who signs with a click is asked only to turn passkey signing on', async () => {
  const made = approver({ active: false });
  assert.equal(await made.approve('POST', '/v3/tx/sign'), null);
  assert.equal(made.asked.length, 0);
  assert.ok(await made.approve('POST', '/v3/auth/passkeys/signing', '{"enabled":true,"identityId":"i"}'));
  assert.equal(made.prompts.length, 1);
});

for (const name of ['NotAllowedError', 'AbortError']) {
  test(`a prompt that ends in ${name} is a cancel, and the next try asks again`, async () => {
    let closed = true;
    const made = approver({
      get: async () => {
        if (closed) throw Object.assign(new Error('closed'), { name });
        return answer;
      },
    });
    await assert.rejects(made.approve('POST', '/v3/tx/sign'), { code: 'SDK_PASSKEY_CANCELLED' });
    closed = false;
    assert.ok(await made.approve('POST', '/v3/tx/sign'));
    assert.equal(made.asked.length, 2, 'each try gets a challenge of its own');
  });
}

test('any other failure of the prompt keeps its reason', async () => {
  const get: Get = async () => {
    throw Object.assign(new Error('the domain does not match'), { name: 'SecurityError' });
  };
  await assert.rejects(approver({ get }).approve('POST', '/v3/tx/sign'), { name: 'SecurityError' });
});

test('a client with no passkey ceremony says so instead of sending what the server would refuse', async () => {
  const made = approver({ get: null });
  await assert.rejects(made.approve('POST', '/v3/tx/sign'), { code: 'SDK_COSIGN_PASSKEY_UNAVAILABLE' });
  await assert.rejects(made.instance.stamp('{}'), { code: 'SDK_COSIGN_PASSKEY_UNAVAILABLE' });
});

test('a refused approval reports the code of the server, and prompts nobody', async () => {
  const made = approver({ approval: { error: { code: 'SDK_PASSKEY_SETUP_REQUIRED', success: false } } });
  await assert.rejects(made.approve('POST', '/v3/tx/sign'), { code: 'SDK_PASSKEY_SETUP_REQUIRED' });
  assert.equal(made.prompts.length, 0);
});

test('two signatures at once read the setting once', async () => {
  const made = approver();
  await Promise.all([made.approve('POST', '/v3/tx/sign'), made.approve('POST', '/v3/wallet/transfer')]);
  assert.equal(made.reads(), 1);
  assert.equal(made.prompts.length, 2);
});

test('a setting that cannot be read, or reads as something else, is read again next time', async () => {
  for (const broken of [() => ({}), () => Promise.reject(new Error('offline'))]) {
    let fails = true;
    const made = approver({ list: () => (fails ? broken() : signIn(true)) });
    assert.equal(await made.instance.state(), null);
    assert.equal(await made.approve('POST', '/v3/tx/sign'), null, 'the server decides');
    fails = false;
    assert.equal((await made.instance.state())?.active, true);
  }
});

test('an answer that lands after the sign-out says nothing about the next user', async () => {
  let land: (state: SignInMethodsState) => void = () => {};
  const made = approver({ list: () => new Promise((resolve) => (land = resolve)) });
  const reading = made.instance.signIn();
  await new Promise((r) => setImmediate(r));
  made.instance.remember(null);
  land(signIn(true));
  assert.equal(await reading, null);
  assert.deepEqual(made.changes, []);
});

test('a listener hears a change once', () => {
  const made = approver();
  const state = signIn(true);
  made.instance.remember(state);
  made.instance.remember(state);
  made.instance.remember(null);
  assert.deepEqual(made.changes, [state, null]);
});

test('a stamp signs the hash of the exact body, and a click user gets none', async () => {
  const made = approver();
  await made.instance.stamp('{"a":1}');
  await made.instance.stamp('{"a":2}');
  const [first, second] = made.prompts;
  assert.notEqual(first!.challenge, second!.challenge);
  assert.match(Buffer.from(first!.challenge, 'base64url').toString(), /^[0-9a-f]{64}$/);
  assert.equal(first!.userVerification, 'required');
  assert.equal(await approver({ active: false }).instance.stamp('{}'), null);
});

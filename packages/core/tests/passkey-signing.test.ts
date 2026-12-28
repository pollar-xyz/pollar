// Signing with a passkey: a request that makes Pollar sign carries the approval of
// that exact request, a co-signed wallet's request is stamped by the passkey, and
// a prompt the user closes sends nothing. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { json, makeClient, memoryStorage, sessionKey, sessionRow, type Call } from './helpers/client-runtime';
import type { RecoveryPasskeyCeremony } from '../src/types';

type Get = RecoveryPasskeyCeremony['get'];
const answered: Get = async () => ({ credentialId: 'cred-1', authenticatorData: 'ad', clientDataJson: 'cd', signature: 'sg' });
const closed: Get = async () => {
  throw Object.assign(new Error('closed'), { name: 'NotAllowedError' });
};

/** Closed whatever the test did: an open client keeps the process alive. */
const open: Array<{ destroy(): void }> = [];
afterEach(() => open.splice(0).forEach((c) => c.destroy()));

async function signedIn(
  options: { active?: boolean; get?: Get; required?: boolean; respond?: (call: Call) => Response | null } = {},
) {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const prompts: Array<Parameters<Get>[0]> = [];
  const signing = { mode: 'OPTIONAL', active: options.active ?? true, setupRequired: false, credentialIds: ['cred-1'] };
  const made = makeClient(
    (call) => {
      const own = options.respond?.(call);
      if (own) return own;
      if (call.path === '/auth/identities') return json({ success: true, content: { methods: [], passkeySigning: signing } });
      if (call.path === '/auth/passkeys/approval') {
        return json({
          success: true,
          content:
            options.required === false
              ? { required: false, approvalId: null, challenge: null, credentialIds: [] }
              : { required: true, approvalId: 'a-1', challenge: 'chal', credentialIds: ['cred-1'] },
        });
      }
      if (call.path === '/stellar/sep53/sign') {
        return json({ success: true, content: { signature: 'c2ln', signerAddress: 'GABC' } });
      }
      return json({ success: true, content: {} });
    },
    {
      storage,
      config: {
        recoveryPasskey: {
          create: async () => {
            throw new Error('not expected');
          },
          get: async (request) => {
            prompts.push(request);
            return (options.get ?? answered)(request);
          },
        },
      },
    },
  );
  open.push(made.client);
  await made.client.ready();
  const asked: Array<{ passkey?: boolean }> = [];
  made.client.onConfirmationRequest((pending) => {
    const next = pending[0];
    if (!next) return;
    asked.push(next);
    next.confirm();
  });
  return { ...made, prompts, asked, call: (path: string) => made.calls.find((c) => c.path === path) };
}
const approvalOf = (call: Call | undefined): Record<string, unknown> =>
  JSON.parse(Buffer.from(call!.headers.get('x-pollar-passkey')!, 'base64url').toString());

test('a signature goes out with the approval of its exact body', async () => {
  const made = await signedIn();
  const outcome = await made.client.stellar.sep53.signMessage('hello');
  assert.equal(outcome.status, 'signed');
  assert.deepEqual(made.prompts, [{ challenge: 'chal', allowCredentials: ['cred-1'], userVerification: 'required' }]);
  assert.equal(made.asked[0]?.passkey, true, 'the prompt before it says a passkey comes next');

  const asked = made.call('/auth/passkeys/approval')!.body as { method: string; path: string; body: string };
  assert.equal(asked.method, 'POST');
  assert.match(asked.path, /^\/v\d+\/stellar\/sep53\/sign$/);
  const sent = made.call('/stellar/sep53/sign')!;
  assert.deepEqual(JSON.parse(asked.body), sent.body);
  assert.deepEqual(approvalOf(sent), {
    approvalId: 'a-1',
    credentialId: 'cred-1',
    authenticatorData: 'ad',
    clientDataJson: 'cd',
    signature: 'sg',
  });
});

test('a user who signs with a click sees no passkey, and it is read once for the session', async () => {
  const made = await signedIn({ active: false });
  await made.client.stellar.sep53.signMessage('one');
  await made.client.stellar.sep53.signMessage('two');
  assert.equal(made.prompts.length, 0);
  assert.equal(made.asked[0]?.passkey, undefined);
  assert.equal(made.paths().filter((p) => p === 'GET /auth/identities').length, 1);
  assert.ok(!made.paths().includes('POST /auth/passkeys/approval'));
});

test('a request the server says needs none goes out without a prompt', async () => {
  const made = await signedIn({ required: false });
  await made.client.stellar.sep53.signMessage('hello');
  assert.equal(made.prompts.length, 0);
  assert.equal(made.call('/stellar/sep53/sign')!.headers.get('x-pollar-passkey'), null);
});

test('closing the passkey prompt sends nothing and says so', async () => {
  const made = await signedIn({ get: closed });
  const outcome = await made.client.stellar.sep53.signMessage('hello');
  assert.equal(outcome.status, 'error');
  assert.equal(outcome.status === 'error' && outcome.code, 'SDK_PASSKEY_CANCELLED');
  assert.equal(made.call('/stellar/sep53/sign'), undefined);
});

test('turned on from another device: the refused call makes the next one ask', async () => {
  let on = false;
  const made = await signedIn({
    respond: (call) => {
      if (call.path === '/auth/identities') {
        const passkeySigning = { mode: 'OPTIONAL', active: on, setupRequired: false, credentialIds: on ? ['cred-1'] : [] };
        return json({ success: true, content: { methods: [], passkeySigning } });
      }
      if (call.path === '/stellar/sep53/sign' && !call.headers.get('x-pollar-passkey')) {
        on = true;
        return json({ success: false, code: 'SDK_PASSKEY_SIGNATURE_REQUIRED' }, 409);
      }
      return null;
    },
  });
  assert.equal((await made.client.stellar.sep53.signMessage('hello')).status, 'error');
  assert.equal((await made.client.stellar.sep53.signMessage('hello')).status, 'signed');
  assert.equal(made.prompts.length, 1);
});

test('an app that requires a passkey the user does not have tells the interface to set one up', async () => {
  const made = await signedIn({
    active: false,
    respond: (call) =>
      call.path === '/stellar/sep53/sign' ? json({ success: false, code: 'SDK_PASSKEY_SETUP_REQUIRED' }, 409) : null,
  });
  let told = 0;
  made.client.onPasskeySetupRequired(() => told++);
  await made.client.stellar.sep53.signMessage('hello');
  assert.equal(told, 1);
});

const request = (over: Record<string, unknown>) =>
  ({
    id: 'req-1',
    status: 'PENDING',
    kind: 'ACCOUNT',
    network: 'STELLAR',
    intent: 'sign_and_send',
    subOrgId: 'sub-1',
    refreshable: false,
    activityId: null,
    ...over,
  }) as never;

test('the passkey stamps a co-signed signature, and the device key stamps the setup of the wallet', async () => {
  const made = await signedIn({
    respond: (call) =>
      call.path === '/cosign/relay'
        ? json({ success: true, content: { status: 200, body: {}, request: request({ status: 'APPROVED' }) } })
        : null,
  });
  const proposal = { path: '/public/v1/submit/sign_raw_payload', body: { organizationId: 'sub-1' } };
  (made.client.cosign as unknown as { verify: unknown }).verify = async () => ({ ok: true, proposal });
  const relayed = () => made.calls.filter((c) => c.path === '/cosign/relay').map((c) => c.body as Record<string, string>);

  await made.client.cosign.approve(request({ kind: 'TX' }));
  assert.equal(relayed()[0]!.stampHeader, 'X-Stamp-WebAuthn');
  assert.equal(JSON.parse(relayed()[0]!.stamp!).credentialId, 'cred-1');
  assert.equal(made.prompts[0]?.userVerification, 'required');

  for (const setup of [
    { kind: 'ACCOUNT' },
    { kind: 'TX', intent: 'account_create' },
    { kind: 'TX', operation: 'change_trust' },
  ]) {
    await made.client.cosign.approve(request(setup));
  }
  assert.deepEqual(
    relayed()
      .slice(1)
      .map((r) => r.stampHeader),
    [undefined, undefined, undefined],
  );
  assert.equal(made.prompts.length, 1);
});

test('a Google account the user proves in its own page joins the account, and the user stays signed in', async () => {
  const pages: string[] = [];
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const linked = { methods: [{ provider: 'google' }], passkeySigning: { active: false } };
  const made = makeClient(
    (call) => {
      if (call.path === '/auth/session') return json({ success: true, content: { clientSessionId: 'cs_link' } });
      if (call.path.startsWith('/auth/session/status/')) return json({ success: true, content: { status: 'READY' } });
      if (call.path === '/auth/identities' && call.method === 'POST') return json({ success: true, content: linked });
      return json({ success: true, content: {} });
    },
    {
      storage,
      config: {
        oauthRedirectUri: 'myapp://auth',
        openAuthUrl: async ({ getUrl }) => void pages.push((await getUrl())!),
      },
    },
  );
  open.push(made.client);
  await made.client.ready();
  const before = made.client.getAuthState().step;
  assert.deepEqual(await made.client.signInMethods.addProvider('google'), linked);
  assert.match(pages[0]!, /\/auth\/google\?.*client_session_id=cs_link/);
  const post = made.calls.find((c) => c.path === '/auth/identities' && c.method === 'POST')!;
  assert.deepEqual(post.body, { clientSessionId: 'cs_link' });
  assert.ok(post.headers.get('authorization'), 'it is the signed-in user who adds it');
  assert.equal(made.client.getAuthState().step, before);
  assert.ok(!made.paths().includes('POST /auth/login'));
});

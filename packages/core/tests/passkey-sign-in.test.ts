// The passkey sign-in, the passkey the wallet takes as a recovery method, and
// the ways one account is signed in to. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeClient, json } from './helpers/client-runtime';
import { CosignRecovery } from '../src/cosign/recovery';
import { AUTH_ERROR_CODES } from '../src/types';
import type { PasskeyCeremony } from '../src/types';

const settle = async () => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 5));
};
const created = { id: 'cred-1', response: { clientDataJSON: 'cdj', attestationObject: 'att', transports: ['internal'] } };
const ceremony: PasskeyCeremony = async ({ mode }) =>
  mode === 'register' ? { kind: 'register', response: created } : { kind: 'login', response: { id: 'cred-1' } };

const server = (refuse?: string) => (call: { path: string }) => {
  if (call.path === '/auth/session') return json({ success: true, content: { clientSessionId: 'cs_1' } });
  if (call.path === '/auth/passkeys/challenge')
    return json({ success: true, content: { clientSessionId: 'cs_1', challenge: 'chal' } });
  if (refuse) return json({ success: false, code: refuse }, 409);
  return json({ success: false, code: 'STOP_HERE' }, 404);
};

for (const [method, path] of [
  ['loginWithPasskey', '/auth/passkeys/login'],
  ['signUpWithPasskey', '/auth/passkeys/register'],
] as const) {
  test(`${method} runs the ceremony over the server's challenge and posts it to ${path}`, async () => {
    const seen: string[] = [];
    const made = makeClient(server('PASSKEY_UNKNOWN_CREDENTIAL'), {
      config: {
        passkey: async (ctx) => {
          seen.push(`${ctx.mode} ${ctx.challenge}`);
          return ceremony(ctx);
        },
      },
    });
    await made.client.ready();
    made.client[method]();
    await settle();
    assert.deepEqual(seen, [`${method === 'loginWithPasskey' ? 'login' : 'register'} chal`]);
    assert.deepEqual(made.paths(), ['POST /auth/session', 'POST /auth/passkeys/challenge', `POST ${path}`]);
    const state = made.client.getAuthState();
    assert.equal(state.step === 'error' && state.code, 'PASSKEY_UNKNOWN_CREDENTIAL');
    made.client.destroy();
  });
}

test('the retired smart wallet methods end in an error and ask the server nothing', async () => {
  const made = makeClient(server(), { config: { passkey: ceremony } });
  await made.client.ready();
  made.client.createSmartWallet();
  const state = made.client.getAuthState();
  assert.equal(state.step === 'error' && state.code, 'SDK_SMART_WALLET_RETIRED');
  assert.equal(state.step === 'error' && state.errorCode, AUTH_ERROR_CODES.PASSKEY_FAILED);
  assert.deepEqual(made.paths(), []);
  made.client.destroy();
});

test('sign-in methods need a session', async () => {
  const made = makeClient(server(), { config: { passkey: ceremony } });
  await made.client.ready();
  await assert.rejects(made.client.signInMethods.list(), { code: 'NO_SESSION' });
  assert.deepEqual(made.paths(), []);
  made.client.destroy();
});

const held = {
  challenge: 'chal',
  credentialId: 'cred-1',
  clientDataJson: 'cdj',
  attestationObject: 'att',
  transports: ['internal', 'unknown'],
};

function recovery(options: { required?: boolean; relayFails?: boolean } = {}) {
  let configured = false;
  const relays: Array<{ path: string; body: Record<string, unknown> }> = [];
  const instance = new CosignRecovery({
    api: {
      GET: async () => ({
        data: {
          content: {
            required: options.required ?? true,
            configured,
            subOrgId: 'sub-1',
            endUserId: 'tk-user',
            passkeys: configured ? [{ credentialId: 'cred-1' }] : [],
          },
        },
      }),
    } as never,
    publicKeyHex: async () => '',
    relay: async (path: string, body: Record<string, unknown>) => {
      relays.push({ path, body });
      if (options.relayFails) return { status: 400, body: {} };
      configured = true;
      return { status: 200, body: { activity: { status: 'ACTIVITY_STATUS_COMPLETED' } } };
    },
    relayStamped: async () => ({ status: 200, body: {} }),
    devices: async () => ({}) as never,
  } as never);
  return { instance, relays };
}

test('the sign-in passkey becomes a recovery method once, for every read that waits on it', async () => {
  const { instance, relays } = recovery();
  instance.holdPasskey(held);
  const states = await Promise.all([instance.status(), instance.status()]);
  assert.deepEqual(
    states.map((s) => s.configured),
    [true, true],
  );
  await instance.status();
  assert.equal(relays.length, 1);
  const [authenticator] = (relays[0]!.body.parameters as { authenticators: Array<Record<string, unknown>> }).authenticators;
  assert.equal(authenticator?.challenge, 'chal');
  assert.deepEqual((authenticator?.attestation as { transports: string[] }).transports, ['AUTHENTICATOR_TRANSPORT_INTERNAL']);
});

test('it waits for a wallet that needs one, and a refusal leaves the wallet asking for a method', async () => {
  const none = recovery({ required: false });
  none.instance.holdPasskey(held);
  await none.instance.status();
  assert.equal(none.relays.length, 0);

  const refused = recovery({ relayFails: true });
  refused.instance.holdPasskey(held);
  assert.equal((await refused.instance.status()).configured, false);
  await refused.instance.status();
  assert.equal(refused.relays.length, 1);
});

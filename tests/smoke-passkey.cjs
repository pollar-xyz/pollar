// @pollar smoke test - passkeys in the browser, from the button to the request:
// the ceremonies of @pollar/react over a software authenticator, a signature
// confirmed with one, the sign-in, the sign-in methods modal and the receive
// modal of a user with no other way in.
//
// The authenticator verifies the user (fingerprint, face, PIN) only when it is
// asked with `userVerification: 'required'`, which `preferred` lets a real one do.
// sdk-api refuses an answer without it, so every signature has to require it.
//
// Run with `node tests/smoke-passkey.cjs` after `npm run build`.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { JSDOM } = require('jsdom');

const RP_ID = 'demo.test';
const dom = new JSDOM('<html><body></body></html>', { url: `https://${RP_ID}/` });
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'Element',
  'Node',
  'Event',
  'localStorage',
  'sessionStorage',
])
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
globalThis.PublicKeyCredential = class PublicKeyCredential {};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// --- A software authenticator behind navigator.credentials ---------------------
const USER_VERIFIED = 0x04;
const CREDENTIAL_ID = 'Y3JlZC0x';
const buffer = (value) => Uint8Array.from(Buffer.from(value)).buffer;
const text = (value) => Buffer.from(value).toString('base64url');
const clientData = (type, challenge) =>
  buffer(JSON.stringify({ type, challenge: text(challenge), origin: `https://${RP_ID}` }));
const domError = (name) => Object.assign(new Error(name), { name });

/** Every prompt the browser showed, and what the next one answers. */
const prompts = [];
let failWith = null;
Object.defineProperty(dom.window.navigator, 'credentials', {
  value: {
    async get({ publicKey }) {
      prompts.push({ type: 'get', publicKey });
      if (failWith) throw domError(failWith);
      const flags = 0x01 | (publicKey.userVerification === 'required' ? USER_VERIFIED : 0);
      const authenticatorData = Buffer.concat([
        createHash('sha256').update(publicKey.rpId).digest(),
        Buffer.from([flags]),
        Buffer.alloc(4),
      ]);
      return {
        id: CREDENTIAL_ID,
        rawId: buffer('cred-1'),
        type: 'public-key',
        response: {
          authenticatorData: buffer(authenticatorData),
          clientDataJSON: clientData('webauthn.get', publicKey.challenge),
          signature: buffer('signature'),
        },
        getClientExtensionResults: () => ({}),
      };
    },
    async create({ publicKey }) {
      prompts.push({ type: 'create', publicKey });
      if (failWith) throw domError(failWith);
      return {
        id: CREDENTIAL_ID,
        rawId: buffer('cred-1'),
        type: 'public-key',
        response: {
          attestationObject: buffer('attestation'),
          clientDataJSON: clientData('webauthn.create', publicKey.challenge),
          getTransports: () => ['internal', 'hybrid'],
        },
        getClientExtensionResults: () => ({}),
      };
    },
  },
});
const verified = (authenticatorData) => (Buffer.from(authenticatorData, 'base64url')[32] & USER_VERIFIED) !== 0;
const takePrompts = () => prompts.splice(0);

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { PollarClient } = require('../packages/core/dist/index.js');
const react = require('../packages/react/dist/index.js');
const { PollarProvider, usePollar, browserPasskeyCeremony, browserPasskeySigner, browserRecoveryPasskey } = react;
const h = React.createElement;

let count = 0;
async function test(name, run) {
  takePrompts();
  failWith = null;
  try {
    await run();
  } catch (err) {
    console.error(`FAIL  ${name}`);
    throw err;
  }
  count++;
  console.log(`  OK    ${name}`);
}

const settle = (ms = 40) => act(async () => new Promise((r) => setTimeout(r, ms)));
const page = () => document.body.textContent;
const button = (label) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label,
  );
async function click(label) {
  const found = button(label);
  assert.ok(found, `no "${label}" button in: ${page()}`);
  await act(async () => found.click());
  await settle();
}
/** Type into a controlled input the way a browser does: through the element's own setter, then an input event. */
async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

// --- sdk-api -------------------------------------------------------------------
const passkey = (over) => ({
  id: 'i-passkey',
  provider: 'passkey',
  email: null,
  createdAt: '2026-01-02T00:00:00Z',
  removable: true,
  signs: true,
  ...over,
});
const emailMethod = { ...passkey(), id: 'i-email', provider: 'email', email: 'user@fixture.invalid', signs: false };
const signing = (over) => ({ mode: 'OPTIONAL', active: true, setupRequired: false, credentialIds: [CREDENTIAL_ID], ...over });
const ok = (content) => ({ status: 200, body: { success: true, content } });
const refused = (code, status = 409) => ({ status, body: { success: false, code } });

/** A signed-in (or signed-out) app over a server that answers with `respond` first. */
async function mounted({ respond = () => null, state, styles = {}, signedIn = true, network = 'testnet', locale = 'en' }) {
  const calls = [];
  const apiKey = `pub_${network}_passkey_${count}_${locale}`;
  const store = new Map();
  if (signedIn) {
    const hash = createHash('sha256').update(apiKey).digest('hex').slice(0, 32);
    store.set(
      `pollar:${hash}:session`,
      JSON.stringify({
        clientSessionId: 'cs_1',
        userId: 'u',
        status: 'CONSUMED',
        token: { accessToken: 'AT', refreshToken: 'RT', expiresAt: Math.floor(Date.now() / 1000) + 600 },
        user: { ready: true },
        wallet: {
          type: 'internal',
          chain: 'STELLAR',
          address: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
          provisioning: 'READY',
        },
      }),
    );
  }
  const client = new PollarClient({
    apiKey,
    baseUrl: 'https://api.test',
    logLevel: 'silent',
    locale,
    retry: { attempts: 1 },
    storage: {
      get: async (key) => store.get(key) ?? null,
      set: async (key, value) => void store.set(key, value),
      remove: async (key) => void store.delete(key),
    },
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const sent = await request.text();
      const call = {
        method: request.method,
        path: new URL(request.url).pathname.replace(/^\/v\d+/, ''),
        raw: sent,
        body: sent ? JSON.parse(sent) : null,
        approval: request.headers.get('x-pollar-passkey'),
      };
      calls.push(call);
      let answer = respond(call);
      if (!answer && call.path === '/auth/identities' && call.method === 'GET') answer = ok(state);
      if (!answer && call.path === '/auth/session') answer = ok({ clientSessionId: 'cs_new' });
      if (!answer && call.path === '/auth/passkeys/challenge') {
        answer = ok({ clientSessionId: 'cs_new', challenge: text('server-challenge') });
      }
      if (!answer && call.path === '/auth/passkeys/approval') {
        // A fresh sign-in stands in for the passkey of a user who lost it.
        const required = !('clientSessionId' in JSON.parse(call.body.body || '{}'));
        answer = ok({
          required,
          approvalId: required ? 'a-1' : null,
          challenge: required ? text('approval-challenge') : null,
          credentialIds: required ? [CREDENTIAL_ID] : [],
        });
      }
      if (!answer && call.path === '/stellar/sep53/sign') {
        // What sdk-api does with it: no approval, or one whose authenticator did not verify the user, signs nothing.
        const approval = call.approval && JSON.parse(Buffer.from(call.approval, 'base64url').toString());
        if (state?.passkeySigning.active && !approval) answer = refused('SDK_PASSKEY_SIGNATURE_REQUIRED');
        else if (approval && !verified(approval.authenticatorData)) answer = refused('SDK_PASSKEY_APPROVAL_INVALID', 403);
        else answer = ok({ signature: 'c2ln', signerAddress: 'GABC' });
      }
      answer ??= call.path.startsWith('/cosign') ? refused('SDK_COSIGN_REQUEST_NOT_FOUND', 404) : ok({});
      return new Response(JSON.stringify(answer.body), {
        status: answer.status,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  let ctx;
  const Host = () => {
    ctx = usePollar();
    return null;
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      h(
        PollarProvider,
        {
          client,
          appConfig: {
            application: { name: 'Fixture', network, chains: ['STELLAR'], signConfirmation: { mode: 'PROMPT' } },
            styles,
          },
        },
        h(Host),
      ),
    );
  });
  await settle();
  return {
    client,
    calls,
    ctx: () => ctx,
    sent: (path, method = 'POST') => calls.filter((c) => c.path === path && c.method === method),
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
      client.destroy();
    },
  };
}

(async () => {
  console.log('Ceremonies');

  await test('a signature asks the browser to verify the user, and gets an answer that did', async () => {
    const answer = await browserRecoveryPasskey.get({
      challenge: text('chal'),
      allowCredentials: [CREDENTIAL_ID],
      userVerification: 'required',
    });
    const [{ publicKey }] = takePrompts();
    assert.equal(publicKey.userVerification, 'required');
    assert.ok(verified(answer.authenticatorData));
  });

  await test('a wallet recovery only prefers it, so a passkey of a device with no screen lock still recovers', async () => {
    const answer = await browserRecoveryPasskey.get({ challenge: text('chal'), allowCredentials: [CREDENTIAL_ID] });
    const [{ publicKey }] = takePrompts();
    assert.equal(publicKey.userVerification, 'preferred');
    assert.equal(verified(answer.authenticatorData), false);
  });

  await test('a signature goes to the domain of the page, for the given passkeys, over the exact challenge', async () => {
    const answer = await browserRecoveryPasskey.get({
      challenge: text('chal'),
      allowCredentials: [CREDENTIAL_ID, text('two')],
    });
    const [{ publicKey }] = takePrompts();
    assert.equal(publicKey.rpId, RP_ID);
    assert.equal(Buffer.from(publicKey.challenge).toString(), 'chal');
    assert.deepEqual(
      publicKey.allowCredentials.map((c) => [c.type, text(c.id)]),
      [
        ['public-key', CREDENTIAL_ID],
        ['public-key', text('two')],
      ],
    );
    assert.equal(answer.credentialId, CREDENTIAL_ID);
    assert.equal(answer.signature, text('signature'));
    assert.equal(JSON.parse(Buffer.from(answer.clientDataJson, 'base64url')).challenge, text('chal'));
  });

  await test('a new recovery passkey verifies the user and carries what the wallet needs of it', async () => {
    const created = await browserRecoveryPasskey.create({ challenge: text('chal'), userName: 'me' });
    const [{ publicKey }] = takePrompts();
    assert.equal(publicKey.authenticatorSelection.userVerification, 'required');
    assert.deepEqual(publicKey.rp, { id: RP_ID, name: RP_ID });
    assert.equal(publicKey.user.name, 'me');
    assert.deepEqual(created, {
      credentialId: CREDENTIAL_ID,
      clientDataJson: text(clientData('webauthn.create', 'chal')),
      attestationObject: text('attestation'),
      transports: ['internal', 'hybrid'],
    });
  });

  await test('a new sign-in passkey is discoverable, verified, and of the one algorithm the wallet takes', async () => {
    const { kind } = await browserPasskeyCeremony({ challenge: text('chal'), mode: 'register' });
    await browserPasskeyCeremony({ challenge: text('chal'), mode: 'register' });
    const [first, second] = takePrompts().map((p) => p.publicKey);
    assert.equal(kind, 'register');
    assert.deepEqual(first.authenticatorSelection.residentKey, 'required');
    assert.deepEqual(first.authenticatorSelection.userVerification, 'required');
    assert.deepEqual(first.pubKeyCredParams, [{ type: 'public-key', alg: -7 }]);
    assert.notEqual(text(first.user.id), text(second.user.id), 'a repeated handle would replace the first passkey');
  });

  await test('a sign-in verifies the user, names no passkey, and creates none when it is closed', async () => {
    const { kind } = await browserPasskeyCeremony({ challenge: text('chal'), mode: 'login' });
    const [{ publicKey }] = takePrompts();
    assert.equal(kind, 'login');
    assert.equal(publicKey.userVerification, 'required');
    assert.equal(publicKey.allowCredentials?.length ?? 0, 0);
    failWith = 'NotAllowedError';
    await assert.rejects(browserPasskeyCeremony({ challenge: text('chal'), mode: 'login' }), { name: 'NotAllowedError' });
    assert.deepEqual(
      takePrompts().map((p) => p.type),
      ['get'],
    );
  });

  await test('a smart wallet that moves its funds signs the raw digest, verified', async () => {
    await browserPasskeySigner({ credentialId: CREDENTIAL_ID, challenge: '00ff10' });
    const [{ publicKey }] = takePrompts();
    assert.equal(Buffer.from(publicKey.challenge).toString('hex'), '00ff10');
    assert.equal(publicKey.userVerification, 'required');
  });

  console.log('Signing');
  const signer = { methods: [emailMethod, passkey()], passkeySigning: signing() };

  for (const [locale, label] of [
    ['en', 'Confirm with passkey'],
    ['es', 'Confirmar con passkey'],
    ['pt', 'Confirmar com passkey'],
  ]) {
    await test(`${locale}: the review, then the click, then the passkey, and the server takes it`, async () => {
      const app = await mounted({ state: signer, locale });
      let outcome;
      await act(async () => void app.client.stellar.sep53.signMessage('hello').then((o) => (outcome = o)));
      await settle();
      assert.equal(prompts.length, 0, 'the passkey is not asked for before the click');
      await click(label);
      assert.equal(outcome?.status, 'signed', JSON.stringify(outcome));
      const [{ publicKey }] = takePrompts();
      assert.equal(publicKey.userVerification, 'required');
      assert.equal(Buffer.from(publicKey.challenge).toString(), 'approval-challenge');
      const [approval] = app.sent('/auth/passkeys/approval');
      const [sent] = app.sent('/stellar/sep53/sign');
      assert.equal(approval.body.body, sent.raw, 'the approval is of the exact bytes sent');
      await app.unmount();
    });
  }

  await test('a closed passkey sends nothing, and the next try signs', async () => {
    const app = await mounted({ state: signer });
    const attempt = async () => {
      let outcome;
      await act(async () => void app.client.stellar.sep53.signMessage('hello').then((o) => (outcome = o)));
      await settle();
      await click('Confirm with passkey');
      return outcome;
    };
    failWith = 'NotAllowedError';
    assert.equal((await attempt()).code, 'SDK_PASSKEY_CANCELLED');
    assert.equal(app.sent('/stellar/sep53/sign').length, 0);
    failWith = null;
    assert.equal((await attempt()).status, 'signed');
    await app.unmount();
  });

  await test('declining the review never opens the passkey', async () => {
    const app = await mounted({ state: signer });
    let outcome;
    await act(async () => void app.client.stellar.sep53.signMessage('hello').then((o) => (outcome = o)));
    await settle();
    await click('Close');
    await click('Close and cancel');
    assert.equal(outcome.code, 'SDK_CONFIRMATION_DECLINED');
    assert.equal(prompts.length, 0);
    assert.equal(app.sent('/auth/passkeys/approval').length, 0);
    await app.unmount();
  });

  await test('a user who signs with a click sees the plain button and no passkey', async () => {
    const state = { methods: [emailMethod], passkeySigning: signing({ active: false, credentialIds: [] }) };
    const app = await mounted({ state });
    let outcome;
    await act(async () => void app.client.stellar.sep53.signMessage('hello').then((o) => (outcome = o)));
    await settle();
    assert.equal(button('Confirm with passkey'), undefined);
    await click('Confirm');
    assert.equal(outcome.status, 'signed');
    assert.equal(prompts.length, 0);
    await app.unmount();
  });

  console.log('Sign-in');
  const login = { emailEnabled: true };

  await test('the login offers a passkey only when the app shows it', async () => {
    for (const shown of [true, false]) {
      const app = await mounted({ signedIn: false, styles: { ...login, passkeyLogin: shown } });
      await act(async () => app.ctx().openLoginModal());
      await settle();
      assert.equal(!!button('Passkey'), shown);
      await app.unmount();
    }
  });

  for (const [label, type, path] of [
    ['Sign in with my passkey', 'get', '/auth/passkeys/login'],
    ['Create an account with a passkey', 'create', '/auth/passkeys/register'],
  ]) {
    await test(`"${label}" runs one ceremony over the server's challenge and posts it to ${path}`, async () => {
      const app = await mounted({
        signedIn: false,
        styles: { ...login, passkeyLogin: true },
        respond: (call) => (call.path === path ? refused('PASSKEY_UNKNOWN_CREDENTIAL', 404) : null),
      });
      await act(async () => app.ctx().openLoginModal());
      await settle();
      await click('Passkey');
      assert.match(page(), /Already have an account\?/, 'it says that creating one opens another account');
      await click(label);
      await settle(80);
      const shown = takePrompts();
      assert.deepEqual(
        shown.map((p) => p.type),
        [type],
      );
      assert.equal(Buffer.from(shown[0].publicKey.challenge).toString(), 'server-challenge');
      const [posted] = app.sent(path);
      assert.equal(posted.body.clientSessionId, 'cs_new');
      assert.equal(posted.body.response.id, CREDENTIAL_ID);
      const state = app.client.getAuthState();
      assert.equal(state.code, 'PASSKEY_UNKNOWN_CREDENTIAL');
      await app.unmount();
    });
  }

  await test('closing the sign-in passkey posts nothing and lets the user try again', async () => {
    const app = await mounted({ signedIn: false, styles: { ...login, passkeyLogin: true } });
    await act(async () => app.ctx().openLoginModal());
    await settle();
    await click('Passkey');
    failWith = 'NotAllowedError';
    await click('Sign in with my passkey');
    await settle(80);
    assert.equal(app.client.getAuthState().errorCode, 'PASSKEY_FAILED');
    assert.equal(app.sent('/auth/passkeys/login').length + app.sent('/auth/passkeys/register').length, 0);
    assert.equal(button('Sign in with my passkey')?.disabled, false);
    await app.unmount();
  });

  console.log('Ways to sign in');
  const open = async (app) => {
    await act(async () => app.ctx().openSignInMethodsModal());
    await settle();
  };

  await test('adding a passkey registers it on this account and shows it', async () => {
    const before = {
      methods: [{ ...emailMethod, removable: false }],
      passkeySigning: signing({ active: false, credentialIds: [] }),
    };
    const after = { ...before, methods: [emailMethod, passkey({ signs: false })] };
    const app = await mounted({
      state: before,
      respond: (call) => (call.path === '/auth/identities/passkey' ? ok(after) : null),
    });
    await open(app);
    assert.equal(button('Remove user@fixture.invalid'), undefined, 'the only way in cannot be removed');
    await click('Add a passkey');
    assert.deepEqual(
      takePrompts().map((p) => p.type),
      ['create'],
    );
    assert.equal(app.sent('/auth/identities/passkey')[0].body.clientSessionId, 'cs_new');
    assert.equal(app.sent('/auth/passkeys/register').length, 0, 'it opens no new account');
    assert.ok(button('Remove Passkey'));
    assert.ok(button('Sign with it'));
    await app.unmount();
  });

  await test('closing the passkey while adding one says so and changes nothing', async () => {
    const state = { methods: [emailMethod], passkeySigning: signing({ active: false, credentialIds: [] }) };
    const app = await mounted({ state });
    await open(app);
    failWith = 'NotAllowedError';
    await click('Add a passkey');
    assert.match(document.querySelector('[role=alert]').textContent, /The passkey was not created/);
    assert.equal(app.sent('/auth/identities/passkey').length, 0);
    assert.equal(button('Add a passkey').disabled, false);
    await app.unmount();
  });

  await test('turning signing on asks for the passkey first, though it is still off', async () => {
    const off = {
      methods: [emailMethod, passkey({ signs: false })],
      passkeySigning: signing({ active: false, credentialIds: [] }),
    };
    const app = await mounted({ state: off, respond: (call) => (call.path === '/auth/passkeys/signing' ? ok(signer) : null) });
    await open(app);
    await click('Sign with it');
    const [prompt] = takePrompts();
    assert.equal(prompt.publicKey.userVerification, 'required');
    const [sent] = app.sent('/auth/passkeys/signing');
    assert.deepEqual(sent.body, { enabled: true, identityId: 'i-passkey' });
    assert.ok(sent.approval);
    assert.match(page(), /Signs your transactions/);
    assert.equal(app.ctx().passkeySigning.active, true, 'the app sees it at once');
    await app.unmount();
  });

  await test('turning it off, and removing a way in, both ask for the passkey', async () => {
    const app = await mounted({
      state: signer,
      respond: (call) =>
        call.path === '/auth/passkeys/signing' || (call.method === 'DELETE' && call.path.startsWith('/auth/identities/'))
          ? ok(signer)
          : null,
    });
    await open(app);
    await click('Go back to signing with a click');
    await click('Remove user@fixture.invalid');
    const shown = takePrompts();
    assert.equal(shown.length, 2);
    assert.ok(shown.every((p) => p.publicKey.userVerification === 'required'));
    assert.ok(app.sent('/auth/passkeys/signing')[0].approval);
    assert.ok(app.sent('/auth/identities/i-email', 'DELETE')[0].approval);
    await app.unmount();
  });

  await test('an app that requires the passkey does not offer to go back to a click', async () => {
    const app = await mounted({ state: { ...signer, passkeySigning: signing({ mode: 'REQUIRED' }) } });
    await open(app);
    assert.equal(button('Go back to signing with a click'), undefined);
    await app.unmount();
  });

  await test('a user who lost the passkey goes back to a click with the emailed code, and no passkey', async () => {
    const clicked = { methods: [emailMethod], passkeySigning: signing({ active: false, credentialIds: [] }) };
    const app = await mounted({
      state: signer,
      respond: (call) => (call.path === '/auth/passkeys/signing' ? ok(clicked) : null),
    });
    await open(app);
    await click('I lost my passkey');
    assert.equal(app.sent('/auth/email')[0].body.email, 'user@fixture.invalid');
    assert.match(page(), /We will email a code to user@fixture\.invalid/);
    await type(document.querySelector('input[autocomplete="one-time-code"]'), '123456');
    await click('Confirm');
    assert.equal(app.sent('/auth/email/verify-code')[0].body.code, '123456');
    assert.deepEqual(app.sent('/auth/passkeys/signing')[0].body, { enabled: false, clientSessionId: 'cs_new' });
    assert.equal(prompts.length, 0);
    assert.equal(app.ctx().passkeySigning.active, false);
    await app.unmount();
  });

  await test('an app that needs a passkey the user lacks opens the modal that adds one', async () => {
    const state = {
      methods: [emailMethod],
      passkeySigning: signing({ mode: 'REQUIRED', active: false, setupRequired: true, credentialIds: [] }),
    };
    const app = await mounted({
      state,
      respond: (call) => (call.path === '/stellar/sep53/sign' ? refused('SDK_PASSKEY_SETUP_REQUIRED') : null),
    });
    await act(async () => void app.client.stellar.sep53.signMessage('hello'));
    await settle();
    await click('Confirm');
    await settle(100);
    assert.match(page(), /This app needs a passkey to sign/);
    assert.ok(button('Add a passkey'));
    await app.unmount();
  });

  console.log('Receiving');
  await test('on mainnet, one passkey and nothing else asks for another way in before the address', async () => {
    const only = [passkey({ removable: false })];
    for (const [network, methods, locked] of [
      ['mainnet', only, true],
      ['mainnet', [emailMethod, passkey()], false],
      ['testnet', only, false],
    ]) {
      const app = await mounted({ state: { methods, passkeySigning: signing() }, network });
      await act(async () => app.ctx().openReceiveModal());
      await settle();
      assert.equal(/You sign in with one passkey only/.test(page()), locked, `${network}, ${methods.length} ways in`);
      assert.equal(!!button('Copy address'), !locked);
      if (locked) {
        await click('Add a way to sign in');
        assert.ok(button('Add an email'), 'it opens the ways to sign in');
      }
      await app.unmount();
    }
  });

  console.log(`\nPasskeys in the browser: ${count} checks passed`);
  process.exit(0);
})().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});

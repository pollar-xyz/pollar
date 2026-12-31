// The sentence a thrown failure is shown as, and the reason a refused auth-entry
// signature keeps. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { json, makeClient, memoryStorage, sessionKey, sessionRow, settle } from './helpers/client-runtime';
import { thrownText } from '../src/lib/error-text';
import { transactionErrorMessage } from '../src/lib/tx-error-messages';
import { PollarApiError } from '../src/types';

test('an API error is read by its code, then by the sentence the server sent, never by its message', () => {
  const known = new PollarApiError('TX_INSUFFICIENT_BALANCE', { message: 'Server words.' });
  assert.equal(thrownText(known, 'es', 'fallback'), transactionErrorMessage('TX_INSUFFICIENT_BALANCE', null, 'es'));

  const said = new PollarApiError('SDK_CUSTODY_MIGRATION_NOT_AVAILABLE', { message: 'This wallet has nothing to move.' });
  assert.equal(thrownText(said, 'en', 'fallback'), 'This wallet has nothing to move.');

  const detailed = new PollarApiError('SDK_NEVER_HEARD_OF', { details: 'Try later.', message: 'Other words.' });
  assert.equal(thrownText(detailed, 'en', 'fallback'), 'Try later.');

  assert.equal(thrownText(new PollarApiError('SDK_NEVER_HEARD_OF'), 'en', 'fallback'), 'fallback');
  assert.equal(
    thrownText(new PollarApiError('SDK_NEVER_HEARD_OF', { message: 'SDK_NEVER_HEARD_OF' }), 'en', 'fallback'),
    'fallback',
  );
  assert.equal(thrownText(new Error('The pool is empty.'), 'en', 'fallback'), 'The pool is empty.');
});

test('a body message that is not text, and a thrown value that is no error, read as the fallback', () => {
  for (const message of [42, null, { text: 'Nested words.' }, ['Listed words.']]) {
    const err = new PollarApiError('SDK_NEVER_HEARD_OF', { message } as unknown as Record<string, unknown>);
    assert.equal(thrownText(err, 'en', 'fallback'), 'fallback');
  }
  assert.equal(thrownText('boom', 'es', 'No se pudo.'), 'No se pudo.');
  assert.equal(thrownText(null, 'en', 'fallback'), 'fallback');
});

test('signAuthEntry keeps the reason of a wallet its app has not funded, as signTx does', async () => {
  const storage = memoryStorage();
  storage.data.set(await sessionKey(), JSON.stringify(sessionRow()));
  const refusal = () =>
    json(
      {
        success: false,
        code: 'SDK_WALLET_NOT_READY',
        message: 'Your wallet is not active on the network yet: the app has not funded it.',
        provisioning: 'FAILED',
        reason: 'unfunded',
      },
      409,
    );
  const made = makeClient(
    (call) => {
      if (call.path.startsWith('/tx/')) return refusal();
      if (call.path === '/applications/config') {
        return json({ success: true, content: { application: { signConfirmation: { mode: 'AUTO' } } } });
      }
      return json({ success: true, content: {} });
    },
    { storage },
  );
  await made.client.ready();
  await settle();
  made.client.onConfirmationRequest((pending) => pending[0]?.confirm());
  const entry = (await made.client.signAuthEntry('AAAA', { validUntilLedger: 10 })) as { code?: string; details?: string };
  assert.ok(made.paths().includes('POST /tx/sign-auth-entry'), 'the request went out');
  assert.equal(entry.code, 'SDK_WALLET_NOT_READY');
  assert.equal(entry.details, 'unfunded');
  assert.match(transactionErrorMessage(entry.code, entry.details, 'es'), /esperando a que la app/);
  made.client.destroy();
});

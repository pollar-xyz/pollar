import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PollarApiClient } from '../src/api/client';
import { submitProviderRegistration } from '../src/api/endpoints/requirements';

test('a registration states the fields the user was shown, and sends no body when given none', async () => {
  const sent: Array<{ path: string; init: { params: unknown; body?: unknown } }> = [];
  const api = {
    POST: async (path: string, init: { params: unknown; body?: unknown }) => {
      sent.push({ path, init });
      return { data: { content: { corridorId: 'corridor-a', status: 'registered' } } };
    },
  } as unknown as PollarApiClient;

  const shown = Object.freeze(['full_name', 'email']);
  await submitProviderRegistration(api, 'corridor-a', shown);
  await submitProviderRegistration(api, 'corridor-a');

  assert.equal(sent[0]!.path, '/requirements/registration/{corridorId}');
  assert.deepEqual(sent[0]!.init.params, { path: { corridorId: 'corridor-a' } });
  assert.deepEqual(sent[0]!.init.body, { fields: ['full_name', 'email'] });
  assert.equal('body' in sent[1]!.init, false);
});

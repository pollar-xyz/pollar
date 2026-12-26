// The client's network: the API key names it, the application config corrects
// it, and a network the app chose itself stays. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { json, makeClient } from './helpers/client-runtime';
import { networkOfApiKey } from '../src/lib/api-key-network';

const appConfig = (network: string) => () =>
  json({ success: true, content: { application: { name: 'App', network, chains: ['STELLAR'] }, styles: {} } });

test('the key prefix names the network, and any other key names none', () => {
  assert.equal(networkOfApiKey('pub_mainnet_0123abcd'), 'mainnet');
  assert.equal(networkOfApiKey('pub_testnet_0123abcd'), 'testnet');
  assert.equal(networkOfApiKey('pub_mainnet_kl_0123abcd'), 'mainnet');
  assert.equal(networkOfApiKey('pub_x'), null);
  assert.equal(networkOfApiKey('sec_mainnet_0123abcd'), null);
  assert.equal(networkOfApiKey('my_pub_mainnet_key'), null);
  assert.equal(networkOfApiKey(''), null);
});

test('a mainnet key with no stellarNetwork starts on mainnet', () => {
  const made = makeClient(appConfig('mainnet'), { config: { apiKey: 'pub_mainnet_probe' } });
  assert.equal(made.client.getNetwork(), 'mainnet');
  assert.deepEqual(made.client.getNetworkState(), { step: 'connected', network: 'mainnet' });
  assert.deepEqual(made.paths(), [], 'the network is known before any request');
  made.client.destroy();
});

test('a testnet key with no stellarNetwork starts on testnet', () => {
  const made = makeClient(appConfig('testnet'));
  assert.equal(made.client.getNetwork(), 'testnet');
  made.client.destroy();
});

test('an explicit stellarNetwork wins over the key and over the application config', async () => {
  const made = makeClient(appConfig('mainnet'), { config: { apiKey: 'pub_mainnet_probe', stellarNetwork: 'testnet' } });
  assert.equal(made.client.getNetwork(), 'testnet');
  await made.client.ready();
  await made.client.getAppConfig();
  assert.equal(made.client.getNetwork(), 'testnet');
  made.client.destroy();
});

test('a key with no prefix starts on testnet, as it did', () => {
  const made = makeClient(appConfig('testnet'), { config: { apiKey: 'legacy-key' } });
  assert.deepEqual(made.client.getNetworkState(), { step: 'connected', network: 'testnet' });
  made.client.destroy();
});

test('the application config corrects the network the key gave, and tells the listeners once', async () => {
  const made = makeClient(appConfig('mainnet'), { config: { apiKey: 'legacy-key' } });
  await made.client.ready();
  const seen: string[] = [];
  made.client.onNetworkStateChange((state) => seen.push(state.step === 'connected' ? state.network : state.step));
  await made.client.getAppConfig();
  assert.equal(made.client.getNetwork(), 'mainnet');
  await made.client.getAppConfig();
  assert.deepEqual(seen, ['testnet', 'mainnet'], 'a config that agrees changes nothing');
  made.client.destroy();
});

test('a key whose application is on the other network follows the application', async () => {
  const made = makeClient(appConfig('mainnet'));
  await made.client.ready();
  assert.equal(made.client.getNetwork(), 'testnet');
  await made.client.getAppConfig();
  assert.equal(made.client.getNetwork(), 'mainnet');
  made.client.destroy();
});

test('a network set with setNetwork() is not replaced by the application config', async () => {
  const made = makeClient(appConfig('mainnet'), { config: { apiKey: 'pub_mainnet_probe' } });
  await made.client.ready();
  made.client.setNetwork('testnet');
  await made.client.getAppConfig();
  assert.equal(made.client.getNetwork(), 'testnet');
  made.client.destroy();
});

test('a config that could not be read, or that names no network, leaves the network alone', async () => {
  const failed = makeClient(() => json({ success: false, code: 'INTERNAL' }, 500), { config: { apiKey: 'pub_mainnet_probe' } });
  await failed.client.ready();
  assert.equal(await failed.client.getAppConfig(), null);
  assert.equal(failed.client.getNetwork(), 'mainnet');
  failed.client.destroy();

  const unnamed = makeClient(() => json({ success: true, content: { application: { name: 'App' }, styles: {} } }), {
    config: { apiKey: 'pub_mainnet_probe' },
  });
  await unnamed.client.ready();
  await unnamed.client.getAppConfig();
  assert.equal(unnamed.client.getNetwork(), 'mainnet');
  unnamed.client.destroy();
});

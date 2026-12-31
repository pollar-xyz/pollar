import React from 'react';
import { ActivityIndicator, Modal, Text } from 'react-native';
import { act, fireEvent, render, renderAsync, waitFor } from '@testing-library/react-native';
import { PollarClient } from '@pollar/core';
import { PollarProvider, boundClientMethods, usePollar } from '../src/context';
import { FeaturePanel, WalletPanel, TransactionPanel, RampPanel, AuthPanel, EarnPanel } from '../src/components/FeaturePanel';
import { RampWidget } from '../src/components/ramp-widget/RampWidget';
import { KycModal } from '../src/components/kyc-modal/KycModal';
import { ProviderRegistrationModal } from '../src/components/provider-registration-modal/ProviderRegistrationModal';
import { AppKycFlow } from '../src/components/kyc-modal/AppKycFlow';
import { TxReview } from '../src/components/tx-review/TxReview';
import { LoginModal } from '../src/components/login-modal/LoginModal';
import { LoginModalTemplate } from '../src/components/login-modal/LoginModalUI';
import { ActionButton, ActionState, useAction } from '../src/components/native-ui';
import { FeatureModal, ReceiveModal } from '../src/components/FeatureModal';
import { WalletButton } from '../src/components/wallet-button/WalletButton';
import { SendPanel } from '../src/components/FeaturePanel';
import { CosignModal } from '../src/components/cosign-modal/CosignModal';
import { CustodyMigrationModalTemplate } from '../src/components/custody-migration-modal/CustodyMigrationModalUI';
import { TransactionModal } from '../src/components/transaction-modal/TransactionModal';
import { TxStatusBody } from '../src/components/transaction-modal/TxStatusBody';
import { WalletBalanceModalTemplate } from '../src/components/wallet-balance-modal/WalletBalanceModalUI';
import { chainOfTxHash, explorerTxUrl } from '../src/components/explorer';
import { clearCopied } from '../src/clipboard';
import { hexWithAlpha } from '../src/color';
import { openHttpsUrl } from '../src/open-url';

jest.mock('react-native-qrcode-svg', () => 'QRCode');
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});
jest.mock('@pollar/core', () => ({
  ...jest.requireActual('@pollar/core'),
  PollarClient: jest.fn(),
  isPollarClient: (value) => value?.__client === true,
  AUTH_ERROR_CODES: {},
  WalletType: {},
}));
const config = { application: { name: 'Test', network: 'testnet', chains: [] }, styles: {} };
function fakeClient() {
  const listeners = new Map();
  const client = { __client: true, auth: { step: 'idle' }, tx: { step: 'idle' }, balance: { step: 'idle' }, configCalls: 0 };
  for (const name of ['Auth', 'Network', 'Transaction', 'WalletBalance', 'EnabledAssets', 'TxHistory', 'Sessions', 'Cosign']) {
    listeners.set(name, new Set());
    client['on' + name + 'StateChange'] = jest.fn((cb) => {
      listeners.get(name).add(cb);
      return () => listeners.get(name).delete(cb);
    });
  }
  client.emit = (name) => listeners.get(name).forEach((cb) => cb(client.auth));
  client.getAuthState = () => client.auth;
  client.getTransactionState = () => client.tx;
  client.getWallet = () =>
    client.auth.step === 'authenticated' ? { custody: 'internal', address: 'GTEST', provider: 'email' } : null;
  client.getWallets = () => (client.getWallet() ? [client.getWallet()] : []);
  client.hasWallet = () => client.getWallets().length > 0;
  client.getWalletType = () => null;
  client.getNetwork = () => 'testnet';
  client.getWalletBalanceState = () => client.balance;
  client.recoveryState = { required: false, configured: true };
  client.migrationState = { required: false, toCustody: null, choice: false, wallets: [] };
  client.cosign = {
    pending: [],
    recovery: { status: jest.fn(async () => client.recoveryState) },
    custodyMigration: jest.fn(async () => client.migrationState),
  };
  client.getCosignState = () => client.cosign;
  const confirmationListeners = new Set();
  client.getPendingConfirmations = () => [];
  client.onConfirmationRequest = jest.fn((cb) => {
    confirmationListeners.add(cb);
    return () => confirmationListeners.delete(cb);
  });
  client.getSignInMethods = jest.fn(async () => null);
  client.signInMethods = { passkeyAvailable: false };
  for (const name of [
    'onCosignDeviceNotEnrolled',
    'onWalletRecoveryRequired',
    'onPasskeySetupRequired',
    'onSignInMethodsChange',
  ]) {
    listeners.set(name, new Set());
    client[name] = jest.fn((cb) => {
      listeners.get(name).add(cb);
      return () => listeners.get(name).delete(cb);
    });
  }
  client.listenerCount = () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0) + confirmationListeners.size;
  client.getSupportContact = () => null;
  client.getLocale = () => undefined;
  client.onLocaleChange = () => () => {};
  for (const name of ['getEnabledAssetsState', 'getSessionsState', 'getTxHistoryState'])
    client[name] = () => ({ step: 'idle' });
  // Every method the provider binds, read from the provider, plus what it calls on the client itself.
  for (const name of [...boundClientMethods, 'pollRampOrder', 'cancelLogin', 'destroy', 'setNetwork', 'refreshBalance'])
    client[name] = jest.fn(async () => {});
  client.getKycProviders = jest.fn(async () => ({ providers: [] }));
  client.getRampRoutes = jest.fn(async () => ({ routes: [] }));
  client.getAppConfig = jest.fn(async () => config);
  client.logout = jest.fn(async () => {
    client.auth = { step: 'idle' };
    client.emit('Auth');
  });
  client.beginEmailLogin = jest.fn(() => {
    client.auth = { step: 'entering_email', clientSessionId: 'email' };
    client.emit('Auth');
  });
  client.sendEmailCode = jest.fn((email) => {
    client.auth = { step: 'entering_code', clientSessionId: 'email', email };
    client.emit('Auth');
  });
  client.verifyEmailCode = jest.fn(() => {
    client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'email' } };
    client.emit('Auth');
  });
  PollarClient.mockImplementation(() => client);
  return client;
}
function Probe() {
  const p = usePollar();
  return (
    <>
      <Text testID="auth">{String(p.verified)}</Text>
      <Text testID="address">{p.walletAddress}</Text>
      <ActionButton title="Login" onPress={p.openLoginModal} />
      <ActionButton title="Receive" onPress={p.openReceiveModal} />
      <ActionButton title="Logout" onPress={() => void p.logout()} />
    </>
  );
}
beforeEach(() => jest.clearAllMocks());

test('a signed-in user without a wallet can create a Solana wallet through native context', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'walletless' } };
  client.getWallet = () => null;
  let wallets = [];
  client.getWallets = () => wallets;
  const wallet = { chain: 'SOLANA', address: 'solana-fixture', custody: 'internal' };
  client.createWallet.mockImplementation(async () => {
    wallets = [wallet];
    client.emit('Auth');
    return wallet;
  });
  function WalletProbe() {
    const p = usePollar();
    return (
      <>
        <Text>{`signed in: ${p.isAuthenticated}, wallet: ${p.hasWallet}`}</Text>
        <ActionButton title="Create wallet" onPress={() => void p.createWallet()} />
      </>
    );
  }
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <WalletProbe />
    </PollarProvider>,
  );
  expect(view.getByText('signed in: true, wallet: false')).toBeTruthy();
  await act(async () => fireEvent.press(view.getByText('Create wallet')));
  expect(client.createWallet).toHaveBeenCalledTimes(1);
  expect(view.getByText('signed in: true, wallet: true')).toBeTruthy();
  expect(client.getWallet()).toBeNull();
});

test('native cards opener renders the cards modal and clears it when the session ends', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'cards' } };
  client.getCardProviders = jest.fn(async () => []);
  function CardsProbe() {
    const p = usePollar();
    return <ActionButton title="Open cards" onPress={p.openCardModal} />;
  }
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CardsProbe />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('Open cards')));
  await waitFor(() => expect(view.getByText('Cards are not available for this app.')).toBeTruthy());
  expect(client.getCardProviders).toHaveBeenCalled();
  await act(async () => {
    client.auth = { step: 'idle' };
    client.emit('Auth');
  });
  expect(view.queryByText('Cards are not available for this app.')).toBeNull();
});

test('an issue that got no answer reads the cards before issuing is offered again', async () => {
  const { PollarNetworkError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'cards' } };
  client.getCardProviders = jest.fn(async () => [
    { id: 'issuer', name: 'Card', available: true, fundingAssets: ['USDC'], supports: {} },
  ]);
  client.getCardHolder = jest.fn(async () => ({ kycStatus: 'APPROVED' }));
  client.getCardRequirements = jest.fn(async () => ({ steps: [], next: null, completed: 0, total: 0 }));
  client.getCardBalance = jest.fn(async () => ({ available: '0', currency: 'USD' }));
  client.getCardTransactions = jest.fn(async () => ({ transactions: [] }));
  client.listCardFundings = jest.fn(async () => []);
  let cards = [];
  let readFails = false;
  client.getCards = jest.fn(async () => {
    if (readFails) throw new TypeError('Network request failed');
    return cards;
  });
  client.issueCard = jest.fn(async () => {
    throw new PollarNetworkError('Request timed out after 30000ms');
  });
  function CardsProbe() {
    const p = usePollar();
    return <ActionButton title="Open cards" onPress={p.openCardModal} />;
  }
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CardsProbe />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('Open cards')));
  await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());

  // The read after the cut fails too: nothing says whether a card exists, so issuing is not offered.
  readFails = true;
  await act(async () => fireEvent.press(view.getByText('Issue my card')));
  await waitFor(() => expect(view.getByText('Check again')).toBeTruthy());
  expect(view.queryByText('Issue my card')).toBeNull();
  expect(view.getByText(/could not confirm whether your card was issued/)).toBeTruthy();
  expect(client.issueCard).toHaveBeenCalledTimes(1);

  // A read that shows no card offers it again.
  readFails = false;
  await act(async () => fireEvent.press(view.getByText('Check again')));
  await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());

  // The cut request did issue the card: the read shows it, and no second issue goes out.
  client.issueCard.mockImplementationOnce(async () => {
    cards = [{ id: 'card-1', last4: '4242', status: 'ACTIVE', type: 'VIRTUAL', nickname: 'Travel' }];
    throw new PollarNetworkError('Request timed out after 30000ms');
  });
  await act(async () => fireEvent.press(view.getByText('Issue my card')));
  await waitFor(() => expect(view.getByText(/4242/)).toBeTruthy());
  expect(view.queryByText('Issue my card')).toBeNull();
  expect(client.issueCard).toHaveBeenCalledTimes(2);
  await view.unmountAsync();
});

function issuingClient() {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'cards' } };
  client.getCardProviders = jest.fn(async () => [
    { id: 'issuer', name: 'Card', available: true, fundingAssets: ['USDC'], supports: {} },
  ]);
  client.getCardHolder = jest.fn(async () => ({ kycStatus: 'APPROVED' }));
  client.getCardRequirements = jest.fn(async () => ({ steps: [], next: null, completed: 0, total: 0 }));
  client.getCardBalance = jest.fn(async () => ({ available: '0', currency: 'USD' }));
  client.getCardTransactions = jest.fn(async () => ({ transactions: [] }));
  client.listCardFundings = jest.fn(async () => []);
  client.getCards = jest.fn(async () => []);
  return client;
}
function CardsProbe() {
  const p = usePollar();
  return <ActionButton title="Open cards" onPress={p.openCardModal} />;
}
const TRAVEL_CARD = { id: 'card-1', last4: '4242', status: 'ACTIVE', type: 'VIRTUAL', nickname: 'Travel' };

test('a card issue repeats its key after no answer, and a refusal, a success or another name starts a new one', async () => {
  const { PollarApiError, PollarNetworkError } = jest.requireActual('@pollar/core');
  const client = issuingClient();
  let answer = () => {
    throw new PollarNetworkError('Request timed out after 30000ms');
  };
  client.issueCard = jest.fn(async () => answer());
  const key = (n) => client.issueCard.mock.calls[n][0].idempotencyKey;
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CardsProbe />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('Open cards')));
  await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());
  const tap = async (sends) => {
    await act(async () => fireEvent.press(view.getByText('Issue my card')));
    await waitFor(() => expect(client.issueCard).toHaveBeenCalledTimes(sends));
    await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());
  };

  // No answer, twice: one key.
  await tap(1);
  await tap(2);
  expect(key(0)).toMatch(/^issue-/);
  expect(key(1)).toBe(key(0));

  // Another name is another card.
  await act(async () => fireEvent.changeText(view.getByPlaceholderText('Everyday card'), 'Travel'));
  await tap(3);
  expect(client.issueCard.mock.calls[2][0].nickname).toBe('Travel');
  expect(key(2)).not.toBe(key(0));

  // A refusal says that key issued nothing: the next issue has its own.
  answer = () => {
    throw new PollarApiError('SDK_CARDS_PROVIDER_REJECTED', { httpStatus: 422 });
  };
  await tap(4);
  expect(key(3)).toBe(key(2));
  await tap(5);
  expect(key(4)).not.toBe(key(3));

  // An issue that answered, with a read that does not show the card yet: the next one is a new card.
  answer = () => TRAVEL_CARD;
  await tap(6);
  await tap(7);
  expect(key(6)).not.toBe(key(5));
  await view.unmountAsync();
});

test('a card issue the server holds unanswered is read and sent again a bounded number of times, then is a new issue', async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = issuingClient();
  client.issueCard = jest.fn(async () => {
    throw new PollarApiError('SDK_CARDS_ISSUE_IN_PROGRESS', { httpStatus: 409 });
  });
  const key = (n) => client.issueCard.mock.calls[n][0].idempotencyKey;
  // The 4 s between two sends of the key, run in 20 ms. A plain function: the testing library takes a jest mock
  // here for fake timers and stops waiting in real time.
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 4000 ? 20 : ms, ...rest);
  const pause = (ms) => act(async () => new Promise((resolve) => realSetTimeout(resolve, ms)));
  try {
    const view = await renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <CardsProbe />
      </PollarProvider>,
    );
    await act(async () => fireEvent.press(view.getByText('Open cards')));
    await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());

    // No read ever shows a card: the first send and five repeats of its key, then no more.
    await act(async () => fireEvent.press(view.getByText('Issue my card')));
    await pause(400);
    expect(client.issueCard).toHaveBeenCalledTimes(6);
    expect(new Set(client.issueCard.mock.calls.map(([params]) => params.idempotencyKey)).size).toBe(1);
    expect(view.getByText(/could not confirm that your card was issued/)).toBeTruthy();
    expect(view.queryByText(/SDK_CARDS_ISSUE_IN_PROGRESS/)).toBeNull();
    await pause(200);
    expect(client.issueCard).toHaveBeenCalledTimes(6);

    // The next tap is a new key; the server holds that one too, and this time the second read shows the card.
    client.getCards = jest.fn(async () => (client.getCards.mock.calls.length >= 2 ? [TRAVEL_CARD] : []));
    await act(async () => fireEvent.press(view.getByText('Issue my card')));
    await pause(200);
    expect(key(6)).not.toBe(key(0));
    expect(view.getByText(/4242/)).toBeTruthy();
    expect(view.queryByText('Issue my card')).toBeNull();
    expect(client.issueCard).toHaveBeenCalledTimes(8);
    await view.unmountAsync();
  } finally {
    global.setTimeout = realSetTimeout;
  }
});

test('a cards modal opened again asks for a new card: the key of the one before it is gone with it', async () => {
  const { PollarNetworkError } = jest.requireActual('@pollar/core');
  const client = issuingClient();
  client.issueCard = jest.fn(async () => {
    throw new PollarNetworkError('Request timed out after 30000ms');
  });
  const key = (n) => client.issueCard.mock.calls[n][0].idempotencyKey;
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CardsProbe />
    </PollarProvider>,
  );
  const issueOnce = async (sends) => {
    await act(async () => fireEvent.press(view.getByText('Open cards')));
    await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());
    await act(async () => fireEvent.press(view.getByText('Issue my card')));
    await waitFor(() => expect(client.issueCard).toHaveBeenCalledTimes(sends));
    await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());
  };
  await issueOnce(1);
  await act(async () => fireEvent.press(view.getByLabelText('Close')));
  expect(view.queryByText('Issue my card')).toBeNull();
  await issueOnce(2);
  expect(key(0)).toMatch(/^issue-/);
  expect(key(1)).toMatch(/^issue-/);
  expect(key(1)).not.toBe(key(0));
  await view.unmountAsync();
});

test('a card issue the server holds unanswered is not sent again once the modal is gone', async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = issuingClient();
  client.issueCard = jest.fn(async () => {
    throw new PollarApiError('SDK_CARDS_ISSUE_IN_PROGRESS', { httpStatus: 409 });
  });
  // The 4 s wait before the key goes again is held here until the test lets it end.
  const realSetTimeout = global.setTimeout;
  const held = [];
  global.setTimeout = (fn, ms, ...rest) => (ms === 4000 ? held.push(fn) : realSetTimeout(fn, ms, ...rest));
  try {
    const view = await renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <CardsProbe />
      </PollarProvider>,
    );
    await act(async () => fireEvent.press(view.getByText('Open cards')));
    await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());
    await act(async () => fireEvent.press(view.getByText('Issue my card')));
    await waitFor(() => expect(held.length).toBe(1));
    expect(client.issueCard).toHaveBeenCalledTimes(1);
    await view.unmountAsync();
    await act(async () => held[0]());
    await new Promise((resolve) => realSetTimeout(resolve, 50));
    expect(client.issueCard).toHaveBeenCalledTimes(1);
    expect(held.length).toBe(1);
  } finally {
    global.setTimeout = realSetTimeout;
  }
});

test('a read that fails while the server holds an issue unanswered asks to check again, and the key is kept', async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = issuingClient();
  client.issueCard = jest.fn(async () => {
    throw new PollarApiError('SDK_CARDS_ISSUE_IN_PROGRESS', { httpStatus: 409 });
  });
  const key = (n) => client.issueCard.mock.calls[n][0].idempotencyKey;
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CardsProbe />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('Open cards')));
  await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());
  client.getCards = jest.fn(async () => {
    throw new TypeError('Network request failed');
  });
  await act(async () => fireEvent.press(view.getByText('Issue my card')));
  await waitFor(() => expect(view.getByText('Check again')).toBeTruthy());
  expect(view.queryByText('Issue my card')).toBeNull();
  expect(client.issueCard).toHaveBeenCalledTimes(1);

  // The read answers with no card: issuing is offered again, and it is still the same card being asked for.
  client.getCards = jest.fn(async () => []);
  const { PollarNetworkError } = jest.requireActual('@pollar/core');
  client.issueCard.mockImplementation(async () => {
    throw new PollarNetworkError('Request timed out after 30000ms');
  });
  await act(async () => fireEvent.press(view.getByText('Check again')));
  await waitFor(() => expect(view.getByText('Issue my card')).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText('Issue my card')));
  await waitFor(() => expect(client.issueCard).toHaveBeenCalledTimes(2));
  expect(key(0)).toMatch(/^issue-/);
  expect(key(1)).toBe(key(0));
  await view.unmountAsync();
});

test('a failed read of the card steps is a load error with a retry, and a server without the route has no steps', async () => {
  const failure = (body) => Object.assign(new Error('failed'), { name: 'PollarApiError', code: body.code ?? 'failed', body });
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'cards' } };
  client.getCardProviders = jest.fn(async () => [
    { id: 'issuer', name: 'Card', available: true, fundingAssets: ['USDC'], supports: {} },
  ]);
  client.getCardHolder = jest.fn(async () => null);
  client.getCardRequirements = jest
    .fn()
    .mockRejectedValueOnce(failure({ code: 'INTERNAL_SERVER_ERROR', httpStatus: 500 }))
    .mockRejectedValueOnce(failure({ httpStatus: 404 }));
  function CardsProbe() {
    const p = usePollar();
    return <ActionButton title="Open cards" onPress={p.openCardModal} />;
  }
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CardsProbe />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('Open cards')));
  await waitFor(() => expect(view.getByText('Try again')).toBeTruthy());
  expect(view.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
  await act(async () => fireEvent.press(view.getByText('Try again')));
  await waitFor(() => expect(client.getCardRequirements).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(view.queryByText('Try again')).toBeNull());
  expect(view.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
});
test('earn provider changes clear old opportunities and block choices during loading', async () => {
  const client = fakeClient();
  client.getEarnProviders.mockResolvedValue(['blend', 'defindex']);
  let resolveOpportunities;
  client.getEarnOpportunities.mockResolvedValueOnce([{ id: 'blend-only' }]).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOpportunities = resolve;
      }),
  );
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <EarnPanel />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByLabelText('blend')));
  expect(view.getByLabelText('blend-only')).toBeTruthy();
  fireEvent.press(view.getByLabelText('defindex'));
  expect(view.queryByLabelText('blend-only')).toBeNull();
  expect(view.getByLabelText('blend')).toBeDisabled();
  fireEvent.press(view.getByLabelText('blend'));
  expect(client.getEarnOpportunities).toHaveBeenCalledTimes(2);
  await act(async () => resolveOpportunities([{ id: 'defindex-only' }]));
  expect(view.getByLabelText('defindex-only')).toBeTruthy();
  expect(view.getByLabelText('blend')).toBeEnabled();
});

const rampFixtures = () => {
  const bob = { kind: 'fiat', currency: 'BOB', rail: 'QR', country: 'BO' };
  const usdc = { kind: 'asset', code: 'USDC', identifier: 'GA5Z', chain: 'STELLAR' };
  const leg = { index: 0, kind: 'PROVIDER_ONRAMP', from: bob, to: usdc };
  const order = (pendingAction, patch = {}) => ({
    id: 'ramp-1',
    direction: 'ONRAMP',
    state: 'awaiting_payment',
    createdAt: '2026-10-22T00:00:00Z',
    updatedAt: '2026-10-22T00:00:00Z',
    legs: [
      {
        ...leg,
        status: 'AWAITING_ACTION',
        amountInPlanned: '100',
        amountOutPlanned: '14.2',
        amountInActual: null,
        amountOutActual: null,
        onchainTxHash: null,
        signingMode: null,
        fundsLocation: null,
        failure: null,
        steps: [],
      },
    ],
    pendingAction,
    failure: null,
    nextPollAfter: '2099-01-01T00:00:00Z',
    ...patch,
  });
  const quote = {
    quoteId: 'quote',
    expiresAt: '2099-01-01T00:00:00Z',
    amountIn: '100',
    amountOut: '14.2',
    etaSeconds: null,
    legs: [
      {
        ...leg,
        amountIn: '100',
        amountOut: '14.2',
        providerFees: [],
        fees: [],
        etaSeconds: null,
        expiresAt: null,
        wallet: null,
        requiredFields: [{ key: 'name', label: 'Full name', type: 'text' }],
      },
    ],
  };
  const signature = {
    kind: 'SIGNATURE',
    actionId: 'sign',
    legIndex: 0,
    chain: 'STELLAR',
    payload: { encoding: 'xdr', value: 'x' },
    summary: 'payment',
    expiresAt: '2099-01-01T00:00:00Z',
  };
  return { route: { fiat: bob, asset: usdc, legs: ['PROVIDER_ONRAMP'] }, quote, order, signature };
};

test('ramp route discovery stays stable and a settled order stops polling', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'refund-session' } };
  const { order } = rampFixtures();
  client.pollRampOrder.mockImplementation(() => new Promise(() => {}));
  function SavedRamp() {
    const p = usePollar();
    return (
      <>
        <ActionButton title="Load pending" onPress={() => p.setRamp({ direction: 'ONRAMP', order: order(null) })} />
        <ActionButton
          title="Load refund"
          onPress={() => p.setRamp({ direction: 'ONRAMP', order: order(null, { state: 'refunded', nextPollAfter: null }) })}
        />
        <RampPanel />
      </>
    );
  }
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <SavedRamp />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('Load pending')));
  expect(client.pollRampOrder).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.press(view.getByText('Load refund')));
  expect(view.getByText('New ramp order')).toBeTruthy();
  expect(client.pollRampOrder).toHaveBeenCalledTimes(1);
  expect(client.getRampRoutes).toHaveBeenCalledTimes(1);
  await view.unmountAsync();
});

test('exported ramp and KYC components preserve native modal dismissal', async () => {
  fakeClient();
  const onClose = jest.fn();
  const ramp = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <RampWidget onClose={onClose} />
    </PollarProvider>,
  );
  fireEvent(
    ramp.UNSAFE_getAllByType(Modal).find((modal) => modal.props.onRequestClose === onClose),
    'requestClose',
  );
  expect(onClose).toHaveBeenCalledTimes(1);
  await ramp.unmountAsync();
  const kyc = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <KycModal onClose={onClose} country="BO" />
    </PollarProvider>,
  );
  fireEvent(kyc.UNSAFE_getByType(Modal), 'requestClose');
  expect(onClose).toHaveBeenCalledTimes(2);
});

test.each(['signing_wallet_challenge', 'creating_passkey', 'deploying_smart_account'])(
  '%s keeps login controls busy',
  (step) => {
    const submit = jest.fn();
    const view = render(
      <LoginModalTemplate
        theme="light"
        accentColor="#1763df"
        logoUrl={null}
        emailEnabled
        embeddedWallets
        providers={{ google: true, github: true, discord: false, x: false, apple: false }}
        appName="Fixture"
        email="user@example.test"
        authState={{ step }}
        onEmailSubmit={submit}
        onBack={jest.fn()}
        onCancel={jest.fn()}
        onRetry={jest.fn()}
      />,
    );
    expect(view.getByText('Submit')).toBeDisabled();
    expect(view.getByText('Google')).toBeDisabled();
    // Browser wallets (the extension, the popup) are not offered on a device, whatever the app enabled.
    expect(view.queryByText('Wallet')).toBeNull();
    expect(view.queryByText('Freighter')).toBeNull();
    expect(view.queryByText('Albedo')).toBeNull();
    expect(view.UNSAFE_getAllByType(ActivityIndicator).length).toBeGreaterThan(0);
    fireEvent.press(view.getByText('Submit'));
    expect(submit).not.toHaveBeenCalled();
  },
);
test('web-equivalent ReceiveModal uses native QR/address and supports Android Back', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const close = jest.fn();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <ReceiveModal onClose={close} />
    </PollarProvider>,
  );
  expect(view.getByText('GTEST')).toBeTruthy();
  act(() =>
    view
      .UNSAFE_getAllByType(Modal)
      .find((m) => m.props.visible)
      .props.onRequestClose(),
  );
  expect(close).toHaveBeenCalledTimes(1);
});
test('a wallet without recovery hides its address in Receive and opens the recovery modal', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const locked = {
    required: true,
    configured: false,
    subOrgId: 'o1',
    endUserId: 'u1',
    walletId: 'w1',
    authProxyConfigId: 'c1',
    email: { address: null, verified: false },
    passkeys: [],
    devices: [{ id: 'k1', publicKey: 'ab'.repeat(33), session: false }],
  };
  client.recoveryState = locked;
  Object.assign(client.cosign.recovery, { passkeyAvailable: false });
  client.cosign.devices = jest.fn(async () => ({
    devices: [{ id: 'k1', publicKey: 'ab'.repeat(33), label: null }],
    enrollments: [],
  }));
  client.cosign.publicKeyHex = jest.fn(async () => 'ab'.repeat(33));
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <ReceiveModal onClose={() => undefined} />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Set up recovery')).toBeTruthy());
  expect(view.queryByText('GTEST')).toBeNull();
  await act(async () => fireEvent.press(view.getByText('Set up recovery')));
  await waitFor(() => expect(view.getByText('Wallet recovery')).toBeTruthy());
  expect(view.getByText(/nobody can get them back, not the app and not Pollar/)).toBeTruthy();
  expect(view.getByText("Passkeys aren't available in this app.")).toBeTruthy();
  expect(view.getByText('This device')).toBeTruthy();
  await view.unmountAsync();
});
test('a devices answer without its list is a failed read in the recovery modal, not a device outside the wallet', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.recoveryState = {
    required: true,
    configured: false,
    subOrgId: 'o1',
    endUserId: 'u1',
    walletId: 'w1',
    authProxyConfigId: 'c1',
    email: { address: null, verified: false },
    passkeys: [],
    devices: [],
  };
  Object.assign(client.cosign.recovery, { passkeyAvailable: false });
  client.cosign.devices = jest.fn(async () => ({ custody: 'COSIGNED' }));
  client.cosign.publicKeyHex = jest.fn(async () => 'ab'.repeat(33));
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <ReceiveModal onClose={() => undefined} />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(await view.findByText('Set up recovery')));
  await waitFor(() => expect(view.getByText('Wallet recovery')).toBeTruthy());
  await waitFor(() => expect(view.getByText("The signing service didn't answer. Please try again.")).toBeTruthy());
  expect(view.getByText('Wallet recovery')).toBeTruthy();
  expect(view.queryByText(/isn't part of your wallet yet/)).toBeNull();
  await view.unmountAsync();
});
test('a signed-in user without a wallet picks the custody and accepts the self-custody risks', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.getWallet = () => null;
  client.getWallets = () => [];
  client.hasWallet = () => false;
  client.createWallet = jest.fn(async () => ({ custody: 'internal', address: 'GNEW', provider: 'email' }));
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider
      config={{ apiKey: 'test' }}
      appConfig={{ ...config, application: { ...config.application, walletCustodyMode: 'USER_CHOICE' } }}
    >
      <WalletButton />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('No wallet')));
  expect(view.getByText('Create co-signed wallet')).toBeTruthy();
  await act(async () => fireEvent.press(view.getByText('Create self-custody wallet')));
  expect(view.getByText(/nobody can recover the wallet or its funds/)).toBeTruthy();
  expect(view.getByLabelText('Create self-custody wallet').props.accessibilityState).toMatchObject({ disabled: true });
  await act(async () => fireEvent.press(view.getByText('I understand and accept these risks')));
  await act(async () => fireEvent.press(view.getByText('Create self-custody wallet')));
  expect(client.createWallet).toHaveBeenCalledWith({ custody: 'SELF_CUSTODY' });
  await view.unmountAsync();
});
test('a custodial wallet in a co-signed app is moved before anything else, then asked for recovery', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const walletRow = (chain, address, addressChanges) => ({
    chain,
    address,
    required: true,
    status: 'NONE',
    addressChanges,
    newAddress: null,
    error: null,
  });
  client.migrationState = {
    required: true,
    toCustody: 'COSIGNED',
    choice: false,
    wallets: [walletRow('STELLAR', 'GTEST', false), walletRow('SOLANA', 'So1anaTestAddress1111', true)],
  };
  client.cosign.migrateWallets = jest.fn(async () => {
    client.migrationState = { ...client.migrationState, required: false, wallets: [] };
    return client.migrationState;
  });
  client.recoveryState = {
    required: true,
    configured: false,
    subOrgId: 'o1',
    endUserId: 'u1',
    walletId: 'w1',
    authProxyConfigId: 'c1',
    email: { address: null, verified: false },
    passkeys: [],
    devices: [],
  };
  Object.assign(client.cosign.recovery, { passkeyAvailable: false });
  client.cosign.devices = jest.fn(async () => ({
    devices: [{ id: 'k1', publicKey: 'ab'.repeat(33), label: null }],
    enrollments: [],
  }));
  client.cosign.publicKeyHex = jest.fn(async () => 'ab'.repeat(33));
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Text>child</Text>
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Move your wallets to this device')).toBeTruthy());
  expect(view.getByText(/Your Solana address changes/)).toBeTruthy();
  expect(view.getByText('Same address')).toBeTruthy();
  await act(async () => fireEvent.press(view.getByText('Move my wallets')));
  expect(client.cosign.migrateWallets).toHaveBeenCalledWith(undefined);
  await waitFor(() => expect(view.queryByText('Move your wallets to this device')).toBeNull());
  await waitFor(() => expect(view.getByText('Wallet recovery')).toBeTruthy());
  await view.unmountAsync();
});
test('a move that got no answer, or that already runs, is not offered again while its state is read', async () => {
  const { PollarApiError, PollarNetworkError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const wallet = {
    chain: 'SOLANA',
    address: 'So1anaTestAddress1111',
    required: true,
    status: 'NONE',
    addressChanges: true,
    newAddress: null,
    error: null,
  };
  const stateWith = (row) => ({ required: row.required, toCustody: 'COSIGNED', choice: false, wallets: [row] });
  client.migrationState = stateWith(wallet);
  let refusal = () => new PollarNetworkError('Request timed out after 90000ms');
  client.cosign.migrateWallets = jest.fn(async () => {
    throw refusal();
  });
  PollarClient.mockImplementation(() => client);
  // The 5 s between two reads of the state, run in 80 ms. A plain function: the testing library takes a jest mock
  // here for fake timers and stops waiting in real time.
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 5000 ? 80 : ms, ...rest);
  const reads = () => client.cosign.custodyMigration.mock.calls.length;
  // Inside act, so what a read on the interval changes is on screen when it returns.
  const pause = (ms) => act(async () => new Promise((resolve) => realSetTimeout(resolve, ms)));
  const moveButton = (view) => view.getByRole('button', { name: /Mov(e my|ing your) wallets/ });
  try {
    const view = await renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <Text>child</Text>
      </PollarProvider>,
    );
    await waitFor(() => expect(view.getByText('Move your wallets to this device')).toBeTruthy());
    const readsBefore = reads();
    await act(async () => fireEvent.press(view.getByText('Move my wallets')));
    await waitFor(() => expect(view.getByText(/Your funds may still be moving.*We are checking/)).toBeTruthy());
    expect(view.queryByText(/Request timed out/)).toBeNull();
    expect(view.queryByText('Move my wallets')).toBeNull();
    expect(moveButton(view).props.accessibilityState.disabled).toBe(true);
    await act(async () => fireEvent.press(view.getByText('Moving your wallets...')));
    expect(client.cosign.migrateWallets).toHaveBeenCalledTimes(1);

    // Still running on the next reads, then failed: the move comes back, and the server's internal reason is not shown.
    client.migrationState = stateWith({ ...wallet, status: 'PENDING' });
    await pause(300);
    await waitFor(() => expect(reads()).toBeGreaterThan(readsBefore + 2));
    expect(view.queryByText('Move my wallets')).toBeNull();
    client.migrationState = stateWith({ ...wallet, status: 'FAILED', error: 'TX_SUBMIT_UNCONFIRMED' });
    await pause(300);
    await waitFor(() => expect(view.getByText('Move my wallets')).toBeTruthy());
    expect(view.getByText(/The last attempt did not finish\. What did not move/)).toBeTruthy();
    expect(view.queryByText(/TX_SUBMIT_UNCONFIRMED/)).toBeNull();
    expect(moveButton(view).props.accessibilityState.disabled).toBe(false);

    // The server refuses a second move of a wallet it is already moving: the same notice, never a failure.
    refusal = () =>
      new PollarApiError('SDK_CUSTODY_MIGRATION_IN_PROGRESS', { message: 'This wallet is already moving.', httpStatus: 409 });
    client.migrationState = stateWith({ ...wallet, status: 'PENDING' });
    await act(async () => fireEvent.press(view.getByText('Move my wallets')));
    await waitFor(() => expect(view.getByText(/Your funds may still be moving.*We are checking/)).toBeTruthy());
    expect(client.cosign.migrateWallets).toHaveBeenCalledTimes(2);
    expect(view.queryByText(/already moving/)).toBeNull();
    expect(view.queryByText('Move my wallets')).toBeNull();

    // The run the server was on finishes: a read says so and the modal closes.
    client.migrationState = stateWith({ ...wallet, required: false, status: 'DONE' });
    await pause(300);
    await waitFor(() => expect(view.queryByText('Move your wallets to this device')).toBeNull());
    expect(client.cosign.migrateWallets).toHaveBeenCalledTimes(2);
    await view.unmountAsync();
  } finally {
    global.setTimeout = realSetTimeout;
  }
});
test('a custody-migration modal closed while its state is read stops reading it', async () => {
  const { PollarNetworkError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.migrationState = {
    required: true,
    toCustody: 'COSIGNED',
    choice: false,
    wallets: [
      {
        chain: 'SOLANA',
        address: 'So1anaTestAddress1111',
        required: true,
        status: 'PENDING',
        addressChanges: true,
        newAddress: null,
        error: null,
      },
    ],
  };
  client.cosign.migrateWallets = jest.fn(async () => {
    throw new PollarNetworkError('Request timed out after 90000ms');
  });
  PollarClient.mockImplementation(() => client);
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 5000 ? 80 : ms, ...rest);
  const reads = () => client.cosign.custodyMigration.mock.calls.length;
  try {
    const view = await renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <Text>child</Text>
      </PollarProvider>,
    );
    await waitFor(() => expect(view.getByText('Move your wallets to this device')).toBeTruthy());
    const readsBefore = reads();
    await act(async () => fireEvent.press(view.getByText('Move my wallets')));
    await act(async () => new Promise((resolve) => realSetTimeout(resolve, 300)));
    expect(reads()).toBeGreaterThan(readsBefore + 1);
    await view.unmountAsync();
    const atUnmount = reads();
    await new Promise((resolve) => realSetTimeout(resolve, 300));
    expect(reads()).toBe(atUnmount);
  } finally {
    global.setTimeout = realSetTimeout;
  }
});
const migrationRow = (chain, address, extra = {}) => ({
  chain,
  address,
  required: true,
  status: 'NONE',
  addressChanges: chain !== 'STELLAR',
  newAddress: null,
  error: null,
  ...extra,
});
/** A signed-in client whose wallets wait to be moved and whose move request never gets an answer. */
function unansweredMoveClient(wallets) {
  const { PollarNetworkError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.migrationState = { required: true, toCustody: 'COSIGNED', choice: false, wallets };
  client.cosign.migrateWallets = jest.fn(async () => {
    throw new PollarNetworkError('Request timed out after 90000ms');
  });
  PollarClient.mockImplementation(() => client);
  return client;
}
test('a move cut after one wallet moved, with the rest never started, is offered again at once for the rest', async () => {
  const stellar = migrationRow('STELLAR', 'GSTELLARTESTADDRESS1');
  const solana = migrationRow('SOLANA', 'So1anaTestAddress1111');
  const client = unansweredMoveClient([stellar, solana]);
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 5000 ? 80 : ms, ...rest);
  const pause = (ms) => act(async () => new Promise((resolve) => realSetTimeout(resolve, ms)));
  try {
    const view = await renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <Text>child</Text>
      </PollarProvider>,
    );
    await waitFor(() => expect(view.getByText('Move your wallets to this device')).toBeTruthy());
    expect(view.getByText(/Stellar/)).toBeTruthy();
    // The Stellar wallet is moving when the request is cut: the move is held.
    client.migrationState = { ...client.migrationState, wallets: [{ ...stellar, status: 'PENDING' }, solana] };
    await act(async () => fireEvent.press(view.getByText('Move my wallets')));
    await waitFor(() => expect(view.getByText(/We are checking/)).toBeTruthy());
    expect(view.queryByText('Move my wallets')).toBeNull();
    // It lands and nothing started the Solana one: no run is left to wait for.
    client.migrationState = {
      ...client.migrationState,
      wallets: [{ ...stellar, required: false, status: 'DONE' }, solana],
    };
    await pause(300);
    await waitFor(() => expect(view.getByText('Move my wallets')).toBeTruthy());
    expect(view.getByRole('button', { name: 'Move my wallets' }).props.accessibilityState.disabled).toBe(false);
    expect(view.queryByText(/may still be moving/)).toBeNull();
    expect(view.queryByText(/The last attempt did not finish/)).toBeNull();
    expect(view.queryByText(/Stellar · /)).toBeNull();
    expect(view.getByText(/Solana · /)).toBeTruthy();
    const readsAfter = client.cosign.custodyMigration.mock.calls.length;
    await pause(250);
    expect(client.cosign.custodyMigration.mock.calls.length).toBe(readsAfter);
    expect(client.cosign.migrateWallets).toHaveBeenCalledTimes(1);
    await view.unmountAsync();
  } finally {
    global.setTimeout = realSetTimeout;
  }
});
test('a move whose state never says how it ended is held for 3 minutes, then offered again', async () => {
  const client = unansweredMoveClient([migrationRow('SOLANA', 'So1anaTestAddress1111', { status: 'PENDING' })]);
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 5000 ? 80 : ms, ...rest);
  const pause = (ms) => act(async () => new Promise((resolve) => realSetTimeout(resolve, ms)));
  // The watch ends by the clock, not by a count of reads: the clock is moved under it.
  const realNow = Date.now;
  let ahead = 0;
  Date.now = () => realNow() + ahead;
  const reads = () => client.cosign.custodyMigration.mock.calls.length;
  try {
    const view = await renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <Text>child</Text>
      </PollarProvider>,
    );
    await waitFor(() => expect(view.getByText('Move your wallets to this device')).toBeTruthy());
    await act(async () => fireEvent.press(view.getByText('Move my wallets')));
    await waitFor(() => expect(view.getByText(/We are checking/)).toBeTruthy());
    ahead = 178_000;
    const readsBefore = reads();
    await pause(300);
    expect(reads()).toBeGreaterThan(readsBefore);
    expect(view.queryByText('Move my wallets')).toBeNull();
    expect(view.getByText(/We are checking/)).toBeTruthy();
    ahead = 180_000;
    await pause(300);
    await waitFor(() => expect(view.getByText('Move my wallets')).toBeTruthy());
    expect(view.getByRole('button', { name: 'Move my wallets' }).props.accessibilityState.disabled).toBe(false);
    expect(view.getByText(/Your funds may still be moving.*Wait a moment, then try again\./)).toBeTruthy();
    expect(view.queryByText(/We are checking/)).toBeNull();
    const readsAtBound = reads();
    await pause(250);
    expect(reads()).toBe(readsAtBound);
    // The move offered again is a move asked again.
    await act(async () => fireEvent.press(view.getByText('Move my wallets')));
    expect(client.cosign.migrateWallets).toHaveBeenCalledTimes(2);
    await view.unmountAsync();
  } finally {
    Date.now = realNow;
    global.setTimeout = realSetTimeout;
  }
});
test('the custody move template offers the move when waiting is left out, and holds it when it is true', async () => {
  const props = {
    theme: 'light',
    accentColor: '#005DB4',
    state: {
      required: true,
      toCustody: 'COSIGNED',
      choice: false,
      wallets: [migrationRow('SOLANA', 'So1anaTestAddress1111')],
    },
    busy: false,
    error: null,
    blockedReasons: null,
    onMove: jest.fn(),
    onLater: () => {},
    onLogout: () => {},
    language: 'en',
  };
  const view = await renderAsync(<CustodyMigrationModalTemplate {...props} />);
  expect(view.getByRole('button', { name: 'Move my wallets' }).props.accessibilityState.disabled).toBe(false);
  await act(async () => fireEvent.press(view.getByText('Move my wallets')));
  expect(props.onMove).toHaveBeenCalledTimes(1);
  await view.rerenderAsync(<CustodyMigrationModalTemplate {...props} waiting />);
  expect(view.queryByText('Move my wallets')).toBeNull();
  expect(view.getByRole('button', { name: 'Moving your wallets...' }).props.accessibilityState.disabled).toBe(true);
  await act(async () => fireEvent.press(view.getByText('Moving your wallets...')));
  expect(props.onMove).toHaveBeenCalledTimes(1);
  await view.unmountAsync();
});
test('a move the server refuses with a sentence of its own shows that sentence, and the move stays offered', async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = unansweredMoveClient([migrationRow('SOLANA', 'So1anaTestAddress1111')]);
  client.cosign.migrateWallets = jest.fn(async () => {
    throw new PollarApiError('SDK_CUSTODY_MIGRATION_NOT_AVAILABLE', {
      message: 'This wallet has nothing to move.',
      httpStatus: 409,
    });
  });
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Text>child</Text>
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Move your wallets to this device')).toBeTruthy());
  const readsBefore = client.cosign.custodyMigration.mock.calls.length;
  await act(async () => fireEvent.press(view.getByText('Move my wallets')));
  await waitFor(() => expect(view.getByText('This wallet has nothing to move.')).toBeTruthy());
  expect(view.queryByText(/SDK_CUSTODY_MIGRATION_NOT_AVAILABLE/)).toBeNull();
  expect(view.getByRole('button', { name: 'Move my wallets' }).props.accessibilityState.disabled).toBe(false);
  expect(client.cosign.custodyMigration.mock.calls.length).toBe(readsBefore);
  await view.unmountAsync();
});
test('a wallet blocked by something pending says what, and lets the user carry on for now', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.migrationState = {
    required: true,
    toCustody: 'COSIGNED',
    choice: false,
    wallets: [
      {
        chain: 'POLYGON',
        address: '0xabc0000000000000000000000000000000000def',
        required: true,
        status: 'NONE',
        addressChanges: true,
        newAddress: null,
        error: null,
      },
    ],
  };
  const { PollarApiError } = jest.requireActual('@pollar/core');
  client.cosign.migrateWallets = jest.fn(async () => {
    throw new PollarApiError('SDK_CUSTODY_MIGRATION_BLOCKED', { reasons: ['1 open ramp order(s)'] });
  });
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Text>child</Text>
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Move your wallets to this device')).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText('Move my wallets')));
  await waitFor(() => expect(view.getByText(/1 open ramp order\(s\)/)).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText('Continue for now')));
  await waitFor(() => expect(view.queryByText('Move your wallets to this device')).toBeNull());
  await view.unmountAsync();
});
test('Strict Mode creates one owned client and destroys it on unmount', async () => {
  const client = fakeClient();
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <React.StrictMode>
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <Probe />
      </PollarProvider>
    </React.StrictMode>,
  );
  await waitFor(() => expect(view.getByTestId('auth')).toBeTruthy());
  expect(PollarClient).toHaveBeenCalledTimes(1);
  expect(client.listenerCount()).toBe(13);
  await view.unmountAsync();
  expect(client.destroy).toHaveBeenCalledTimes(1);
  expect(client.listenerCount()).toBe(0);
});
test('restored sessions remain unverified until core confirms and logout clears them', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: false, session: { clientSessionId: 's1' } };
  const view = render(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Probe />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByTestId('address').props.children).toBe('GTEST'));
  expect(view.getByTestId('auth').props.children).toBe('false');
  act(() => {
    client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
    client.emit('Auth');
  });
  expect(view.getByTestId('auth').props.children).toBe('true');
  await act(async () => fireEvent.press(view.getByText('Logout')));
  expect(view.getByTestId('address').props.children).toBe('');
  view.unmount();
  expect(client.destroy).toHaveBeenCalledTimes(1);
});
test('modal replacement uses one host and Android Back cancels login', async () => {
  const client = fakeClient();
  const view = render(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Probe />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Login')).toBeTruthy());
  fireEvent.press(view.getByText('Login'));
  expect(view.UNSAFE_getAllByType(Modal)).toHaveLength(1);
  act(() => view.UNSAFE_getByType(Modal).props.onRequestClose());
  expect(client.cancelLogin).toHaveBeenCalled();
  expect(view.UNSAFE_queryAllByType(Modal).filter((modal) => modal.props.visible)).toHaveLength(0);
});
test('failed remote configuration can be retried', async () => {
  const client = fakeClient();
  client.getAppConfig.mockRejectedValueOnce(new Error('Offline'));
  const view = render(
    <PollarProvider config={{ apiKey: 'test' }}>
      <FeaturePanel feature="wallet" />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Retry configuration')).toBeTruthy());
  fireEvent.press(view.getByText('Retry configuration'));
  await waitFor(() => expect(view.getByText('Sign in')).toBeTruthy());
  expect(client.getAppConfig).toHaveBeenCalledTimes(2);
});
test('unavailable balances are not rendered as zero; clipboard failures are visible', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.balance = {
    step: 'loaded',
    data: {
      balances: [
        { chain: 'STELLAR', code: 'USDC', issuer: 'one', balance: null },
        { chain: 'SOLANA', code: 'USDC', issuer: 'two', balance: '5' },
      ],
    },
  };
  const copyText = jest.fn(async () => {
    throw new Error('Clipboard unavailable');
  });
  const view = render(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config} platform={{ copyText }}>
      <WalletPanel />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('STELLAR · USDC: Unavailable')).toBeTruthy());
  expect(view.getByText('SOLANA · USDC: 5')).toBeTruthy();
  await act(async () => fireEvent.press(view.getByText('Copy STELLAR address')));
  expect(view.getByText('Clipboard unavailable')).toBeTruthy();
  expect(view.queryByText('Copied')).toBeNull();
});
test('action lock blocks duplicate presses before rerender and allows retry after rejection', async () => {
  let reject;
  const request = jest.fn(
    () =>
      new Promise((_, no) => {
        reject = no;
      }),
  );
  function TestAction() {
    const action = useAction();
    return (
      <>
        <ActionButton title="Run" disabled={action.busy} onPress={() => void action.run(request)} />
        <ActionState action={action} />
      </>
    );
  }
  const view = render(
    <PollarProvider config={(fakeClient(), { apiKey: 'test' })} appConfig={config}>
      <TestAction />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Run')).toBeTruthy());
  act(() => {
    fireEvent.press(view.getByText('Run'));
    fireEvent.press(view.getByText('Run'));
  });
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error('Try again')));
  expect(view.getByText('Try again')).toBeTruthy();
  fireEvent.press(view.getByText('Run'));
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => reject(new Error('Done')));
});
test("the kyc feature panel opens the app's KYC flow, and asks for a session first", async () => {
  const client = fakeClient();
  client.getAppRequirements = jest.fn(async () => ({ steps: [], next: null, completed: 0, total: 0 }));
  const signedOut = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <FeaturePanel feature="kyc" />
    </PollarProvider>,
  );
  expect(signedOut.queryByText('Verify my identity')).toBeNull();
  expect(signedOut.getByText('Sign in')).toBeTruthy();
  await signedOut.unmountAsync();

  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'kyc' } };
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <FeaturePanel feature="kyc" />
    </PollarProvider>,
  );
  expect(view.getByText('Identity verification')).toBeTruthy();
  expect(view.queryByText(/preview/i)).toBeNull();
  expect(client.getAppRequirements).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(view.getByText('Verify my identity')));
  await waitFor(() => expect(client.getAppRequirements).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(client.getKycProviders).toHaveBeenCalled());
  await view.unmountAsync();
});
test('the kyc feature modal is the flow itself, not a sheet with the flow over it', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'kyc' } };
  client.getAppRequirements = jest.fn(async () => ({ steps: [], next: null, completed: 0, total: 0 }));
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <FeatureModal feature="kyc" onClose={() => {}} />
    </PollarProvider>,
  );
  await waitFor(() => expect(client.getAppRequirements).toHaveBeenCalledTimes(1));
  expect(view.queryByText('Verify my identity')).toBeNull();
  await view.unmountAsync();
});
test('email code remains actionable after the core enters entering_code', async () => {
  const client = fakeClient();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <AuthPanel />
    </PollarProvider>,
  );
  fireEvent.changeText(view.getByLabelText('Email'), 'test@example.com');
  await act(async () => fireEvent.press(view.getByText('Send code')));
  expect(client.sendEmailCode).toHaveBeenCalledWith('test@example.com');
  fireEvent.changeText(view.getByLabelText('Verification code'), '123456');
  await act(async () => fireEvent.press(view.getByText('Verify code')));
  expect(client.verifyEmailCode).toHaveBeenCalledWith('123456');
  expect(view.getByText('Session verified')).toBeTruthy();
});
test('split signing forwards sponsorship token and pending is not success', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.signTx.mockResolvedValue({ status: 'signed', signedXdr: 'SIGNED', submissionToken: 'TOKEN' });
  client.submitTx.mockResolvedValue({ status: 'pending', hash: 'hash' });
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <TransactionPanel />
    </PollarProvider>,
  );
  fireEvent.changeText(view.getByLabelText('Unsigned Stellar XDR'), 'UNSIGNED');
  await act(async () => fireEvent.press(view.getByText('Sign transaction')));
  await act(async () => fireEvent.press(view.getByText('Submit signed transaction')));
  expect(client.submitTx).toHaveBeenCalledWith('SIGNED', { submissionToken: 'TOKEN' });
  expect(view.getByText(/"status": "pending"/)).toBeTruthy();
  expect(view.queryByText(/"status": "success"/)).toBeNull();
});
test('ramp panel quotes a route, sends the fields as payee and keeps the order across remount', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'session' } };
  const { route, quote, order } = rampFixtures();
  client.getRampRoutes.mockResolvedValue({ routes: [route] });
  client.quoteRamp.mockResolvedValue({ quotes: [quote], rejected: [] });
  client.createRampOrder.mockResolvedValue(order(null));
  client.pollRampOrder.mockImplementation(() => new Promise(() => {}));
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <RampPanel key="first" />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText(/BO BOB \(QR\) \/ USDC on STELLAR/)).toBeTruthy());
  fireEvent.press(view.getByText(/BO BOB \(QR\) \/ USDC on STELLAR/));
  fireEvent.changeText(view.getByLabelText('Amount you send'), '100');
  await act(async () => fireEvent.press(view.getByText('Get ramp quotes')));
  expect(client.quoteRamp).toHaveBeenCalledWith({
    direction: 'ONRAMP',
    fiat: { currency: 'BOB', rail: 'QR', country: 'BO' },
    asset: { code: 'USDC', identifier: 'GA5Z', chain: 'STELLAR' },
    amount: { value: '100', denomination: 'in' },
  });
  fireEvent.press(view.getByText('Select this route'));
  fireEvent.changeText(view.getByLabelText('Full name'), 'Ana Perez');
  await act(async () => fireEvent.press(view.getByText('Create order')));
  expect(client.createRampOrder).toHaveBeenCalledWith({ quoteId: 'quote', payee: { name: 'Ana Perez' } });
  await view.rerenderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <RampPanel key="second" />
    </PollarProvider>,
  );
  expect(view.getByText(/Order ramp-1/)).toBeTruthy();
  expect(client.createRampOrder).toHaveBeenCalledTimes(1);
});

test('the native widget signs a leg only when the user presses Authorize, once', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'widget-session' } };
  const { route, order, signature } = rampFixtures();
  client.getRampRoutes.mockResolvedValue({ routes: [route] });
  client.listRampOrders.mockResolvedValue({ orders: [order(signature)], nextCursor: null });
  client.getRampOrder.mockResolvedValue(order(signature));
  client.pollRampOrder.mockImplementation(() => new Promise(() => {}));
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <RampWidget onClose={() => {}} />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText(/Resume purchase/)).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText(/Resume purchase/)));
  expect(client.signRampLeg).not.toHaveBeenCalled();
  let finish;
  client.signRampLeg.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  await act(async () => fireEvent.press(view.getByText('Authorize')));
  // While the wallet is asked, the request cannot be sent again.
  await act(async () => fireEvent.press(view.getByText('Waiting for your wallet...')));
  expect(client.signRampLeg).toHaveBeenCalledTimes(1);
  expect(client.signRampLeg).toHaveBeenCalledWith('ramp-1', 'sign');
  await act(async () => finish(order(null, { state: 'processing' })));
  await view.unmountAsync();
});

test('provider replaces configuration and platform/Privy adapters and cleans up subscriptions', async () => {
  const first = fakeClient();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'first' }} appConfig={config}>
      <Probe />
    </PollarProvider>,
  );
  expect(first.listenerCount()).toBe(13);
  const second = fakeClient();
  const storage = { get: jest.fn(), set: jest.fn(), remove: jest.fn() };
  const adapter = { type: 'privy', chains: ['STELLAR'] };
  await view.rerenderAsync(
    <PollarProvider config={{ apiKey: 'second' }} platform={{ storage }} privyAdapter={adapter} appConfig={config}>
      <Probe />
    </PollarProvider>,
  );
  expect(first.cancelLogin).toHaveBeenCalledTimes(1);
  expect(first.destroy).toHaveBeenCalledTimes(1);
  expect(first.listenerCount()).toBe(0);
  expect(second.listenerCount()).toBe(13);
  expect(PollarClient).toHaveBeenLastCalledWith(
    expect.objectContaining({ apiKey: 'second', storage, walletAdapters: [adapter] }),
  );
  await view.rerenderAsync(
    <PollarProvider config={{ apiKey: 'second' }} platform={{ storage }} privyAdapter={adapter} appConfig={config}>
      <Probe />
    </PollarProvider>,
  );
  expect(PollarClient).toHaveBeenCalledTimes(2);
  const third = fakeClient();
  const openAuthUrl = jest.fn();
  await view.rerenderAsync(
    <PollarProvider config={{ apiKey: 'second' }} platform={{ storage, openAuthUrl }} appConfig={config}>
      <Probe />
    </PollarProvider>,
  );
  expect(second.destroy).toHaveBeenCalledTimes(1);
  expect(second.listenerCount()).toBe(0);
  expect(PollarClient).toHaveBeenLastCalledWith(expect.objectContaining({ openAuthUrl, walletAdapters: [] }));
  await view.unmountAsync();
  expect(third.destroy).toHaveBeenCalledTimes(1);
  expect(third.listenerCount()).toBe(0);
});

test('login Back and Retry keep the login modal open when authentication returns to idle', async () => {
  const client = fakeClient();
  client.cancelLogin.mockImplementation(() => {
    client.auth = { step: 'idle' };
    client.emit('Auth');
  });
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Probe />
    </PollarProvider>,
  );
  fireEvent.press(view.getByText('Login'));
  act(() => {
    client.auth = { step: 'entering_code', clientSessionId: 'email', email: 'test@example.com' };
    client.emit('Auth');
  });
  fireEvent.press(view.getByText('←'));
  expect(view.getByText('Log in or sign up')).toBeTruthy();
  expect(view.UNSAFE_getAllByType(Modal).filter((modal) => modal.props.visible)).toHaveLength(1);
  act(() => {
    client.auth = { step: 'error', errorCode: 'NETWORK_ERROR', message: 'Offline' };
    client.emit('Auth');
  });
  await act(async () => fireEvent.press(view.getByText('Retry')));
  expect(view.getByText('Log in or sign up')).toBeTruthy();
  expect(view.UNSAFE_getAllByType(Modal).filter((modal) => modal.props.visible)).toHaveLength(1);
  act(() => {
    client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 'email' } };
    client.emit('Auth');
  });
  act(() => {
    client.auth = { step: 'idle' };
    client.emit('Auth');
  });
  expect(view.UNSAFE_queryAllByType(Modal).filter((modal) => modal.props.visible)).toHaveLength(0);
  await view.unmountAsync();
});

test('cosign prompt verifies a request once and enables Approve while the pending list refreshes', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const request = { id: 'r1', status: 'PENDING', kind: 'TX', expiresAt: new Date(Date.now() + 60_000).toISOString() };
  let state = { pending: [] };
  client.getCosignState = () => state;
  // Like core, every refresh of the pending list hands back new objects for the same requests.
  client.cosign = {
    pending: jest.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      state = { pending: state.pending.map((r) => ({ ...r })) };
      client.emit('Cosign');
      return state.pending;
    }),
    inspectQuorum: jest.fn(async () => ({ ok: true })),
    verify: jest.fn(() => new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 40))),
    recovery: client.cosign.recovery,
    custodyMigration: client.cosign.custodyMigration,
  };
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'k' }} appConfig={config}>
      <Text>child</Text>
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('child')).toBeTruthy());
  await act(async () => {
    state = { pending: [request] };
    client.emit('Cosign');
  });
  for (let i = 0; i < 12; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 15)));
  await act(async () => fireEvent.press(view.getByText('Checked')));
  expect(view.getByText("We checked this is exactly what you're approving.")).toBeTruthy();
  expect(view.getByText('Approve')).toBeEnabled();
  expect(client.cosign.verify).toHaveBeenCalledTimes(1);
  expect(client.cosign.pending).toHaveBeenCalledTimes(1);
  expect(client.cosign.inspectQuorum).toHaveBeenCalledTimes(1);
  await view.unmountAsync();
});

test('a copied secret leaves the clipboard only while the clipboard still holds it, and a refusing clipboard throws nothing', async () => {
  const write = jest.fn(async () => {});
  await clearCopied('4111', { write, read: async () => '4111', lastWritten: () => null });
  expect(write).toHaveBeenCalledWith('');
  write.mockClear();
  await clearCopied('4111', { write, read: async () => 'something the user copied since', lastWritten: () => '4111' });
  expect(write).not.toHaveBeenCalled();
  // No way to read: the last value the SDK wrote decides.
  await clearCopied('4111', { write, lastWritten: () => 'GADDRESS' });
  expect(write).not.toHaveBeenCalled();
  await clearCopied('4111', { write, lastWritten: () => '4111' });
  expect(write).toHaveBeenCalledTimes(1);
  const refuses = async () => {
    throw new Error('denied');
  };
  await expect(clearCopied('4111', { write: refuses, read: refuses, lastWritten: () => '4111' })).resolves.toBeUndefined();
});

test('copyText rejects without a clipboard adapter, and clears a secret after its time through the adapter', async () => {
  fakeClient();
  let pollar;
  function Grab() {
    pollar = usePollar();
    return null;
  }
  const bare = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Grab />
    </PollarProvider>,
  );
  await expect(pollar.copyText('x')).rejects.toThrow('platform.copyText');
  await bare.unmountAsync();

  let held = '';
  const platform = {
    copyText: jest.fn(async (text) => {
      held = text;
    }),
    readText: jest.fn(async () => held),
  };
  fakeClient();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config} platform={platform}>
      <Grab />
    </PollarProvider>,
  );
  await pollar.copyText('4111111111111111', { clearAfterMs: 20 });
  expect(held).toBe('4111111111111111');
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
  expect(held).toBe('');
  // The user copied something else in between: it stays.
  await pollar.copyText('123', { clearAfterMs: 20 });
  held = 'an address copied in another app';
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
  expect(held).toBe('an address copied in another app');
  await view.unmountAsync();
});

test('a link that is not https never reaches the OS', async () => {
  const { Linking } = require('react-native');
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await expect(openHttpsUrl('javascript:alert(1)')).rejects.toThrow();
  await expect(openHttpsUrl('intent://pay#Intent;end')).rejects.toThrow();
  await expect(openHttpsUrl('http://example.test/terms')).rejects.toThrow();
  expect(open).not.toHaveBeenCalled();
  await openHttpsUrl('https://example.test/terms');
  expect(open).toHaveBeenCalledWith('https://example.test/terms');
  open.mockRestore();
});

test('the explorer follows the chain of the hash', () => {
  const stellar = 'ab'.repeat(32);
  const solana = '5'.repeat(87);
  expect(chainOfTxHash(stellar)).toBe('STELLAR');
  expect(chainOfTxHash('0x' + stellar)).toBe('POLYGON');
  expect(chainOfTxHash(solana)).toBe('SOLANA');
  expect(chainOfTxHash('0.0.1234@1700000000.123456789')).toBe('HEDERA');
  expect(explorerTxUrl(chainOfTxHash(solana), solana, 'testnet')).toBe(
    `https://explorer.solana.com/tx/${solana}?cluster=devnet`,
  );
  expect(explorerTxUrl(chainOfTxHash('0x' + stellar), '0x' + stellar, 'mainnet')).toBe(
    `https://polygonscan.com/tx/0x${stellar}`,
  );
  expect(explorerTxUrl(chainOfTxHash(stellar), stellar, 'testnet')).toBe(
    `https://stellar.expert/explorer/testnet/tx/${stellar}`,
  );
});

test('an accent that is not a hex color takes no alpha suffix', () => {
  expect(hexWithAlpha('#005DB4', '1F')).toBe('#005DB41F');
  expect(hexWithAlpha('#05B', '1F')).toBe('#0055BB1F');
  expect(hexWithAlpha('rgb(0, 93, 180)', '1F')).toBeNull();
  expect(hexWithAlpha('rebeccapurple', '1F')).toBeNull();
});

test('send takes a decimal off Stellar and converts it with the decimals it knows; without them it asks for base units', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.getWallets = () => [{ chain: 'SOLANA', address: 'So1anaFixture', custody: 'internal', provider: 'email' }];
  client.getWallet = () => client.getWallets()[0];
  client.getEnabledAssetsState = () => ({
    step: 'loaded',
    data: {
      assets: [
        { chain: 'SOLANA', code: 'USDC', issuer: 'MintWithDecimals', decimals: 6 },
        { chain: 'SOLANA', code: 'ODD', issuer: 'MintWithoutDecimals' },
      ],
    },
  });
  client.resetTransactionState = jest.fn();
  client.sendPayment.mockResolvedValue({ status: 'success', hash: 'h' });
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <SendPanel />
    </PollarProvider>,
  );
  const send = async (amount) => {
    fireEvent.changeText(view.getByLabelText('Destination address'), 'DestinationFixture');
    fireEvent.changeText(view.getByLabelText(/^Amount/), amount);
    await act(async () => fireEvent.press(view.getByText('Review payment')));
    await act(async () => fireEvent.press(view.getByText('Confirm payment')));
  };
  // Native SOL: 9 decimals.
  expect(view.getByLabelText('Amount')).toBeTruthy();
  await send('1.5');
  expect(client.sendPayment).toHaveBeenLastCalledWith({
    chain: 'SOLANA',
    destination: 'DestinationFixture',
    amount: '1500000000',
  });
  await act(async () => fireEvent.press(view.getByLabelText(/USDC/)));
  await send('2.25');
  expect(client.sendPayment).toHaveBeenLastCalledWith({
    chain: 'SOLANA',
    destination: 'DestinationFixture',
    amount: '2250000',
    mint: 'MintWithDecimals',
  });
  // More decimals than the token has is refused, not rounded.
  client.sendPayment.mockClear();
  await send('0.0000001');
  expect(client.sendPayment).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(view.getByLabelText(/ODD/)));
  expect(view.getByLabelText('Amount in base units')).toBeTruthy();
  await send('1.5');
  expect(client.sendPayment).not.toHaveBeenCalled();
  expect(view.getByText('Use integer base units for this chain.')).toBeTruthy();
  await send('1500');
  expect(client.sendPayment).toHaveBeenLastCalledWith({
    chain: 'SOLANA',
    destination: 'DestinationFixture',
    amount: '1500',
    mint: 'MintWithoutDecimals',
  });
  await view.unmountAsync();
});

test('the co-sign prompt says a failed read failed, stays open, and reads again on Retry', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  let fail = true;
  client.cosign = {
    ...client.cosign,
    pending: jest.fn(async () => {
      if (fail) throw new Error('offline');
      return [];
    }),
    inspectQuorum: jest.fn(async () => ({ ok: true })),
  };
  client.getCosignState = () => ({ pending: [] });
  const onClose = jest.fn();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CosignModal onClose={onClose} />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText(/We could not check what waits for your approval/)).toBeTruthy());
  expect(view.queryByText('Nothing waits for your approval.')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  fail = false;
  await act(async () => fireEvent.press(view.getByText('Retry')));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(client.cosign.pending).toHaveBeenCalledTimes(2);
  await view.unmountAsync();
});

test('the co-sign prompt does not close on an older outcome before its first read', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  let answer;
  const older = { id: 'old', status: 'APPROVED', kind: 'TX', operation: 'payment', details: {}, network: 'STELLAR' };
  client.cosign = {
    ...client.cosign,
    pending: jest.fn(() => new Promise((resolve) => (answer = resolve))),
    inspectQuorum: jest.fn(async () => ({ ok: true })),
  };
  client.getCosignState = () => ({ pending: [], lastResolved: older });
  const onClose = jest.fn();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <CosignModal onClose={onClose} />
    </PollarProvider>,
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => answer([]));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  await view.unmountAsync();
});

test('a signed transaction waiting to be sent shows no spinner', () => {
  const view = render(
    <TxStatusBody
      transaction={{ step: 'signed', signedXdr: 'SIGNED' }}
      theme="light"
      accentColor="#005DB4"
      explorerUrl={null}
      language="en"
    />,
  );
  expect(view.getByText(/Signed/)).toBeTruthy();
  expect(view.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
  view.rerender(
    <TxStatusBody
      transaction={{ step: 'submitting', signedXdr: 'SIGNED' }}
      theme="light"
      accentColor="#005DB4"
      explorerUrl={null}
      language="en"
    />,
  );
  expect(view.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(1);
});

test('balances of the same code on two chains are two rows, each naming its chain', () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  const view = render(
    <WalletBalanceModalTemplate
      theme="light"
      accentColor="#005DB4"
      appName="Fixture"
      language="en"
      onClose={() => {}}
      onRefresh={() => {}}
      walletBalance={{
        step: 'loaded',
        data: {
          balances: [
            {
              chain: 'STELLAR',
              code: 'USDC',
              issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
              balance: '1',
            },
            { chain: 'SOLANA', code: 'USDC', issuer: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', balance: null },
          ],
        },
      }}
    />,
  );
  expect(view.getByText(/Stellar - /)).toBeTruthy();
  expect(view.getByText(/Solana - /)).toBeTruthy();
  expect(view.getByText('-')).toBeTruthy();
  expect(errors.mock.calls.filter(([message]) => /same key|unique "key"/.test(String(message)))).toHaveLength(0);
  errors.mockRestore();
});
test('a copy the device refuses says so in the review, where a copy says Copied', async () => {
  let refuse = true;
  const copyText = jest.fn(async () => {
    if (refuse) throw new Error('Clipboard unavailable');
  });
  const view = render(
    <TxReview
      data={{ kind: 'send', title: 'Send', rows: [{ label: 'To', value: 'GDEST', copyValue: 'GDEST' }] }}
      theme="light"
      accentColor="#005DB4"
      open
      copyText={copyText}
      language="en"
    />,
  );
  await act(async () => fireEvent.press(view.getByText('Copy')));
  expect(copyText).toHaveBeenCalledWith('GDEST');
  expect(view.getByText('Could not copy')).toBeTruthy();
  expect(view.queryByText('Copied')).toBeNull();
  refuse = false;
  await act(async () => fireEvent.press(view.getByText('Could not copy')));
  expect(view.getByText('Copied')).toBeTruthy();
});
test("the app's KYC shows its card while it reads which step comes first", async () => {
  const client = fakeClient();
  let answer;
  client.getAppRequirements = jest.fn(() => new Promise((resolve) => (answer = resolve)));
  const onClose = jest.fn();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <AppKycFlow onClose={onClose} />
    </PollarProvider>,
  );
  expect(view.getByText('Identity verification')).toBeTruthy();
  expect(view.UNSAFE_queryAllByType(ActivityIndicator).length).toBeGreaterThan(0);
  fireEvent(view.UNSAFE_getByType(Modal), 'requestClose');
  expect(onClose).toHaveBeenCalledTimes(1);
  await act(async () => answer({ total: 0, steps: [], next: null }));
  expect(client.getAppRequirements).toHaveBeenCalledTimes(1);
  await view.unmountAsync();
});
test("the app's KYC never lists the options when its steps could not be read", async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.getKycProviders = jest.fn(async () => ({ providers: [{ id: 'option-1', name: 'Option One', flow: 'redirect' }] }));
  client.getAppRequirements = jest.fn(async () => {
    throw new PollarApiError('SDK_KYC_NOT_CONFIGURED', { code: 'SDK_KYC_NOT_CONFIGURED', httpStatus: 503 });
  });
  const onClose = jest.fn();
  const unavailable = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <AppKycFlow onClose={onClose} />
    </PollarProvider>,
  );
  await waitFor(() => expect(unavailable.getByText('Verification is not available right now.')).toBeTruthy());
  expect(client.getKycProviders).not.toHaveBeenCalled();
  expect(unavailable.queryByText('Option One')).toBeNull();
  fireEvent(unavailable.UNSAFE_getByType(Modal), 'requestClose');
  expect(onClose).toHaveBeenCalledTimes(1);
  await unavailable.unmountAsync();

  client.getAppRequirements = jest
    .fn()
    .mockRejectedValueOnce(new PollarApiError('INTERNAL_SERVER_ERROR', { httpStatus: 500 }))
    .mockResolvedValueOnce({ steps: [], next: null, completed: 0, total: 0 });
  const failed = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <AppKycFlow onClose={onClose} />
    </PollarProvider>,
  );
  await waitFor(() => expect(failed.getByText(/Could not load your verification/)).toBeTruthy());
  expect(client.getKycProviders).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(failed.getByText('Refresh')));
  await waitFor(() => expect(failed.getByText('Option One')).toBeTruthy());
  expect(client.getAppRequirements).toHaveBeenCalledTimes(2);
  await failed.unmountAsync();
});
test('the kyc modal lists without a country and asks the user for one when an option needs it', async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.getKycProviders = jest.fn(async () => ({ providers: [{ id: 'option-a', name: 'Identity check', flow: 'redirect' }] }));
  const refusals = ['country_required', 'country_not_supported'];
  client.resolveKyc = jest.fn(async () => {
    const reason = refusals.shift();
    if (reason) throw new PollarApiError('VALIDATION_ERROR', { code: 'VALIDATION_ERROR', reason });
    return { alreadyApproved: false, sessionId: 's', kycUrl: 'https://kyc.example' };
  });
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <KycModal onClose={() => {}} />
    </PollarProvider>,
  );
  expect(client.getKycProviders).toHaveBeenCalledWith(undefined, undefined, undefined);
  await act(async () => fireEvent.press(view.getByText('Identity check')));
  expect(client.resolveKyc.mock.calls[0][2]).toBeUndefined();
  expect(view.getByText('Choose your country')).toBeTruthy();
  expect(view.queryByRole('alert')).toBeNull();

  fireEvent.changeText(view.getByLabelText('Search for a country'), 'boliv');
  expect(view.queryByText('Mexico')).toBeNull();
  await act(async () => fireEvent.press(view.getByText('Bolivia')));
  await act(async () => fireEvent.press(view.getByText('Continue')));
  expect(client.resolveKyc.mock.calls[1][2]).toBe('BO');
  expect(client.resolveKyc.mock.calls[1][4]).not.toBe(client.resolveKyc.mock.calls[0][4]);
  expect(view.getByText(/country you chose/)).toBeTruthy();

  fireEvent.changeText(view.getByLabelText('Search for a country'), 'mexico');
  await act(async () => fireEvent.press(view.getByText('Mexico')));
  await act(async () => fireEvent.press(view.getByText('Continue')));
  expect(client.resolveKyc.mock.calls[2][2]).toBe('MX');
  expect(view.getByText('Open verification')).toBeTruthy();
  await view.unmountAsync();
});
test("registering with a route's provider states the fields the user was shown, and a changed list is consented to again", async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  const lists = [
    ['full_name', 'email'],
    ['full_name', 'email', 'phone'],
  ];
  client.getProviderRegistration = jest.fn(async () => ({ status: 'none', ready: true, fields: lists.shift() }));
  let refuse = true;
  client.submitProviderRegistration = jest.fn(async () => {
    if (!refuse) return { status: 'registered' };
    refuse = false;
    throw new PollarApiError('KYC_REGISTRATION_CONSENT_INVALID', {
      code: 'KYC_REGISTRATION_CONSENT_INVALID',
      reason: 'fields_mismatch',
    });
  });
  const onRegistered = jest.fn();
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <ProviderRegistrationModal corridorId="corridor-a" onClose={() => {}} onRegistered={onRegistered} />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(view.getByText('I agree to share these details with the provider.')));
  await act(async () => fireEvent.press(view.getByText('Register')));
  expect(client.submitProviderRegistration).toHaveBeenLastCalledWith('corridor-a', ['full_name', 'email']);
  expect(onRegistered).not.toHaveBeenCalled();
  expect(view.getByText(/shares changed/)).toBeTruthy();
  expect(client.getProviderRegistration).toHaveBeenCalledTimes(2);

  // The earlier consent does not carry over to the new list.
  await act(async () => fireEvent.press(view.getByText('Register')));
  expect(client.submitProviderRegistration).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.press(view.getByText('I agree to share these details with the provider.')));
  await act(async () => fireEvent.press(view.getByText('Register')));
  expect(client.submitProviderRegistration).toHaveBeenLastCalledWith('corridor-a', ['full_name', 'email', 'phone']);
  expect(onRegistered).toHaveBeenCalledTimes(1);
  await view.unmountAsync();
});
test('a wallet that waits for its app to fund it says so, and a Stellar payment is not offered', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const stellar = { chain: 'STELLAR', address: 'GUNFUNDED', custody: 'internal', provider: 'email', provisioning: 'FAILED' };
  const solana = { chain: 'SOLANA', address: 'So1anaFixture', custody: 'internal', provider: 'email' };
  client.getWallets = () => [{ ...stellar, unfunded: true }, solana];
  client.getWallet = () => client.getWallets()[0];
  client.refreshWalletState = jest.fn(async () => 'FAILED');
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <SendPanel />
    </PollarProvider>,
  );
  expect(view.getByText('Your wallet is waiting for the app to activate it on the network.')).toBeTruthy();
  expect(client.refreshWalletState).toHaveBeenCalledTimes(1);
  fireEvent.changeText(view.getByLabelText('Destination address'), 'GDEST');
  fireEvent.changeText(view.getByLabelText(/^Amount/), '1');
  await act(async () => fireEvent.press(view.getByText('Review payment')));
  expect(view.queryByText('Confirm payment')).toBeNull();
  expect(client.sendPayment).not.toHaveBeenCalled();
  await view.unmountAsync();

  // A wallet that is ready shows no notice.
  client.getWallets = () => [{ ...stellar, provisioning: 'READY' }, solana];
  const plain = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <SendPanel />
    </PollarProvider>,
  );
  expect(plain.queryByText(/waiting for the app|could not be created|still being prepared/)).toBeNull();
  await plain.unmountAsync();
});
test.each([
  ['CREATING', 'Your wallet is still being prepared on the network. This usually takes a few seconds.'],
  ['FAILED', 'Your wallet could not be created on the network. Sign in again to retry.'],
])('a Stellar wallet that is %s is not offered a payment, and Receive says why', async (provisioning, sentence) => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const stellar = { chain: 'STELLAR', address: 'GNOTREADY', custody: 'internal', provider: 'email', provisioning };
  client.getWallets = () => [stellar];
  client.getWallet = () => stellar;
  client.refreshWalletState = jest.fn(async () => provisioning);
  const send = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <SendPanel />
    </PollarProvider>,
  );
  expect(send.getByText(sentence)).toBeTruthy();
  fireEvent.changeText(send.getByLabelText('Destination address'), 'GDEST');
  fireEvent.changeText(send.getByLabelText(/^Amount/), '1');
  await act(async () => fireEvent.press(send.getByText('Review payment')));
  expect(send.queryByText('Confirm payment')).toBeNull();
  expect(client.sendPayment).not.toHaveBeenCalled();
  await send.unmountAsync();

  const receive = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <ReceiveModal onClose={() => {}} />
    </PollarProvider>,
  );
  expect(receive.getByText(sentence)).toBeTruthy();
  await receive.unmountAsync();
});

test.each([
  [{ provisioning: 'CREATING' }, 'Your wallet is still being prepared on the network. This usually takes a few seconds.'],
  [{ provisioning: 'FAILED' }, 'Your wallet could not be created on the network. Sign in again to retry.'],
  [{ provisioning: 'FAILED', unfunded: true }, 'Your wallet is waiting for the app to activate it on the network.'],
  [{ provisioning: 'READY' }, null],
  [{}, null],
])(
  'the wallet button says why a Stellar wallet with %j cannot act yet, and nothing for one that can',
  async (state, sentence) => {
    const client = fakeClient();
    client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
    const stellar = { chain: 'STELLAR', address: 'GNOTREADY0000000000', custody: 'internal', provider: 'email', ...state };
    client.getWallets = () => [stellar];
    client.getWallet = () => stellar;
    const view = await renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
        <WalletButton />
      </PollarProvider>,
    );
    await act(async () => fireEvent.press(view.getByLabelText('Open connected wallet')));
    expect(view.getByLabelText('Disconnect wallet')).toBeTruthy();
    const notice = /still being prepared|could not be created|waiting for the app/;
    if (sentence) expect(view.getByText(sentence)).toBeTruthy();
    else expect(view.queryByText(notice)).toBeNull();
    await view.unmountAsync();
  },
);

test('the co-sign prompt shows the sentence the server refused an approval with, not its code', async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const request = { id: 'r1', status: 'PENDING', kind: 'TX', expiresAt: new Date(Date.now() + 60_000).toISOString() };
  let state = { pending: [] };
  client.getCosignState = () => state;
  client.cosign = {
    pending: jest.fn(async () => state.pending),
    inspectQuorum: jest.fn(async () => ({ ok: true })),
    verify: jest.fn(async () => ({ ok: true })),
    approve: jest.fn(async () => {
      throw new PollarApiError('SDK_COSIGN_NEVER_HEARD_OF', { message: 'This request was replaced by a newer one.' });
    }),
    recovery: client.cosign.recovery,
    custodyMigration: client.cosign.custodyMigration,
  };
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'k' }} appConfig={config}>
      <Text>child</Text>
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('child')).toBeTruthy());
  await act(async () => {
    state = { pending: [request] };
    client.emit('Cosign');
  });
  await waitFor(() => expect(view.getByText('Approve')).toBeEnabled());
  await act(async () => fireEvent.press(view.getByText('Approve')));
  await waitFor(() => expect(view.getByText('This request was replaced by a newer one.')).toBeTruthy());
  expect(client.cosign.approve).toHaveBeenCalledTimes(1);
  expect(view.queryByText(/SDK_COSIGN_NEVER_HEARD_OF/)).toBeNull();
  await view.unmountAsync();
});

test('the recovery modal shows the sentence the server answered a failed read with, not its code', async () => {
  const { PollarApiError } = jest.requireActual('@pollar/core');
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  client.recoveryState = {
    required: true,
    configured: false,
    subOrgId: 'o1',
    endUserId: 'u1',
    walletId: 'w1',
    authProxyConfigId: 'c1',
    email: { address: null, verified: false },
    passkeys: [],
    devices: [],
  };
  Object.assign(client.cosign.recovery, { passkeyAvailable: false });
  client.cosign.devices = jest.fn(async () => {
    throw new PollarApiError('SDK_RECOVERY_NEVER_HEARD_OF', { message: 'Recovery is paused for this app.' });
  });
  client.cosign.publicKeyHex = jest.fn(async () => 'ab'.repeat(33));
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <ReceiveModal onClose={() => undefined} />
    </PollarProvider>,
  );
  await act(async () => fireEvent.press(await view.findByText('Set up recovery')));
  await waitFor(() => expect(view.getByText('Recovery is paused for this app.')).toBeTruthy());
  expect(view.queryByText(/SDK_RECOVERY_NEVER_HEARD_OF/)).toBeNull();
  await view.unmountAsync();
});

test('the login offers a passkey only when the app shows it and the device can make one', async () => {
  const client = fakeClient();
  client.signInMethods = { passkeyAvailable: true };
  client.loginWithPasskey = jest.fn();
  client.signUpWithPasskey = jest.fn();
  PollarClient.mockImplementation(() => client);
  const shown = { ...config, styles: { ...config.styles, passkeyLogin: true } };
  const open = (appConfig) =>
    renderAsync(
      <PollarProvider config={{ apiKey: 'test' }} appConfig={appConfig}>
        <LoginModal onClose={() => undefined} />
      </PollarProvider>,
    );
  const view = await open(shown);
  await act(async () => fireEvent.press(view.getByText('Passkey')));
  await act(async () => fireEvent.press(view.getByText('Sign in with my passkey')));
  expect(client.loginWithPasskey).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.press(view.getByText('Create an account with a passkey')));
  expect(client.signUpWithPasskey).toHaveBeenCalledTimes(1);
  await view.unmountAsync();

  client.signInMethods = { passkeyAvailable: false };
  const without = await open(shown);
  expect(without.queryByText('Passkey')).toBeNull();
  await without.unmountAsync();
});

test('the sign-in methods turn signing with a passkey on, and an app that needs one opens them', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const methods = [
    { id: 'g', provider: 'google', email: null, createdAt: '2026-01-01T00:00:00Z', removable: true, signs: false },
    { id: 'p', provider: 'passkey', email: null, createdAt: '2026-01-02T00:00:00Z', removable: true, signs: false },
  ];
  const signing = { mode: 'OPTIONAL', active: false, setupRequired: false, credentialIds: [] };
  client.signInMethods = {
    passkeyAvailable: true,
    list: jest.fn(async () => ({ methods, passkeySigning: signing })),
    signWithPasskey: jest.fn(async () => ({
      methods: [methods[0], { ...methods[1], signs: true }],
      passkeySigning: { ...signing, active: true, credentialIds: ['c'] },
    })),
  };
  let needed;
  client.onPasskeySetupRequired = jest.fn((cb) => {
    needed = cb;
    return () => undefined;
  });
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <></>
    </PollarProvider>,
  );
  await act(async () => needed());
  await waitFor(() => expect(view.getByText('Sign with it')).toBeTruthy());
  await act(async () => fireEvent.press(view.getByText('Sign with it')));
  expect(client.signInMethods.signWithPasskey).toHaveBeenCalledWith('p');
  await waitFor(() => expect(view.getByText('Signs your transactions')).toBeTruthy());
  expect(view.getByText('Go back to signing with a click')).toBeTruthy();
  await view.unmountAsync();
});

test.each([
  [true, 'Confirm with passkey', 'Confirm'],
  [undefined, 'Confirm', 'Confirm with passkey'],
])('a signature that takes a passkey (%s) says "%s"', async (passkey, label, other) => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const confirm = jest.fn();
  const pending = { id: 'c1', kind: 'sign_message', network: 'STELLAR', message: 'hello', passkey, confirm, reject: jest.fn() };
  client.getPendingConfirmations = () => [pending];
  client.onConfirmationRequest = jest.fn((cb) => {
    cb([pending]);
    return () => undefined;
  });
  PollarClient.mockImplementation(() => client);
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <></>
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText(label)).toBeTruthy());
  expect(view.queryByText(other)).toBeNull();
  await act(async () => fireEvent.press(view.getByText(label)));
  expect(confirm).toHaveBeenCalledTimes(1);
  await view.unmountAsync();
});

test('Sign & Send is the yes of its own signature and answers no other confirmation', async () => {
  const client = fakeClient();
  client.auth = { step: 'authenticated', verified: true, session: { clientSessionId: 's1' } };
  const buildData = { unsignedXdr: 'XDR-OWN', summary: { network: 'testnet', lines: ['To: GDEST', 'Amount: 4 XLM'] } };
  client.tx = { step: 'built', buildData };
  let pending = [];
  const listeners = new Set();
  const push = (next) => {
    pending = next;
    listeners.forEach((cb) => cb(pending));
  };
  client.getPendingConfirmations = () => pending;
  client.onConfirmationRequest = jest.fn((cb) => {
    listeners.add(cb);
    cb(pending);
    return () => listeners.delete(cb);
  });
  const ask = (id, unsignedXdr, confirm) => ({
    id,
    kind: 'sign_and_send',
    network: 'STELLAR',
    unsignedXdr,
    confirm,
    reject: jest.fn(),
  });
  const other = jest.fn();
  pending = [ask('other', 'XDR-OWN', other)];
  const own = jest.fn();
  client.signAndSubmitTx = jest.fn(
    (xdr) =>
      new Promise((resolve) => {
        const confirm = () => {
          own();
          push(pending.filter((c) => c.id !== 'own'));
          resolve({ status: 'success', hash: 'h' });
        };
        push([...pending, ask('own', xdr, confirm)]);
      }),
  );
  PollarClient.mockImplementation(() => client);
  const Host = () => <TransactionModal onClose={() => {}} />;
  // Nothing waits when the modal opens, so it offers Sign & Send; the other call's confirmation arrives after.
  const waiting = pending;
  pending = [];
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <Host />
    </PollarProvider>,
  );
  await waitFor(() => expect(view.getByText('Sign & Send')).toBeTruthy());
  pending = waiting;
  await act(async () => fireEvent.press(view.getByText('Sign & Send')));
  expect(client.signAndSubmitTx).toHaveBeenCalledWith('XDR-OWN');
  expect(own).toHaveBeenCalledTimes(1);
  expect(other).not.toHaveBeenCalled();
  await view.unmountAsync();
});

test('the balances draw a token logo by its issuer, never by its code', async () => {
  const client = fakeClient();
  PollarClient.mockImplementation(() => client);
  const usdc = { chain: 'STELLAR', type: 'credit_alphanum4', code: 'USDC', balance: '1', available: '1' };
  const balances = [
    { chain: 'STELLAR', type: 'native', code: 'XLM', balance: '1', available: '1' },
    { ...usdc, issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' },
    { ...usdc, issuer: 'GSOMEONEELSE' },
  ];
  const view = await renderAsync(
    <PollarProvider config={{ apiKey: 'test' }} appConfig={config}>
      <WalletBalanceModalTemplate
        theme="light"
        accentColor="#005DB4"
        walletBalance={{ step: 'loaded', data: { balances, multichain: false } }}
        appName="Test"
        onClose={() => {}}
        onRefresh={() => {}}
        language="en"
      />
    </PollarProvider>,
  );
  expect(view.getByLabelText('XLM').props.source.uri).toMatch(/xlm\.png$/);
  expect(view.getAllByLabelText('USDC').map((image) => image.props.source.uri)).toEqual([expect.stringMatching(/usdc\.png$/)]);
  await view.unmountAsync();
});

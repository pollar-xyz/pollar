import { abortError, throwIfAborted } from '../../lib/abort';
import { serverNow } from '../../lib/server-clock';
import { rampOrderStopped } from '../../ramps/order-state';
import type { PollarApiClient } from '../client';
import type {
  RampDirection,
  RampOrder,
  RampOrderRequest,
  RampOrdersPage,
  RampOrdersQuery,
  RampQuoteRequest,
  RampQuotesResponse,
  RampRoutesResponse,
  RampWalletSetup,
  RampWalletSetupChain,
} from '../../types';
import { PollarApiError } from '../../types';
import { isRecord, stringField } from '../error-fields';

/**
 * A quote asks every candidate route's providers, venues and bridges, and an order
 * confirms the provider's quote and runs the first leg; a retry runs a leg again and
 * a wallet set-up creates the wallet at the signing provider. All wait on third-party
 * APIs and can take well over the 10s default. Only these calls get the longer budget.
 */
const RAMP_PROVIDER_TIMEOUT_MS = 30_000;
const providerBudget = { 'x-pollar-timeout-ms': String(RAMP_PROVIDER_TIMEOUT_MS) };

/**
 * Wrap an error body into a {@link PollarApiError}, keeping every field the API
 * sent: a quote that found no route carries `rejected` (why each route dropped
 * out), a refused payee carries `message` (which field and why).
 *
 * `message` stays the code, so anything rendering `err.message` is unaffected.
 */
function rampApiError(error: unknown, fallback: string): PollarApiError {
  const body = isRecord(error) ? error : {};
  const code = stringField(body, 'code') ?? stringField(body, 'error') ?? fallback;
  return new PollarApiError(code, body);
}

/** GET /ramps/routes: the fiat and asset pairs the app can ramp between. Nothing is quoted. */
export async function getRampRoutes(api: PollarApiClient, direction: RampDirection): Promise<RampRoutesResponse> {
  const { data, error } = await api.GET('/ramps/routes', { params: { query: { direction } } });
  if (!data?.content || error) throw rampApiError(error, 'Failed to get ramp routes');
  return data.content;
}

/**
 * POST /ramps/quotes: every route between the fiat and the asset, quoted leg by
 * leg, best first. No route at all answers 422 SDK_RAMPS_NO_ROUTE with `rejected`.
 */
export async function quoteRamp(api: PollarApiClient, body: RampQuoteRequest): Promise<RampQuotesResponse> {
  const { data, error } = await api.POST('/ramps/quotes', { body, headers: providerBudget });
  if (!data?.content || error) throw rampApiError(error, 'Failed to quote the ramp');
  return data.content;
}

/**
 * POST /ramps/orders: turns a quote into an order and runs its first leg, so the
 * answer carries the first `pendingAction`. `payee` holds a value for each of the
 * quote's `requiredFields`. The same quote always answers the same order.
 */
export async function createRampOrder(api: PollarApiClient, body: RampOrderRequest): Promise<RampOrder> {
  const { data, error } = await api.POST('/ramps/orders', { body, headers: providerBudget });
  if (!data?.content || error) throw rampApiError(error, 'Failed to create the ramp order');
  return data.content;
}

/** GET /ramps/orders/{id} */
export async function getRampOrder(api: PollarApiClient, id: string): Promise<RampOrder> {
  const { data, error } = await api.GET('/ramps/orders/{id}', { params: { path: { id } } });
  if (!data?.content || error) throw rampApiError(error, 'Failed to get the ramp order');
  return data.content;
}

// The server waits on the provider for up to 8s before answering, too close to the
// 10s default; this call gets a longer budget, like the vendor calls of a requirement.
const CHECK_TIMEOUT_MS = 30_000;

/**
 * POST /ramps/orders/{id}/check: for a user who says they paid, asks the provider
 * about the fiat payment now instead of at the next recheck (at most once every
 * 10 seconds per order), and answers the order after it.
 */
export async function checkRampOrder(api: PollarApiClient, id: string): Promise<RampOrder> {
  const { data, error } = await api.POST('/ramps/orders/{id}/check', {
    params: { path: { id } },
    headers: { 'x-pollar-timeout-ms': String(CHECK_TIMEOUT_MS) },
  });
  if (!data?.content || error) throw rampApiError(error, 'Failed to check the ramp order');
  return data.content;
}

/**
 * POST /ramps/orders/{id}/retry: runs a held order again from where it stopped,
 * when the user is the one who resolves it (an approval to give again).
 */
export async function retryRampOrder(api: PollarApiClient, id: string): Promise<RampOrder> {
  const { data, error } = await api.POST('/ramps/orders/{id}/retry', { params: { path: { id } }, headers: providerBudget });
  if (!data?.content || error) throw rampApiError(error, 'Failed to retry the ramp order');
  return data.content;
}

/**
 * POST /ramps/orders/{id}/cancel: cancels the user's order before anything moved.
 * Refused (409) once a payment, burn or swap was sent, or while a co-signed approval is open.
 */
export async function cancelRampOrder(api: PollarApiClient, id: string): Promise<RampOrder> {
  const { data, error } = await api.POST('/ramps/orders/{id}/cancel', { params: { path: { id } } });
  if (!data?.content || error) throw rampApiError(error, 'Failed to cancel the ramp order');
  return data.content;
}

/**
 * POST /ramps/wallets/{chain}: sets up the user's wallet on a chain a route passes
 * through, with `devicePublicKey` as its co-signed or self-custody wallet's first credential.
 */
export async function setUpRampWallet(
  api: PollarApiClient,
  chain: RampWalletSetupChain,
  body: { devicePublicKey: string; custody?: 'COSIGNED' | 'SELF_CUSTODY' },
): Promise<RampWalletSetup> {
  const { data, error } = await api.POST('/ramps/wallets/{chain}', {
    params: { path: { chain } },
    body,
    headers: providerBudget,
  });
  if (!data?.content || error) throw rampApiError(error, 'Failed to set up the wallet');
  return data.content;
}

/**
 * GET /ramps/orders: the user's orders, newest first; `pending: 'true'` keeps the ones waiting on the user,
 * `open: 'true'` every one not final yet.
 */
export async function listRampOrders(api: PollarApiClient, query: Partial<RampOrdersQuery> = {}): Promise<RampOrdersPage> {
  const { data, error } = await api.GET('/ramps/orders', { params: { query: query as RampOrdersQuery } });
  if (!data?.content || error) throw rampApiError(error, 'Failed to list ramp orders');
  return data.content;
}

/** POST /ramps/orders/{id}/legs/{index}/signature: the signed payload of a SIGNATURE pending action. */
export async function submitRampLegSignature(
  api: PollarApiClient,
  id: string,
  index: number,
  body: { actionId: string; signedPayload: string },
  opts?: { timeoutMs?: number },
): Promise<RampOrder> {
  const { data, error } = await api.POST('/ramps/orders/{id}/legs/{index}/signature', {
    params: { path: { id, index } },
    body,
    // The server runs the leg inline (sign, submit, the provider's own call) before it answers.
    ...(opts?.timeoutMs !== undefined ? { headers: { 'x-pollar-timeout-ms': String(opts.timeoutMs) } } : {}),
  });
  if (!data?.content || error) throw rampApiError(error, 'Failed to submit the ramp signature');
  return data.content;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    // A signal already aborted never fires its event: the wait would run to its end.
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(abortError());
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * True once the order no longer moves: a final state, or the server stopped suggesting a next read.
 * An order whose legs are all done is about to close and is still read until its state says so.
 */
export function isRampOrderSettled(order: RampOrder): boolean {
  return rampOrderStopped(order);
}

/** The longest wait between reads while the API keeps failing. */
const POLL_BACKOFF_MAX_MS = 60_000;
/**
 * The least wait between reads of an order that has waited on the user this long without changing, longest first. An
 * approval or a payment the user left can wait for days, and the server asks for a read every few seconds all along.
 */
const USER_WAIT_SLOWDOWN = [
  { afterMs: 60 * 60_000, waitMs: 60_000 },
  { afterMs: 10 * 60_000, waitMs: 30_000 },
] as const;

/** The order as it stands, without when to read it next: two reads of an order that did not move compare equal. */
function orderSnapshot(order: RampOrder): string {
  return JSON.stringify({ ...order, nextPollAfter: null });
}

/**
 * Reads the order at the pace the server suggests (`nextPollAfter`) until `until`
 * holds (by default, until it settles). `onUpdate` sees every read. An order that
 * waits on the user (`pendingAction`) and has not changed for 10 minutes is read
 * at most every 30 seconds, and after an hour every minute; any change goes back
 * to the server's pace. A failed read
 * (the network, a 5xx while the API deploys, a 401 while the session renews) is
 * reported to `onError` and read again after a second, each wait twice the last up to a minute;
 * only an order that no longer exists for this user ends the polling, thrown.
 */
export async function pollRampOrder(
  api: PollarApiClient,
  id: string,
  opts: {
    signal?: AbortSignal;
    onUpdate?: (order: RampOrder) => void;
    onError?: (error: unknown) => void;
    until?: (order: RampOrder) => boolean;
  } = {},
): Promise<RampOrder> {
  const until = opts.until ?? isRampOrderSettled;
  let waitMs = 5_000;
  let failedWaitMs = 0;
  let snapshot: string | null = null;
  let unchangedSince = Date.now();
  for (;;) {
    throwIfAborted(opts.signal);
    let order: RampOrder | null = null;
    try {
      order = await getRampOrder(api, id);
    } catch (error) {
      if (error instanceof PollarApiError && error.code === 'SDK_RAMPS_TX_NOT_FOUND') throw error;
      opts.onError?.(error);
    }
    // The read does not take the signal: a caller that stopped while it was out hears nothing more of it.
    throwIfAborted(opts.signal);
    if (order) {
      failedWaitMs = 0;
      opts.onUpdate?.(order);
      if (until(order) || isRampOrderSettled(order)) return order;
      waitMs = Math.max(1_000, Date.parse(order.nextPollAfter ?? '') - serverNow() || 5_000);
      const current = orderSnapshot(order);
      if (current !== snapshot) {
        snapshot = current;
        unchangedSince = Date.now();
      }
      if (order.pendingAction) {
        const unchangedMs = Date.now() - unchangedSince;
        const slower = USER_WAIT_SLOWDOWN.find((step) => unchangedMs >= step.afterMs);
        if (slower) waitMs = Math.max(waitMs, slower.waitMs);
      }
    } else {
      failedWaitMs = Math.min(POLL_BACKOFF_MAX_MS, failedWaitMs ? failedWaitMs * 2 : 1_000);
    }
    await delay(order ? waitMs : failedWaitMs, opts.signal);
  }
}

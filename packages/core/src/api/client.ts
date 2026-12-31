import createClient from 'openapi-fetch';
import type { paths } from './schema';
import type { PollarRetryConfig } from '../types';
import { PollarNetworkError } from '../types';
import { anySignal, timeoutController } from '../lib/abort';

export type PollarApiClient = ReturnType<typeof createApiClient>;

export interface ApiClientOptions {
  /** Per-attempt timeout in ms. `0`/`undefined` disables the timeout. */
  timeoutMs?: number | undefined;
  /** Retry policy for transport-level failures. */
  retry?: PollarRetryConfig | undefined;
  /**
   * Re-signs a request that is about to be RE-SENT by the transport retry below.
   *
   * A DPoP proof is single-use: the server remembers each `jti` and answers a
   * replay with `SDK_AUTH_DPOP_INVALID` / `jti-replay` (401). A retry built with
   * `request.clone()` carries the very same `DPoP` header, so without this hook
   * the retry of a proof-carrying request is guaranteed to fail - and its 401
   * then looks like an expired token, triggering a pointless refresh.
   *
   * Returns a request with a freshly-minted proof, or `null` when it cannot be
   * signed (no session / no key), in which case the retry is abandoned and the
   * original transport error propagates. Only ever called for GET/HEAD, so it
   * never has to carry a body across.
   */
  resignRetry?: ((request: Request) => Promise<Request | null>) | undefined;
  /** The fetch every request goes out through. Defaults to the global `fetch`, looked up on each call. */
  fetch?: typeof fetch | undefined;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_ATTEMPTS = 2;
const DEFAULT_BASE_DELAY_MS = 300;

/** `true` for a transport-level failure (timeout / dropped connection) - the
 *  only class of error worth retrying. An HTTP response, even a 5xx, is NOT an
 *  error here: openapi-fetch resolves it, so it never reaches this path. */
export function isRetryableTransportError(err: unknown): boolean {
  // A timeout we raised, an AbortError from the timeout signal, or fetch's
  // generic network failure (a `TypeError` like "Network request failed").
  if (err instanceof PollarNetworkError) return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (err instanceof TypeError) return true;
  return false;
}

const isReactNative = typeof navigator !== 'undefined' && (navigator as { product?: string }).product === 'ReactNative';

/**
 * Keeps a browser's HTTP cache out of a read: an answer it stored (a session
 * check, a balance, an error page with an old `DPoP-Nonce`) is not the server's
 * answer now. Not on React Native, whose fetch does not take the option as a
 * cache mode: it adds a `_=<timestamp>` parameter to the URL instead.
 */
function uncached(request: Request): RequestInit {
  const method = request.method.toUpperCase();
  return !isReactNative && (method === 'GET' || method === 'HEAD') ? { cache: 'no-store' } : {};
}

function backoffDelay(attempt: number, baseDelayMs: number): number {
  // attempt is 1-based; first retry waits ~baseDelayMs, then doubles, with
  // [0.5, 1) jitter so concurrent clients don't retry in lockstep.
  const exp = baseDelayMs * 2 ** (attempt - 1);
  return Math.round(exp * (0.5 + Math.random() * 0.5));
}

/**
 * Run a single fetch bounded by `timeoutMs`, combining the timeout with the
 * request's own abort signal (e.g. a caller's cancellation, or `destroy()`).
 * Rejects with {@link PollarNetworkError} when the timeout - not the caller -
 * fired, so the reason is distinguishable downstream.
 *
 * Exported so the DPoP-nonce retry inside the client (which rebuilds the Request
 * and calls `fetch` directly, bypassing openapi-fetch's configured fetch) gets
 * the same timeout protection.
 */
export async function fetchWithTimeout(
  request: Request,
  timeoutMs: number,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): Promise<Response> {
  if (!timeoutMs || timeoutMs <= 0) return fetchImpl(request, uncached(request));

  const timeout = timeoutController(timeoutMs);
  // Abort the underlying fetch when the timeout (or the caller) fires so a
  // well-behaved runtime frees the socket instead of leaking it.
  const combined = anySignal([request.signal, timeout.signal]);
  const fetchPromise = fetchImpl(request, { signal: combined.signal, ...uncached(request) });

  try {
    // Race the fetch against the timeout. The abort above is the clean path, but
    // some runtimes (older React Native / Hermes fetch polyfills) ignore an
    // `init.signal` override on a Request argument - there the abort never
    // reaches the socket and the promise would hang forever. Racing a rejection
    // GUARANTEES the call settles regardless of how the runtime treats the
    // signal, which is the whole point: a stalled refresh must never trap the
    // caller. (On a runtime that DID honor the abort, the fetch rejection is
    // swallowed below since the race already settled.)
    return await new Promise<Response>((resolve, reject) => {
      fetchPromise.then(resolve, reject);
      const onTimeout = () => reject(new PollarNetworkError(`Request timed out after ${timeoutMs}ms`));
      if (timeout.signal.aborted) onTimeout();
      else timeout.signal.addEventListener('abort', onTimeout);
    });
  } catch (err) {
    // The timeout fired (not the caller's own cancellation) - normalize the
    // failure to a typed, catchable error so callers can branch on the code.
    if (timeout.signal.aborted && !request.signal?.aborted) {
      throw err instanceof PollarNetworkError ? err : new PollarNetworkError(`Request timed out after ${timeoutMs}ms`, err);
    }
    throw err;
  } finally {
    timeout.clear();
    combined.cleanup();
    // If the race settled via the timeout, the aborted fetch will reject shortly
    // after - swallow it so it doesn't surface as an unhandled rejection.
    fetchPromise.catch(() => {});
  }
}

/**
 * The `fetch` openapi-fetch is configured with: each attempt is timeout-bounded
 * by {@link fetchWithTimeout}, and transport failures retry with backoff. The
 * Request is cloned per attempt so a consumed/aborted body can be replayed
 * (a Request body is single-use).
 *
 * Only **idempotent** methods (GET/HEAD) are transparently retried. A
 * transport error (timeout / dropped connection) does not tell us whether the
 * server received and processed the request - only that we did not get the
 * response. Re-sending a POST/PUT/PATCH/DELETE that already landed can duplicate
 * its effect, and for a DPoP-bound request it also replays a single-use proof
 * (same `jti`), which the server rejects with `SDK_AUTH_DPOP_INVALID` /
 * `jti-replay`. So a non-idempotent request is attempted exactly once here; a
 * genuine failure is the caller's to retry (that path rebuilds a fresh proof).
 *
 * The same proof-replay applies to the GET/HEAD retries this function DOES make:
 * a clone copies the `DPoP` header verbatim. So a proof-carrying request is only
 * retried when `resignRetry` can mint a fresh proof for the new attempt;
 * without that hook it is attempted exactly once, like a POST.
 */
function makeRetryingFetch(
  timeoutMs: number,
  retry: Required<PollarRetryConfig>,
  resignRetry?: ApiClientOptions['resignRetry'],
  fetchImpl?: typeof fetch,
) {
  const attempts = Math.max(1, retry.attempts);
  return async function retryingFetch(request: Request): Promise<Response> {
    const method = request.method.toUpperCase();
    const isIdempotent = method === 'GET' || method === 'HEAD';
    // A replayed proof is a guaranteed 401, so retrying without re-signing would
    // turn a recoverable network blip into an auth failure (and, upstream, into
    // a spurious token refresh).
    const carriesProof = request.headers.has('DPoP');
    const canRetry = isIdempotent && (!carriesProof || resignRetry !== undefined);
    const maxAttempts = canRetry ? attempts : 1;
    // Per-request timeout override (set by slow submit-family calls via the
    // `x-pollar-timeout-ms` header). Read it, then STRIP it so this internal
    // control header never travels to the server. Fall back to the client
    // default when absent or malformed.
    let effectiveTimeoutMs = timeoutMs;
    const timeoutOverride = request.headers.get('x-pollar-timeout-ms');
    if (timeoutOverride !== null) {
      request.headers.delete('x-pollar-timeout-ms');
      const parsed = Number(timeoutOverride);
      if (Number.isFinite(parsed) && parsed > 0) effectiveTimeoutMs = parsed;
    }
    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // Clone before each try (except a single-attempt fetch) so the body
      // survives a re-send; the original stays unconsumed for the next clone.
      let attemptReq = maxAttempts > 1 ? request.clone() : request;
      // Re-sign every attempt after the first: the clone above still carries the
      // proof the previous attempt already spent.
      if (attempt > 1 && carriesProof && resignRetry) {
        const resigned = await resignRetry(attemptReq);
        // Cannot re-sign (session gone, key unavailable): abandon the retry
        // rather than replay stale credentials.
        if (!resigned) throw lastErr;
        attemptReq = resigned;
      }
      try {
        return await fetchWithTimeout(attemptReq, effectiveTimeoutMs, fetchImpl);
      } catch (err) {
        lastErr = err;
        // The CALLER aborted (cancellation / destroy) - never retry, propagate.
        if (request.signal?.aborted) throw err;
        // A real HTTP response never lands here; only transport errors do.
        if (!isRetryableTransportError(err) || attempt >= maxAttempts) throw err;
        await new Promise((r) => setTimeout(r, backoffDelay(attempt, retry.baseDelayMs)));
      }
    }
    // Unreachable (the loop returns or throws), but satisfies the type checker.
    throw lastErr;
  };
}

export function createApiClient(baseUrl: string, options: ApiClientOptions = {}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retry: Required<PollarRetryConfig> = {
    attempts: options.retry?.attempts ?? DEFAULT_ATTEMPTS,
    baseDelayMs: options.retry?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS,
  };
  return createClient<paths>({ baseUrl, fetch: makeRetryingFetch(timeoutMs, retry, options.resignRetry, options.fetch) });
}

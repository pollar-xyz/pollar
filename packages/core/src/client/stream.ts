import { PollarApiClient } from '../api/client';
import { abortError, throwIfAborted } from '../lib/abort';
import type { PollarLogger } from '../lib/logger';
import { stringField } from '../api/error-fields';
import { parseRetryAfterMs, retryAfterDelayMs } from '../lib/retry-after';

/** Terminal session-status conditions, surfaced identically by the SSE stream
 *  (as `error` events) and the poll endpoint (as 404 / 410). When either occurs
 *  the session can never become ready, so the wait stops and the auth flow
 *  resets to an error state instead of retrying forever. */
export type SessionStatusErrorCode = 'INVALID_CLIENT_SESSION_ID' | 'EXPIRED_CLIENT_ID' | 'LOGIN_TIMEOUT';

/**
 * Overall deadline for an interactive login to reach a ready session. Bounds an
 * abandoned flow (OAuth popup closed, user walked away, backend stuck in a
 * non-terminal status) so the poll/stream can't run forever. 5 minutes is
 * generous for a hosted login with 2FA while still failing a dead flow.
 */
export const LOGIN_FLOW_TIMEOUT_MS = 5 * 60 * 1000;

export class SessionStatusError extends Error {
  constructor(readonly code: SessionStatusErrorCode) {
    super(`[PollarClient] Session status terminal: ${code}`);
    this.name = 'SessionStatusError';
  }
}

/** Returns the terminal code if `parsed` is an SSE `error` event payload
 *  (`{ error: '...' }`), otherwise null. */
function terminalStatusCode(parsed: unknown): SessionStatusErrorCode | null {
  const err = stringField(parsed, 'error');
  if (err === 'INVALID_CLIENT_SESSION_ID' || err === 'EXPIRED_CLIENT_ID') return err;
  return null;
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(abortError());
      },
      { once: true },
    );
  });
}

const MAX_BACKOFF_MS = 5_000;
/** The longest a rate-limited status check waits, well inside the login's own deadline. */
const MAX_RATE_LIMIT_WAIT_MS = 30_000;

/**
 * Poll the session-status SSE stream until `check` returns true.
 *
 * On consecutive failures the retry delay doubles up to a 5 s cap; any
 * received chunk resets it to the floor. The happy path is unchanged.
 */
export async function streamUntilFound(
  api: PollarApiClient,
  clientSessionId: string,
  check: (data: Record<string, unknown>) => boolean,
  retryDelayMs = 200,
  signal?: AbortSignal,
  logger: PollarLogger = console,
): Promise<Record<string, unknown>> {
  let backoff = retryDelayMs;
  const sleep = async (ms: number): Promise<void> => {
    if (ms <= 0) return;
    if (signal) await abortableDelay(ms, signal);
    else await new Promise((r) => setTimeout(r, ms));
  };

  while (true) {
    throwIfAborted(signal);

    let data, error, response: Response | undefined;
    try {
      ({ data, error, response } = await api.GET('/auth/session/status/{clientSessionId}', {
        params: { path: { clientSessionId } },
        parseAs: 'stream',
        signal: signal ?? null,
      }));
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      logger.debug('[PollarClient:stream] session-status request failed; will retry', e);
    }

    if (error || !data) {
      await sleep(
        response?.status === 429
          ? retryAfterDelayMs(parseRetryAfterMs(response.headers.get('Retry-After')), backoff, MAX_RATE_LIMIT_WAIT_MS)
          : backoff,
      );
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
      continue;
    }

    const reader = data.getReader();
    const decoder = new TextDecoder();
    let sawAnyChunk = false;
    // An event can arrive split across two reads, and so can a multi-byte
    // character: the text after the last blank line waits here for its end.
    let buffered = '';
    /** The event's data when it is the one the caller waits for; throws on a terminal one. */
    const wanted = (message: string): Record<string, unknown> | null => {
      const dataLine = message.split('\n').find((l) => l.startsWith('data:'));
      if (!dataLine) return null;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(dataLine.slice('data:'.length).trim());
      } catch {
        // Not JSON (a comment or a keep-alive line): skip it.
        return null;
      }
      // Terminal `error` event (invalid / expired session): stop and surface.
      const terminal = terminalStatusCode(parsed);
      if (terminal) throw new SessionStatusError(terminal);
      return check(parsed) ? parsed : null;
    };

    try {
      while (true) {
        throwIfAborted(signal);
        const { done, value } = await reader.read();
        if (done) {
          // The server can close right after its last event, without the blank
          // line that ends one.
          const last = wanted(buffered + decoder.decode());
          if (last) return last;
          break;
        }
        sawAnyChunk = true;

        buffered += decoder.decode(value, { stream: true });
        const messages = buffered.split(/\r?\n\r?\n/);
        buffered = messages.pop() ?? '';
        for (const message of messages) {
          const found = wanted(message);
          if (found) return found;
        }
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      if (e instanceof SessionStatusError) throw e;
      logger.debug('[PollarClient:stream] session-status stream read failed; will retry', e);
    } finally {
      reader.releaseLock();
    }

    // A connection that delivered real data resets the backoff; a stream
    // that opened and immediately closed counts as failure.
    if (sawAnyChunk) backoff = retryDelayMs;
    else backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);

    // Always wait the computed backoff before reconnecting. A data-bearing
    // close already reset it to the floor (retryDelayMs), so the happy-path
    // reconnect stays snappy; the failure paths - including a mid-stream read
    // error caught above - now back off instead of spinning in a tight
    // reconnect loop that hammers the server.
    await sleep(backoff);
  }
}

/** Success envelope shape of `GET /auth/session/status/{id}/poll`. */
interface StatusPollEnvelope {
  success?: boolean;
  code?: string;
  content?: Record<string, unknown>;
}

/**
 * Non-streaming counterpart to {@link streamUntilFound}. Repeatedly GETs the
 * one-shot `/auth/session/status/{clientSessionId}/poll` endpoint until `check`
 * returns true on the response `content`.
 *
 * Used on runtimes where `fetch` does not expose a readable `response.body`
 * (React Native / Hermes), so the SSE reader in `streamUntilFound` is
 * unavailable. Uses the global `fetch` directly (not `openapi-fetch`) because
 * the status endpoint is public/pre-auth and needs no DPoP middleware.
 *
 * Backoff matches the SSE path: the delay doubles on transient failures up to a
 * 5 s cap and resets to the floor after any successful response.
 */
export async function pollUntilFound(
  baseUrl: string,
  clientSessionId: string,
  check: (data: Record<string, unknown>) => boolean,
  intervalMs = 500,
  signal?: AbortSignal,
  logger: PollarLogger = console,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): Promise<Record<string, unknown>> {
  const url = `${baseUrl}/auth/session/status/${encodeURIComponent(clientSessionId)}/poll`;
  let backoff = intervalMs;
  const sleep = async (ms: number): Promise<void> => {
    if (ms <= 0) return;
    if (signal) await abortableDelay(ms, signal);
    else await new Promise((r) => setTimeout(r, ms));
  };

  while (true) {
    throwIfAborted(signal);

    let envelope: StatusPollEnvelope | null = null;
    let httpStatus = 0;
    let retryAfterMs: number | null = null;
    try {
      const response = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: signal ?? null });
      httpStatus = response.status;
      retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
      envelope = (await response.json().catch(() => null)) as StatusPollEnvelope | null;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      logger.debug('[PollarClient:stream] session-status poll failed; will retry', e);
    }

    // Terminal: the session is gone (404 / INVALID) or expired (410 / EXPIRED).
    // It can never become ready, so stop and surface - the caller resets the
    // login to an error state. Mirrors the SSE stream's terminal `error` events.
    if (httpStatus === 404 || envelope?.code === 'INVALID_CLIENT_SESSION_ID') {
      throw new SessionStatusError('INVALID_CLIENT_SESSION_ID');
    }
    if (httpStatus === 410 || envelope?.code === 'EXPIRED_CLIENT_ID') {
      throw new SessionStatusError('EXPIRED_CLIENT_ID');
    }

    if (envelope?.success && envelope.content && check(envelope.content)) {
      return envelope.content;
    }

    // A normal answer resets the backoff floor. A network failure, a rate limit
    // or a server error backs off up to the cap: a 429 carries a JSON body too,
    // and resetting on it would keep every phone behind the IP polling twice a
    // second against the limit it already exhausted.
    const failed = !envelope || httpStatus === 429 || httpStatus >= 500;
    if (failed) backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    else backoff = intervalMs;
    await sleep(httpStatus === 429 ? retryAfterDelayMs(retryAfterMs, backoff, MAX_RATE_LIMIT_WAIT_MS) : backoff);
  }
}

/**
 * Wait until the client session reaches a state where `check` passes, using the
 * transport appropriate to the runtime: the SSE stream on web (`useStreaming`),
 * or one-shot polling on React Native. Both resolve with the matched status
 * `content` payload; the calling auth flow does not care which transport ran.
 */
export function waitForSessionReady(args: {
  api: PollarApiClient;
  baseUrl: string;
  clientSessionId: string;
  check: (data: Record<string, unknown>) => boolean;
  useStreaming: boolean;
  retryDelayMs?: number;
  signal?: AbortSignal;
  logger?: PollarLogger;
  timeoutMs?: number;
  fetch?: typeof fetch | undefined;
}): Promise<Record<string, unknown>> {
  const { api, baseUrl, clientSessionId, check, useStreaming, retryDelayMs, signal, logger = console } = args;
  const timeoutMs = args.timeoutMs ?? LOGIN_FLOW_TIMEOUT_MS;

  // Combine the caller's signal with an overall deadline: the underlying
  // poll/stream loops only stop on a terminal status, success, or abort, so
  // without this an abandoned login would run forever. We abort a derived
  // controller on timeout (which unblocks the in-flight fetch / SSE read and
  // the backoff sleep) and re-surface that abort as a `LOGIN_TIMEOUT` terminal,
  // distinct from a user-initiated cancel (which stays an AbortError).
  const controller = new AbortController();
  const onExternalAbort = (): void => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const run = useStreaming
    ? streamUntilFound(api, clientSessionId, check, retryDelayMs ?? 200, controller.signal, logger)
    : pollUntilFound(baseUrl, clientSessionId, check, retryDelayMs ?? 500, controller.signal, logger, args.fetch);

  return run
    .catch((err: unknown) => {
      if (timedOut && err instanceof Error && err.name === 'AbortError') {
        throw new SessionStatusError('LOGIN_TIMEOUT');
      }
      throw err;
    })
    .finally(() => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    });
}

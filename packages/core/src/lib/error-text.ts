import { isPollarApiError } from '../types';
import type { PollarLanguage } from './language';
import { transactionErrorMessage } from './tx-error-messages';

/**
 * What a failure says to the user: the catalog's sentence for its code, the
 * failure's own sentence when it carries one, and `fallback` for a bare code
 * the catalog does not know.
 */
export function failureText(
  failure: { code?: string | null | undefined; details?: string | null | undefined },
  language: PollarLanguage,
  fallback: string,
): string {
  const text = transactionErrorMessage(failure.code ?? null, failure.details ?? null, language);
  return text === transactionErrorMessage(null, null, language) ? fallback : text;
}

/**
 * {@link failureText} for a thrown value. An API error's `message` is its code, so its sentence is its `details`,
 * or the `message` of the body the server answered with.
 */
export function thrownText(err: unknown, language: PollarLanguage, fallback: string): string {
  if (isPollarApiError(err)) {
    const said = typeof err.body.message === 'string' ? err.body.message : null;
    return failureText({ code: err.code, details: err.details ?? said }, language, fallback);
  }
  return failureText({ details: err instanceof Error ? err.message : null }, language, fallback);
}

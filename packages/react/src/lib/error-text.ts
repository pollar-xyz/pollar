import { isPollarApiError, type PollarLanguage, transactionErrorMessage } from '@pollar/core';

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

/** {@link failureText} for a thrown value. An API error's `message` is its code, so only its `details` can be a sentence. */
export function thrownText(err: unknown, language: PollarLanguage, fallback: string): string {
  if (isPollarApiError(err)) return failureText({ code: err.code, details: err.details }, language, fallback);
  return failureText({ details: err instanceof Error ? err.message : null }, language, fallback);
}

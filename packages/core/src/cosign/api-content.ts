import { isRecord, stringField } from '../api/error-fields';
import { PollarApiError } from '../types';

/** The error an sdk-api refusal amounts to: its own code when it carries one, `fallback` otherwise. */
export function apiError(error: unknown, fallback: string, httpStatus?: number): PollarApiError {
  const body = isRecord(error) ? error : {};
  return new PollarApiError(stringField(body, 'code') ?? fallback, httpStatus ? { ...body, httpStatus } : body);
}

/** The `content` of an sdk-api answer, or the error it answered with. */
export function content<T>(res: { data?: { content?: T }; error?: unknown; response?: Response }, fallback: string): T {
  if (res.error || res.data?.content === undefined) throw apiError(res.error, fallback, res.response?.status);
  return res.data.content;
}

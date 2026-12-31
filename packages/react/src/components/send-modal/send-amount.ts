/**
 * A typed amount as a number, NaN when it is not one ("", "1abc"). The form's
 * Send button and the submit read the field through this, so they agree on
 * what was typed.
 */
export function parseSendAmount(value: string | null | undefined): number {
  return value && value.trim() ? Number(value) : NaN;
}

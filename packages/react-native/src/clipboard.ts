/** How long a copied card number or CVC stays on the clipboard. */
export const SECRET_CLIPBOARD_MS = 60_000;

/**
 * Takes a copied secret off the clipboard once its time is up, only while the
 * clipboard still holds it: read through `read` where the platform has one,
 * else while it is the last value the SDK wrote. Best effort: a clipboard that
 * refuses is left as it is.
 */
export async function clearCopied(
  value: string,
  io: { write: (text: string) => Promise<void>; read?: (() => Promise<string>) | undefined; lastWritten: () => string | null },
): Promise<void> {
  try {
    if (io.read ? (await io.read()) !== value : io.lastWritten() !== value) return;
    await io.write('');
  } catch {
    // Nothing to tell the user: the value stays until something else is copied.
  }
}

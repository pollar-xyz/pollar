/** How long a copied card number or CVC stays on the clipboard. */
export const SECRET_CLIPBOARD_MS = 60_000;

// The last value the SDK wrote: where the clipboard cannot be read, a timed clear leaves a later copy alone.
let lastWritten: string | null = null;

/**
 * Writes to the clipboard; rejects when the browser refuses (no permission, an
 * unfocused document). `clearAfterMs` takes the value off again after that
 * long, best effort.
 */
export async function writeClipboard(text: string, options?: { clearAfterMs?: number }): Promise<void> {
  if (!navigator.clipboard) throw new Error('The clipboard is not available.');
  await navigator.clipboard.writeText(text);
  lastWritten = text;
  if (options?.clearAfterMs) setTimeout(() => void clearCopied(text), options.clearAfterMs);
}

/** Empties the clipboard only while it still holds `value`. A browser that refuses is left as it is. */
async function clearCopied(value: string): Promise<void> {
  try {
    // A read the user has not granted would ask for it, so only a granted one is used.
    const permission = await navigator.permissions?.query({ name: 'clipboard-read' as PermissionName }).catch(() => null);
    const held = permission?.state === 'granted' ? (await navigator.clipboard.readText()) === value : lastWritten === value;
    if (!held) return;
    await navigator.clipboard.writeText('');
    lastWritten = '';
  } catch {
    // Nothing to tell the user: the value stays until something else is copied.
  }
}

/**
 * `color` with a two-digit hex alpha appended (`'1F'` is 12%), or null when it
 * is not `#rgb` or `#rrggbb`: an accent written as `rgb(...)` or a name takes
 * no suffix, and the caller falls back to a plain surface.
 */
export function hexWithAlpha(color: string, alpha: string): string | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return null;
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex}${alpha}`;
}

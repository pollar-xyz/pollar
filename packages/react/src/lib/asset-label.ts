/**
 * An asset as a picker names it: its code, followed by its cropped issuer, mint or contract when another asset of
 * the list has the same code. A code is no identity, since anyone can issue one.
 */
export function assetLabel<T extends { code: string; issuer?: string | undefined }>(asset: T, among: readonly T[]): string {
  const shared = among.some((other) => other.code === asset.code && (other.issuer ?? '') !== (asset.issuer ?? ''));
  return asset.issuer && shared ? `${asset.code} · ${asset.issuer.slice(0, 4)}...${asset.issuer.slice(-4)}` : asset.code;
}

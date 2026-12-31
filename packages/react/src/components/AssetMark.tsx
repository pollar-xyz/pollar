'use client';

import { useState } from 'react';
import { tokenLogoOf } from '../constants';

/**
 * An asset of a picker or a list: its logo when the token is a known one on its chain, the first letters of its code
 * otherwise. `assetId` is the token's identity there (see `tokenLogoOf`), since anyone can issue a "USDC". It is
 * decoration: the code is written next to it.
 */
export function AssetMark({
  code,
  chain,
  assetId,
  className,
}: {
  code: string;
  chain?: string | undefined;
  assetId?: string | undefined;
  className: string;
}) {
  const url = tokenLogoOf(chain, assetId);
  // The url that failed, not a flag: the mark stays mounted when another asset is picked.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (url && url !== failedUrl) {
    return (
      <img
        className={className}
        style={{ objectFit: 'cover', background: 'none' }}
        src={url}
        alt=""
        aria-hidden
        onError={() => setFailedUrl(url)}
      />
    );
  }
  return (
    <span className={className} aria-hidden>
      {code.slice(0, 2).toUpperCase()}
    </span>
  );
}

/** The identity of a balance or an enabled asset on its chain, as `AssetMark` takes it. */
export function assetMarkOf(asset: { chain?: string | undefined; type?: string | undefined; issuer?: string | undefined }): {
  chain: string;
  assetId: string | undefined;
} {
  return { chain: asset.chain ?? 'STELLAR', assetId: asset.type === 'native' ? 'native' : asset.issuer };
}

/**
 * Base64url encoder/decoder (RFC 4648 section 5), pure JS - no `btoa`, no `Buffer`.
 * Used everywhere we need to encode/decode JWS segments, JWK fields, hashes,
 * private scalars, etc. Output is unpadded ("=" stripped).
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const REVERSE: ReadonlyMap<string, number> = (() => {
  const m = new Map<string, number>();
  for (let i = 0; i < ALPHABET.length; i++) m.set(ALPHABET[i] as string, i);
  return m;
})();

/** Encode raw bytes to base64url (no padding). */
export function base64urlEncode(bytes: Uint8Array): string {
  let result = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const b1 = bytes[i] as number;
    const b2 = bytes[i + 1] as number;
    const b3 = bytes[i + 2] as number;
    result += ALPHABET[b1 >> 2];
    result += ALPHABET[((b1 & 0x03) << 4) | (b2 >> 4)];
    result += ALPHABET[((b2 & 0x0f) << 2) | (b3 >> 6)];
    result += ALPHABET[b3 & 0x3f];
  }
  if (i < bytes.length) {
    const b1 = bytes[i] as number;
    if (i + 1 === bytes.length) {
      result += ALPHABET[b1 >> 2];
      result += ALPHABET[(b1 & 0x03) << 4];
    } else {
      const b2 = bytes[i + 1] as number;
      result += ALPHABET[b1 >> 2];
      result += ALPHABET[((b1 & 0x03) << 4) | (b2 >> 4)];
      result += ALPHABET[(b2 & 0x0f) << 2];
    }
  }
  return result;
}

/**
 * The string without its trailing "=" padding. Read by index: the input can come
 * from outside, and a backtracking pattern over it is quadratic on a long run of "=".
 */
export function stripBase64Padding(input: string): string {
  let end = input.length;
  while (end > 0 && input.charCodeAt(end - 1) === 61) end--;
  return input.slice(0, end);
}

/**
 * Decode a base64url string (with or without "=" padding) to raw bytes. Throws
 * on a character outside the alphabet and on a final group of one character.
 */
export function base64urlDecode(input: string): Uint8Array {
  const clean = stripBase64Padding(input);
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  // `undefined` only past the end of the input: the short final group.
  const sextet = (index: number): number | undefined => {
    if (index >= clean.length) return undefined;
    const value = REVERSE.get(clean[index] as string);
    if (value === undefined) throw new Error('[PollarClient] Invalid base64url input');
    return value;
  };
  let byteIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = sextet(i);
    const c2 = sextet(i + 1);
    const c3 = sextet(i + 2);
    const c4 = sextet(i + 3);
    if (c1 === undefined || c2 === undefined) {
      throw new Error('[PollarClient] Invalid base64url input');
    }
    out[byteIdx++] = (c1 << 2) | (c2 >> 4);
    if (c3 !== undefined) {
      out[byteIdx++] = ((c2 & 0x0f) << 4) | (c3 >> 2);
      if (c4 !== undefined) {
        out[byteIdx++] = ((c3 & 0x03) << 6) | c4;
      }
    }
  }
  return out.slice(0, byteIdx);
}

/** Encode a UTF-8 string to base64url. */
export function base64urlEncodeString(s: string): string {
  return base64urlEncode(new TextEncoder().encode(s));
}

/** Decode base64url to a UTF-8 string. */
export function base64urlDecodeString(s: string): string {
  return new TextDecoder().decode(base64urlDecode(s));
}

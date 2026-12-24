/** The release this tool upgrades to. */
export const TARGET_VERSION = '0.12.1';

export const GUIDE_URL = 'https://docs.pollar.xyz/docs/guides/upgrade-to-0-12';

export function docsUrl(anchor: string): string {
  return `${GUIDE_URL}#${anchor}`;
}

type Triple = [number, number, number];

/** Reads the first `x.y.z` in a version or a range (`^0.5.3` -> 0.5.3). */
export function parseVersion(text: string): Triple | null {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  return compareTriples(left, right);
}

/**
 * True when an app on `from` still has to go through the change made in `since`.
 * A rule marked `always` reads what the project declares today, so it applies on any release.
 */
export function applies(spec: { since: string; always?: boolean }, from: string | null): boolean {
  return spec.always === true || from === null || compareVersions(from, spec.since) < 0;
}

const WILDCARD = /^(x|X|\*)$/;

/**
 * True when `version` satisfies one comparator set of an npm range (`^0.11.2`,
 * `>=0.10.0 <0.13.0`, `0.12.x`, `0.11.0 - 0.12.5`). Null when a comparator is not
 * one this reads.
 */
function setIncludes(set: string, version: Triple): boolean | null {
  const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(set);
  if (hyphen) {
    const low = parseVersion(hyphen[1]!);
    const high = parseVersion(hyphen[2]!);
    if (!low || !high) return null;
    return compareTriples(version, low) >= 0 && compareTriples(version, high) <= 0;
  }
  const comparators = set
    .replace(/([<>=^~])\s+/g, '$1')
    .split(/\s+/)
    .filter(Boolean);
  for (const comparator of comparators) {
    const match = /^(\^|~|>=|<=|>|<|=)?v?([0-9xX*]+)(?:\.([0-9xX*]+))?(?:\.([0-9xX*]+))?(?:[-+][0-9A-Za-z.+-]*)?$/.exec(
      comparator,
    );
    if (!match) return null;
    const operator = match[1] ?? '';
    const parts = [match[2], match[3], match[4]].map((part) =>
      part === undefined || WILDCARD.test(part) ? null : Number(part),
    );
    const [major, minor, patch] = parts as [number | null, number | null, number | null];
    if (major === null) continue;
    const floor: Triple = [major, minor ?? 0, patch ?? 0];
    const partial = minor === null || patch === null;
    // The first version past everything a caret, a tilde or a partial version accepts.
    let ceiling: Triple;
    if (operator === '^' && major > 0) ceiling = [major + 1, 0, 0];
    else if (operator === '^' && minor !== null && (minor > 0 || patch === null)) ceiling = [0, minor + 1, 0];
    else if (operator === '^' && minor !== null) ceiling = [0, 0, (patch ?? 0) + 1];
    else if (minor === null) ceiling = [major + 1, 0, 0];
    else ceiling = [major, minor + 1, 0];

    const atLeastFloor = compareTriples(version, floor) >= 0;
    let ok: boolean;
    if (operator === '^' || operator === '~') ok = atLeastFloor && compareTriples(version, ceiling) < 0;
    else if (operator === '>=') ok = atLeastFloor;
    else if (operator === '>') ok = partial ? compareTriples(version, ceiling) >= 0 : compareTriples(version, floor) > 0;
    else if (operator === '<') ok = compareTriples(version, floor) < 0;
    else if (operator === '<=') ok = partial ? compareTriples(version, ceiling) < 0 : compareTriples(version, floor) <= 0;
    else ok = partial ? atLeastFloor && compareTriples(version, ceiling) < 0 : compareTriples(version, floor) === 0;
    if (!ok) return false;
  }
  return true;
}

function compareTriples(a: Triple, b: Triple): number {
  for (let i = 0; i < 3; i += 1) {
    const diff = a[i]! - b[i]!;
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Whether an npm range accepts `version`: any of its `||` alternatives does.
 * Null when the range is not one this reads (a tag, a URL, a workspace protocol).
 */
export function rangeIncludes(range: string, version: string): boolean | null {
  const target = parseVersion(version);
  if (!target) return null;
  let unknown = false;
  for (const set of range.split('||')) {
    const result = setIncludes(set.trim(), target);
    if (result === true) return true;
    if (result === null) unknown = true;
  }
  return unknown ? null : false;
}

import type { RampQuote, RampQuoteRejection } from '@pollar/core';

/** The route choice that follows the best quote, whatever it is. */
export const BEST_ROUTE = 'best';

/** A route as a quote or a dropped candidate lists it: its legs, and each provider leg's corridor. */
type RouteLegs = {
  legs: Array<Pick<RampQuote['legs'][number], 'kind' | 'from' | 'to'> & { corridorId?: string | undefined }>;
};

/**
 * A route's identity across quotes: quoting again gives the same route a new quote id. The corridor tells apart
 * two routes with the same steps through different providers, the issuer two assets with one code, and the
 * country two rails with one currency.
 */
export function routeKey(route: RouteLegs): string {
  const node = (n: RampQuote['legs'][number]['from']) =>
    n.kind === 'asset' ? `${n.code}:${n.identifier ?? ''}:${n.chain}` : `${n.currency}:${n.rail}:${n.country}`;
  return route.legs
    .map((leg) => `${leg.kind}:${node(leg.from)}>${node(leg.to)}${leg.corridorId ? `@${leg.corridorId}` : ''}`)
    .join('|');
}

/** A dropped route that waits on a verification step and still came with a price: offered beside the quotes, best first. */
export type HeldRoute = RampQuoteRejection & {
  requirement: NonNullable<RampQuoteRejection['requirement']>;
  indicative: NonNullable<RampQuoteRejection['indicative']>;
};

export function heldRoutes(rejected: RampQuoteRejection[]): HeldRoute[] {
  return rejected
    .filter((route): route is HeldRoute => !!route.requirement && !!route.indicative)
    .sort((a, b) => Number(b.indicative.amountOut) - Number(a.indicative.amountOut));
}

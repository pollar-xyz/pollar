import type { RampOrder } from '../types';

const FINAL_STATES = ['completed', 'failed', 'refunded'];

/**
 * Every leg is done and the state is not final yet: the server closes the order
 * in a second write, and between the two it suggests no next read.
 */
function closing(order: Pick<RampOrder, 'state' | 'nextPollAfter'> & Partial<Pick<RampOrder, 'legs' | 'failure'>>): boolean {
  if (order.failure || !order.legs?.length) return false;
  return order.legs.every((leg) => leg.status === 'COMPLETED');
}

/** The order no longer moves on its own: final, or held until someone resolves it (no next read suggested). */
export function rampOrderStopped(
  order: Pick<RampOrder, 'state' | 'nextPollAfter'> & Partial<Pick<RampOrder, 'legs' | 'failure'>>,
): boolean {
  if (FINAL_STATES.includes(order.state)) return true;
  return order.nextPollAfter === null && !closing(order);
}

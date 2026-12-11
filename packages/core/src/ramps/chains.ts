import { RampChain } from '../types';

const RAMP_CHAINS: readonly string[] = Object.values(RampChain);

/** Reject unknown or incorrectly cased values without silently changing their meaning. */
export function assertRampChain(value: unknown): asserts value is RampChain {
  if (typeof value !== 'string' || !RAMP_CHAINS.includes(value))
    throw new Error(`Unsupported ramp chain. Expected ${RAMP_CHAINS.join(', ')}.`);
}

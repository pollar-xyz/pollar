import type { SolanaProgramCallBody, SolanaProgramSimulation } from '../../types';
import { PollarApiError } from '../../types';
import type { PollarApiClient } from '../client';
import { apiErrorFields } from '../error-fields';

/**
 * POST /solana/program-calls
 * A call to programs the app allowlisted, for the user's Solana wallet. The
 * answer depends on who signs: sent (custodial), a pending co-sign request
 * (202), or the unsigned transaction an external wallet signs.
 */
export function callSolanaProgram(api: PollarApiClient, body: SolanaProgramCallBody) {
  return api.POST('/solana/program-calls', { body });
}

/**
 * POST /solana/program-calls/simulate
 * The same checks as a call, in simulation: nothing is signed or recorded.
 */
export async function simulateSolanaProgramCall(
  api: PollarApiClient,
  body: Omit<SolanaProgramCallBody, 'idempotencyKey' | 'waitForConfirmation'>,
): Promise<SolanaProgramSimulation> {
  const { data, error, response } = await api.POST('/solana/program-calls/simulate', { body });
  if (!data?.content || error) {
    const fields = apiErrorFields(error);
    throw new PollarApiError(fields.code ?? 'SDK_SOLANA_PROGRAM_SIMULATION_FAILED', {
      status: response.status,
      ...(fields.message ? { message: fields.message } : {}),
    });
  }
  return data.content;
}

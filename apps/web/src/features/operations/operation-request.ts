import { type TransactionRequest, transactionRequestSchema } from '@portolens/contracts';

import type { RequestSchema } from '../../forms/read-form';
import { restOf } from './operation-lines';

/** The name of the choice between an expense and an income in the form. */
export const DIRECTION = 'direction';

export type Direction = 'EXPENSE' | 'INCOME';

/**
 * The contract, without the direction: the sign of the amounts says it already. The balance of the lines (`O2`) is a rule
 * of the API: checked here too, the user learns it without waiting, beside the lines.
 */
export const newOperationRequest: RequestSchema<TransactionRequest> = {
  safeParse: (values) => {
    const { [DIRECTION]: _direction, ...request } = values as Record<string, unknown>;
    const parsed = transactionRequestSchema.safeParse(request);
    if (parsed.success) {
      const { amount, lines } = parsed.data;
      const rest = restOf(
        amount,
        lines.map((line) => line.amount),
      );
      if (rest?.isZero() !== true) {
        return { success: false, error: { issues: [{ path: ['lines'] }] } };
      }
    }
    return parsed;
  },
};

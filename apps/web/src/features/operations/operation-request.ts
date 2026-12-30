import { type TransactionRequest, transactionRequestSchema } from '@portolens/contracts';

import type { RequestSchema } from '../../forms/read-form';

/** The name of the choice between an expense and an income in the form. */
export const DIRECTION = 'direction';

export type Direction = 'EXPENSE' | 'INCOME';

/** The contract, without the direction: the sign of the amounts says it already. */
export const newOperationRequest: RequestSchema<TransactionRequest> = {
  safeParse: (values) => {
    const { [DIRECTION]: _direction, ...request } = values as Record<string, unknown>;
    return transactionRequestSchema.safeParse(request);
  },
};

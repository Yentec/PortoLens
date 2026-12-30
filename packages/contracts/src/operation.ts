import { z } from 'zod';

import { calendarDateSchema } from './calendar-date.js';
import { idSchema } from './id.js';
import { moneySchema } from './money.js';
import { transactionResponseSchema } from './transaction.js';

/**
 * It has no version: it is corrected through its account, whose version applies (ADR 0041, 0045). It has no
 * `voidedAt` either: it is never voided (O4).
 */
const openingOperationSchema = z.object({
  id: idSchema,
  type: z.literal('OPENING'),
  accountId: idSchema,
  date: calendarDateSchema,
  amount: moneySchema,
});

/**
 * `GET /api/v1/workspaces/:workspaceId/operations/:operationId` (ADR 0012, 0045): 200 and the operation,
 * whose `type` tells its shape. The other types come with the routes that write them.
 *
 * Also the answer of `POST …/operations/:operationId/void`, with `If-Match` and without a body: 200 and the
 * operation, which no longer counts in any balance. Nothing brings it back. 422 OPENING_NOT_VOIDABLE (O4) and
 * ACCOUNT_ARCHIVED (A5).
 */
export const operationResponseSchema = z.discriminatedUnion('type', [
  openingOperationSchema,
  transactionResponseSchema,
]);

export type OperationResponse = z.infer<typeof operationResponseSchema>;

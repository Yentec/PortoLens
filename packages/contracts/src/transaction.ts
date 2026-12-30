import { z } from 'zod';

import { calendarDateSchema } from './calendar-date.js';
import { idSchema } from './id.js';
import { moneySchema, nonZeroAmountSchema } from './money.js';
import { labelSchema, noteSchema } from './operation-text.js';
import { versionSchema } from './version.js';

/** A receipt split into more parts than that is a mistake. */
export const MAX_LINES = 50;

const lineRequestSchema = z.strictObject({
  categoryId: idSchema,
  amount: nonZeroAmountSchema,
  note: noteSchema,
});

/**
 * `POST /api/v1/workspaces/:workspaceId/transactions` (ADR 0045): 201 and the transaction. The amounts are
 * signed from the point of view of the account: below zero when money goes out.
 *
 * 404 when the account or a category does not exist. 422, by rule: ACCOUNT_ARCHIVED (A5),
 * TRANSACTION_ON_INVESTMENT_ACCOUNT (A3), DATE_IN_FUTURE (O6), DATE_BEFORE_OPENING (A4), CATEGORY_ARCHIVED
 * (K3), LINES_NOT_BALANCED (O2).
 */
export const transactionRequestSchema = z.strictObject({
  accountId: idSchema,
  date: calendarDateSchema,
  /** The movement on the account. The API checks that the lines add up to it. */
  amount: nonZeroAmountSchema,
  label: labelSchema,
  note: noteSchema,
  isFixed: z.boolean(),
  /** In the order in which they are shown. */
  lines: z.array(lineRequestSchema).min(1).max(MAX_LINES),
});

export type TransactionRequest = z.infer<typeof transactionRequestSchema>;

/**
 * `PUT /api/v1/workspaces/:workspaceId/transactions/:transactionId` (ADR 0045), with `If-Match`: 200 and the
 * transaction. A line with its `id` is changed, one without is created, and a missing one is removed.
 *
 * 404 when the transaction does not exist, or has no line with this `id`. The other errors are those of the
 * creation, and 422 OPERATION_VOIDED (O7).
 */
export const changeTransactionRequestSchema = transactionRequestSchema.extend({
  lines: z
    .array(lineRequestSchema.extend({ id: idSchema.optional() }))
    .min(1)
    .max(MAX_LINES)
    .superRefine((lines, context) => {
      const ids = lines.map((line) => line.id);
      ids.forEach((id, index) => {
        if (id !== undefined && ids.indexOf(id) < index) {
          context.addIssue({ code: 'custom', path: [index, 'id'] });
        }
      });
    }),
});

export type ChangeTransactionRequest = z.infer<typeof changeTransactionRequestSchema>;

export const transactionResponseSchema = z.object({
  id: idSchema,
  type: z.literal('TRANSACTION'),
  accountId: idSchema,
  date: calendarDateSchema,
  amount: moneySchema,
  label: z.string(),
  note: z.string().nullable(),
  isFixed: z.boolean(),
  lines: z
    .array(
      z.object({
        id: idSchema,
        categoryId: idSchema,
        amount: moneySchema,
        note: z.string().nullable(),
      }),
    )
    .min(1),
  /** Null when the transaction is not voided. */
  voidedAt: z.iso.datetime().nullable(),
  version: versionSchema,
});

export type TransactionResponse = z.infer<typeof transactionResponseSchema>;

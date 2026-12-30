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

/** How many operations a page has. */
const PAGE_SIZE = { default: 50, max: 100 } as const;

/** In characters. */
export const SEARCH_MAX_LENGTH = 100;

/**
 * The query of `GET /api/v1/workspaces/:workspaceId/operations` (ADR 0046). Every filter is optional, and they
 * add up. One that names an unknown account or category gives an empty list.
 */
export const operationsQuerySchema = z
  .strictObject({
    accountId: idSchema.optional(),
    /** The operations with at least one line in this category. */
    categoryId: idSchema.optional(),
    /** The first and the last day, both included. */
    from: calendarDateSchema.optional(),
    to: calendarDateSchema.optional(),
    /** The operations with all these words in their label or note, in any order, without case nor accents. */
    search: z.string().max(SEARCH_MAX_LENGTH).optional(),
    /** `true` shows the voided operations among the others. */
    voided: z.stringbool({ truthy: ['true'], falsy: ['false'] }).default(false),
    limit: z.coerce.number().int().min(1).max(PAGE_SIZE.max).default(PAGE_SIZE.default),
    /** The `nextCursor` of the previous page, with the same filters. */
    cursor: z.string().max(200).optional(),
  })
  // Both have the same format, whose alphabetical order is the one of the days.
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    path: ['to'],
  });

const balanceAfter = {
  /**
   * The balance of the account after this operation, whatever the other filters hide. Null in a list that is
   * not the one of an account, and for a voided operation.
   */
  balanceAfter: moneySchema.nullable(),
};

/** 200 and the operations, the most recent first: an opening comes after the others of its day. */
export const operationsResponseSchema = z.object({
  items: z.array(
    z.discriminatedUnion('type', [
      openingOperationSchema.extend(balanceAfter),
      transactionResponseSchema.extend(balanceAfter),
    ]),
  ),
  /** What to send as `cursor` to get the next page. Null at the end of the list. */
  nextCursor: z.string().nullable(),
});

export type OperationsResponse = z.infer<typeof operationsResponseSchema>;

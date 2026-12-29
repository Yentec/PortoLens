import { z } from 'zod';

import { calendarDateSchema } from './calendar-date.js';
import { idSchema } from './id.js';
import { amountSchema, moneySchema } from './money.js';
import { nameSchema } from './name.js';
import { versionSchema } from './version.js';

/** `INVESTMENT`: its balance is the net contributions, not a market value (ADR 0007). */
export const ACCOUNT_KINDS = ['CHECKING', 'SAVINGS', 'INVESTMENT'] as const;

export type AccountKind = (typeof ACCOUNT_KINDS)[number];

const accountKindSchema = z.enum(ACCOUNT_KINDS);

/**
 * The balance of an account on the day when its tracking starts, below zero for an overdraft (ADR 0004).
 * 422 DATE_IN_FUTURE when this day has not come yet in the time zone of the workspace.
 *
 * Also the body of `PUT /api/v1/workspaces/:workspaceId/accounts/:accountId/opening` (ADR 0041), with the
 * version of the account in `If-Match`: 200 and the account. 422 OPENING_AFTER_FIRST_ENTRY when the account
 * has an older entry, and ACCOUNT_ARCHIVED.
 */
export const openingRequestSchema = z.strictObject({
  date: calendarDateSchema,
  balance: amountSchema,
});

export type OpeningRequest = z.infer<typeof openingRequestSchema>;

/**
 * `POST /api/v1/workspaces/:workspaceId/accounts` (ADR 0041): 201 and the account. 409
 * ACCOUNT_NAME_TAKEN or ARCHIVED_ACCOUNT_NAME_TAKEN when another one has this name, whatever its case.
 */
export const createAccountRequestSchema = z.strictObject({
  name: nameSchema,
  /** Chosen once: it never changes (A1). */
  kind: accountKindSchema,
  opening: openingRequestSchema,
});

export type CreateAccountRequest = z.infer<typeof createAccountRequestSchema>;

/**
 * `PUT /api/v1/workspaces/:workspaceId/accounts/:accountId` (ADR 0041), with `If-Match`: 200 and the
 * account. The 409 are those of the creation. The kind and the currency never change (A1).
 */
export const renameAccountRequestSchema = z.strictObject({ name: nameSchema });

export type RenameAccountRequest = z.infer<typeof renameAccountRequestSchema>;

export const accountResponseSchema = z.object({
  id: idSchema,
  name: z.string(),
  kind: accountKindSchema,
  opening: z.object({ date: calendarDateSchema, balance: moneySchema }),
  /** Computed, today in the time zone of the workspace. It changes without a new version. */
  balance: moneySchema,
  /** Null when the account is not archived. */
  archivedAt: z.iso.datetime().nullable(),
  version: versionSchema,
});

export type AccountResponse = z.infer<typeof accountResponseSchema>;

/**
 * `GET /api/v1/workspaces/:workspaceId/accounts` (ADR 0041): all of them, archived ones included, in the
 * order of their names.
 */
export const accountsResponseSchema = z.object({ items: z.array(accountResponseSchema) });

export type AccountsResponse = z.infer<typeof accountsResponseSchema>;

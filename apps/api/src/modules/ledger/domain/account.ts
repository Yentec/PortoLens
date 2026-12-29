import type { CalendarDate, Money } from '@portolens/primitives';

import { AccountArchivedError } from './account-archived.error.js';
import { expectNotInFuture } from './date-in-future.error.js';
import { OpeningAfterFirstEntryError } from './opening-after-first-entry.error.js';

/** `INVESTMENT`: its balance is the net contributions, not a market value (ADR 0007). */
export type AccountKind = 'CHECKING' | 'SAVINGS' | 'INVESTMENT';

/** The `OPENING` operation of an account: its balance on the day when its tracking starts (ADR 0004). */
export interface Opening {
  readonly date: CalendarDate;
  /** Zero, or below zero for an overdraft or a withdrawn gain. Its currency is the one of the account. */
  readonly balance: Money;
}

/**
 * An account and its opening: one whole, with one version (ADR 0041). Its current balance is not part of
 * it: it is computed from the entries. Immutable, like a `Category`.
 */
export interface Account {
  readonly id: string;
  /** K1: unique in the workspace, whatever its case, archived accounts included. */
  readonly name: string;
  /** A1: never changes. */
  readonly kind: AccountKind;
  readonly opening: Opening;
  readonly archivedAt: Date | null;
  readonly version: number;
}

/**
 * @param today in the time zone of the workspace.
 * @throws DateInFutureError when the tracking starts after today (O6).
 */
export function newAccount(
  { id, name, kind, opening }: Pick<Account, 'id' | 'name' | 'kind' | 'opening'>,
  today: CalendarDate,
): Account {
  expectNotInFuture(opening.date, today);
  return { id, name, kind, opening, archivedAt: null, version: 1 };
}

/** What the new opening of an account is checked against. */
export interface OpeningLimits {
  /** In the time zone of the workspace. */
  readonly today: CalendarDate;
  /** The first entry of the account besides its opening, those of voided operations left out. */
  readonly firstEntryDate: CalendarDate | undefined;
}

/**
 * @throws AccountArchivedError (A5)
 * @throws DateInFutureError (O6)
 * @throws OpeningAfterFirstEntryError (A4)
 */
export function changeOpening(
  account: Account,
  opening: Opening,
  { today, firstEntryDate }: OpeningLimits,
): Account {
  if (account.archivedAt !== null) {
    throw new AccountArchivedError();
  }
  expectNotInFuture(opening.date, today);
  if (firstEntryDate !== undefined && opening.date.isAfter(firstEntryDate)) {
    throw new OpeningAfterFirstEntryError();
  }
  return { ...account, opening, version: account.version + 1 };
}

export function renameAccount(account: Account, name: string): Account {
  return { ...account, name, version: account.version + 1 };
}

export function archiveAccount(account: Account, archivedAt: Date): Account {
  return { ...account, archivedAt, version: account.version + 1 };
}

export function unarchiveAccount(account: Account): Account {
  return { ...account, archivedAt: null, version: account.version + 1 };
}

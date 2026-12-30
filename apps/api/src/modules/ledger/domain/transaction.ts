import { type CalendarDate, Money } from '@portolens/primitives';

import type { Account } from './account.js';
import { AccountArchivedError } from './account-archived.error.js';
import { AmountZeroError } from './amount-zero.error.js';
import type { Category } from './category.js';
import { CategoryArchivedError } from './category-archived.error.js';
import { DateBeforeOpeningError } from './date-before-opening.error.js';
import { expectNotInFuture } from './date-in-future.error.js';
import { LinesNotBalancedError } from './lines-not-balanced.error.js';
import { TransactionOnInvestmentAccountError } from './transaction-on-investment-account.error.js';

/** The part of a transaction that goes to one category (ADR 0004). */
export interface Line {
  readonly id: string;
  readonly categoryId: string;
  /** Positive in an `EXPENSE` category for a refund, or a discount beside a purchase (ADR 0006). */
  readonly amount: Money;
  readonly note: string | null;
}

/**
 * Money that comes in or goes out of one account, and the categories it goes to: an operation with its
 * entry and its lines, one whole with one version. Immutable, like an `Account` (ADR 0045).
 */
export interface Transaction {
  readonly id: string;
  /** O1: never changes. */
  readonly type: 'TRANSACTION';
  readonly accountId: string;
  readonly date: CalendarDate;
  /** From the point of view of the account: below zero when money goes out (ADR 0005). */
  readonly amount: Money;
  readonly label: string;
  readonly note: string | null;
  /** On the transaction and not on its categories, which mix both (ADR 0006). */
  readonly isFixed: boolean;
  /** O2: at least one, in the order of the user. They add up to `amount`. */
  readonly lines: readonly Line[];
  readonly voidedAt: Date | null;
  readonly version: number;
}

/** What a transaction is checked against. */
export interface TransactionLimits {
  /** In the time zone of the workspace. */
  readonly today: CalendarDate;
  /** The one of the transaction. */
  readonly account: Pick<Account, 'kind' | 'opening' | 'archivedAt'>;
  /** Those of its lines. */
  readonly categories: readonly Pick<Category, 'archivedAt'>[];
}

/**
 * @throws AccountArchivedError (A5), TransactionOnInvestmentAccountError (A3)
 * @throws DateInFutureError (O6), DateBeforeOpeningError (A4)
 * @throws CategoryArchivedError (K3)
 * @throws AmountZeroError (M1), LinesNotBalancedError (O2)
 */
export function newTransaction(
  data: Omit<Transaction, 'type' | 'voidedAt' | 'version'>,
  { today, account, categories }: TransactionLimits,
): Transaction {
  expectAccountAccepts(account, data.date, today);
  if (categories.some(({ archivedAt }) => archivedAt !== null)) {
    throw new CategoryArchivedError();
  }
  expectBalanced(data);
  return { ...data, type: 'TRANSACTION', voidedAt: null, version: 1 };
}

function expectAccountAccepts(
  account: TransactionLimits['account'],
  date: CalendarDate,
  today: CalendarDate,
): void {
  if (account.archivedAt !== null) {
    throw new AccountArchivedError();
  }
  if (account.kind === 'INVESTMENT') {
    throw new TransactionOnInvestmentAccountError();
  }
  expectNotInFuture(date, today);
  if (date.isBefore(account.opening.date)) {
    throw new DateBeforeOpeningError();
  }
}

/** A transaction without lines is refused too: they add up to zero, which its amount never is. */
function expectBalanced({ amount, lines }: Pick<Transaction, 'amount' | 'lines'>): void {
  const parts = lines.map((line) => line.amount);
  if ([amount, ...parts].some((part) => part.isZero())) {
    throw new AmountZeroError();
  }
  if (!Money.sum(amount.currency, parts).equals(amount)) {
    throw new LinesNotBalancedError();
  }
}

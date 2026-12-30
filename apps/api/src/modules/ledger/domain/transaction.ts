import { type CalendarDate, Money } from '@portolens/primitives';

import type { Account } from './account.js';
import { AccountArchivedError } from './account-archived.error.js';
import { AmountZeroError } from './amount-zero.error.js';
import type { Category } from './category.js';
import { CategoryArchivedError } from './category-archived.error.js';
import { DateBeforeOpeningError } from './date-before-opening.error.js';
import { expectNotInFuture } from './date-in-future.error.js';
import { LinesNotBalancedError } from './lines-not-balanced.error.js';
import { OperationVoidedError } from './operation-voided.error.js';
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

/** A line as the client gives it. Without an identifier, it is a new one. */
export interface LineData extends Omit<Line, 'id'> {
  readonly id?: string | undefined;
}

/** What the client gives of a transaction: all that can change. */
export interface TransactionData extends Pick<
  Transaction,
  'accountId' | 'date' | 'amount' | 'label' | 'note' | 'isFixed'
> {
  readonly lines: readonly LineData[];
}

/** The same, once each line has an identifier. */
type IdentifiedData = Omit<TransactionData, 'lines'> & Pick<Transaction, 'lines'>;

/** What a transaction is checked against. */
export interface TransactionLimits {
  /** In the time zone of the workspace. */
  readonly today: CalendarDate;
  /** The one of the transaction. */
  readonly account: Pick<Account, 'kind' | 'opening' | 'archivedAt'>;
  /** Those of its lines. */
  readonly categories: readonly Pick<Category, 'id' | 'archivedAt'>[];
}

export interface TransactionChangeLimits extends TransactionLimits {
  /** The one that the transaction had. It may be the same. */
  readonly previousAccount: Pick<Account, 'archivedAt'>;
}

/**
 * @throws AccountArchivedError (A5), TransactionOnInvestmentAccountError (A3)
 * @throws DateInFutureError (O6), DateBeforeOpeningError (A4)
 * @throws CategoryArchivedError (K3)
 * @throws AmountZeroError (M1), LinesNotBalancedError (O2)
 */
export function newTransaction(
  data: IdentifiedData & Pick<Transaction, 'id'>,
  { today, account, categories }: TransactionLimits,
): Transaction {
  expectAccountAccepts(account, data.date, today);
  expectNoneArchived(data.lines, categories);
  expectBalanced(data);
  return { ...data, type: 'TRANSACTION', voidedAt: null, version: 1 };
}

/**
 * Whether the transaction is already as the client wants it. A new line is the one that has its place and its
 * content: a request sent again does not know the identifier that the first one gave to it (ADR 0045).
 */
export function isSameTransaction(transaction: Transaction, data: TransactionData): boolean {
  const { label, note, isFixed, lines } = transaction;
  return (
    isSameMovement(transaction, data) &&
    label === data.label &&
    note === data.note &&
    isFixed === data.isFixed &&
    lines.length === data.lines.length &&
    data.lines.every((line, index) => isSameLine(lines[index], line))
  );
}

/**
 * The rules of the account and of the date apply only when the movement changes: the balance of an archived
 * account stays as it is when its operations are only described in another way (ADR 0045).
 *
 * @throws OperationVoidedError (O7)
 * @throws CategoryArchivedError (K3) for a line that is new, or that changes its category.
 * @throws the other errors of `newTransaction`.
 */
export function changeTransaction(
  transaction: Transaction,
  data: IdentifiedData,
  { today, previousAccount, account, categories }: TransactionChangeLimits,
): Transaction {
  if (transaction.voidedAt !== null) {
    throw new OperationVoidedError();
  }
  if (!isSameMovement(transaction, data)) {
    if (previousAccount.archivedAt !== null) {
      throw new AccountArchivedError();
    }
    expectAccountAccepts(account, data.date, today);
  }
  const previousCategories = new Map(transaction.lines.map((line) => [line.id, line.categoryId]));
  const moved = data.lines.filter((line) => previousCategories.get(line.id) !== line.categoryId);
  expectNoneArchived(moved, categories);
  expectBalanced(data);
  return { ...transaction, ...data, version: transaction.version + 1 };
}

/**
 * Nothing brings it back: its account, or the opening of its account, may change afterwards (ADR 0045).
 *
 * @throws AccountArchivedError (A5): the balance would change.
 */
export function voidTransaction(
  transaction: Transaction,
  voidedAt: Date,
  account: Pick<Account, 'archivedAt'>,
): Transaction {
  if (account.archivedAt !== null) {
    throw new AccountArchivedError();
  }
  return { ...transaction, voidedAt, version: transaction.version + 1 };
}

/** The effect on an account: what its balance is made of. */
function isSameMovement(
  transaction: Transaction,
  { accountId, date, amount }: TransactionData,
): boolean {
  return (
    transaction.accountId === accountId &&
    transaction.date.equals(date) &&
    transaction.amount.equals(amount)
  );
}

function isSameLine(line: Line | undefined, data: LineData): boolean {
  return (
    line !== undefined &&
    (data.id === undefined || data.id === line.id) &&
    data.categoryId === line.categoryId &&
    data.amount.equals(line.amount) &&
    data.note === line.note
  );
}

function expectNoneArchived(
  lines: readonly Line[],
  categories: TransactionLimits['categories'],
): void {
  const archived = categories.filter(({ archivedAt }) => archivedAt !== null).map(({ id }) => id);
  if (lines.some((line) => archived.includes(line.categoryId))) {
    throw new CategoryArchivedError();
  }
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

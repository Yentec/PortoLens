import { amountSchema, type Language, type TransactionResponse } from '@portolens/contracts';
import { Money } from '@portolens/primitives';

import { formatAmount } from '../../i18n/format-money';
import type { Direction } from './movement-amount';

/** A part of the amount, in one category, as it is in the form. */
export interface Line {
  /** Its own for as long as the form is there, whatever its place. */
  readonly key: number;
  /** Empty until one is chosen. */
  readonly categoryId: string;
  /** As it is typed. The only line of an operation has none: it is the whole amount. */
  readonly amount: string;
  /** The one that the API knows, for a line of an operation that is being changed. */
  readonly id?: string | undefined;
  /** Written through the API only: a change of the operation keeps it. */
  readonly note?: string | null;
}

export const ONE_LINE: readonly Line[] = [{ key: 0, categoryId: '', amount: '' }];

/** What moves on the account, as it is typed: a minus sign is for what goes the other way. */
export function typedAmount(
  { amount, currency }: TransactionResponse['amount'],
  direction: Direction,
  language: Language,
): string {
  const money = Money.of(amount, currency);
  return formatAmount((direction === 'EXPENSE' ? money.negate() : money).toJSON(), language);
}

/** The lines of an operation, as they are in the form. */
export function linesOf(
  { lines }: TransactionResponse,
  direction: Direction,
  language: Language,
): readonly Line[] {
  return lines.map(({ id, categoryId, amount, note }, key) => ({
    key,
    id,
    categoryId,
    note,
    amount: lines.length === 1 ? '' : typedAmount(amount, direction, language),
  }));
}

/** With an empty line at the end. */
export function withNewLine(lines: readonly Line[]): readonly Line[] {
  const key = Math.max(...lines.map((line) => line.key)) + 1;
  return [...lines, { key, categoryId: '', amount: '' }];
}

/**
 * What is left of `total` once the lines are taken away: below zero when they have too much. A line that cannot be read
 * takes nothing. `undefined` without a total.
 */
export function restOf(
  total: string | undefined,
  lines: readonly (string | undefined)[],
): Money | undefined {
  const money = moneyOf(total);
  if (money === undefined || money.isZero()) {
    return undefined;
  }
  return money.subtract(
    Money.sum(
      'EUR',
      lines.map(moneyOf).filter((amount) => amount !== undefined),
    ),
  );
}

function moneyOf(amount: string | undefined): Money | undefined {
  const parsed = amountSchema.safeParse(amount);
  return parsed.success ? Money.of(parsed.data, 'EUR') : undefined;
}

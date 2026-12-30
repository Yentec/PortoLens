import { readAmount } from '../../forms/read-amount';
import type { Direction } from './operation-request';

/** The sign of the keyboard, or the one of a text processor. */
const SIGN = /^\s*([-+\u2212])/;

/**
 * An amount without its sign, which the choice between an expense and an income shows. Whoever types one, or pastes an
 * amount from their bank, makes this choice.
 */
export function separateSign(typed: string): { digits: string; direction?: Direction } {
  const [, sign] = SIGN.exec(typed) ?? [];
  return sign === undefined
    ? { digits: typed }
    : { digits: typed.replace(SIGN, ''), direction: sign === '+' ? 'INCOME' : 'EXPENSE' };
}

/** As the API expects it: below zero when money goes out. `undefined` when it cannot be read. */
export function signedAmount(digits: string, direction: Direction): string | undefined {
  const amount = readAmount(digits);
  // A second sign, after the one that made the choice: nobody knows what it means.
  if (amount === undefined || amount.startsWith('-')) {
    return undefined;
  }
  return lineAmount(digits, direction);
}

/**
 * The same for one line of a split, which may go the other way: `-5` is a discount on a purchase. It does not change the
 * direction of the operation.
 */
export function lineAmount(typed: string, direction: Direction): string | undefined {
  const amount = readAmount(typed.replace(/^\s*\+/, ''));
  if (amount === undefined || direction === 'INCOME') {
    return amount;
  }
  return amount.startsWith('-') ? amount.slice(1) : `-${amount}`;
}

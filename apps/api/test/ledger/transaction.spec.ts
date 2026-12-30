import { CalendarDate, Money } from '@portolens/primitives';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { AccountKind } from '../../src/modules/ledger/domain/account.js';
import { AccountArchivedError } from '../../src/modules/ledger/domain/account-archived.error.js';
import { AmountZeroError } from '../../src/modules/ledger/domain/amount-zero.error.js';
import { CategoryArchivedError } from '../../src/modules/ledger/domain/category-archived.error.js';
import { DateBeforeOpeningError } from '../../src/modules/ledger/domain/date-before-opening.error.js';
import { DateInFutureError } from '../../src/modules/ledger/domain/date-in-future.error.js';
import { LinesNotBalancedError } from '../../src/modules/ledger/domain/lines-not-balanced.error.js';
import { newTransaction } from '../../src/modules/ledger/domain/transaction.js';
import { TransactionOnInvestmentAccountError } from '../../src/modules/ledger/domain/transaction-on-investment-account.error.js';

const ARCHIVED_AT = new Date('2026-12-01T08:00:00Z');

const account = {
  kind: 'CHECKING' as AccountKind,
  opening: { date: CalendarDate.parse('2026-09-01'), balance: Money.zero('EUR') },
  archivedAt: null,
};

const limits = {
  today: CalendarDate.parse('2026-12-29'),
  account,
  categories: [{ archivedAt: null }],
};

const transactionOf = (amount: string, parts: readonly string[], date = '2026-12-28') => ({
  id: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
  accountId: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c11',
  date: CalendarDate.parse(date),
  amount: Money.of(amount, 'EUR'),
  label: 'Market',
  note: null,
  isFixed: false,
  lines: parts.map((part, index) => ({
    id: `line ${index}`,
    categoryId: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c12',
    amount: Money.of(part, 'EUR'),
    note: null,
  })),
});

const market = transactionOf('-45.90', ['-45.90']);

describe('newTransaction', () => {
  it('keeps what it is given, at its first version', () => {
    expect(newTransaction(market, limits)).toEqual({
      ...market,
      type: 'TRANSACTION',
      voidedAt: null,
      version: 1,
    });
  });

  describe('account', () => {
    it.each(['CHECKING', 'SAVINGS'] as const)('A3: accepts a %s account', (kind) => {
      const { version } = newTransaction(market, { ...limits, account: { ...account, kind } });

      expect(version).toBe(1);
    });

    it('A3: refuses an investment account', () => {
      const investment = { ...account, kind: 'INVESTMENT' as const };

      expect(() => newTransaction(market, { ...limits, account: investment })).toThrow(
        TransactionOnInvestmentAccountError,
      );
    });

    it('A5: refuses an archived account', () => {
      const archived = { ...account, archivedAt: ARCHIVED_AT };

      expect(() => newTransaction(market, { ...limits, account: archived })).toThrow(
        AccountArchivedError,
      );
    });
  });

  describe('date', () => {
    const on = (date: string) => newTransaction(transactionOf('5', ['5'], date), limits);

    it('A4: may be the day of the opening, but not the day before', () => {
      expect(on('2026-09-01').date.toString()).toBe('2026-09-01');
      expect(() => on('2026-08-31')).toThrow(DateBeforeOpeningError);
    });

    it('O6: may be today, but not tomorrow', () => {
      expect(on('2026-12-29').date.toString()).toBe('2026-12-29');
      expect(() => on('2026-12-30')).toThrow(DateInFutureError);
    });
  });

  it('K3: refuses an archived category, even beside another one', () => {
    const categories = [{ archivedAt: null }, { archivedAt: ARCHIVED_AT }];

    expect(() => newTransaction(market, { ...limits, categories })).toThrow(CategoryArchivedError);
  });

  describe('split', () => {
    const split = (amount: string, ...parts: string[]) =>
      newTransaction(transactionOf(amount, parts), limits);

    it.each([
      ['a purchase and its discount', '-40', ['-45', '5']],
      ['a refund', '12.50', ['12.50']],
      ['parts that floating point would not add up', '0.30', ['0.10', '0.20']],
    ])('O2: accepts %s', (_label, amount, parts) => {
      expect(split(amount, ...parts).lines).toHaveLength(parts.length);
    });

    it('O2: refuses a transaction without lines', () => {
      expect(() => split('-45.90')).toThrow(LinesNotBalancedError);
    });

    it('O2: refuses the right sum with the wrong sign', () => {
      expect(() => split('-45.90', '45.90')).toThrow(LinesNotBalancedError);
    });

    it('M1: refuses an amount of zero, even when its lines cancel out', () => {
      expect(() => split('0', '-5', '5')).toThrow(AmountZeroError);
    });

    it('M1: refuses a line of zero, even when the others add up', () => {
      expect(() => split('-5', '-5', '0')).toThrow(AmountZeroError);
    });

    // The oracle is a sum of whole cents, up to the largest amount of a request (M5).
    const cents = fc
      .bigInt({ min: -(10n ** 14n) + 1n, max: 10n ** 14n - 1n })
      .filter((value) => value !== 0n);
    const parts = fc.array(cents, { minLength: 1, maxLength: 50 });
    const sum = (values: readonly bigint[]) => values.reduce((total, value) => total + value, 0n);

    it('O2: accepts every split that adds up, in the order given', async () => {
      await fc.assert(
        fc.property(parts, (values) => {
          const total = sum(values);
          fc.pre(total !== 0n);
          const amounts = values.map(textOfCents);

          const { amount, lines } = split(textOfCents(total), ...amounts);

          expect(amount.amount).toBe(textOfCents(total));
          expect(lines.map((line) => line.amount.amount)).toEqual(amounts);
        }),
      );
    });

    it('O2: refuses every other amount, one cent away included', async () => {
      const gaps = fc.oneof(fc.constantFrom(-1n, 1n), cents);

      await fc.assert(
        fc.property(parts, gaps, (values, gap) => {
          const wrong = sum(values) + gap;
          fc.pre(wrong !== 0n);

          expect(() => split(textOfCents(wrong), ...values.map(textOfCents))).toThrow(
            LinesNotBalancedError,
          );
        }),
      );
    });
  });
});

/** -9384n is "-93.84". */
function textOfCents(value: bigint): string {
  const digits = (value < 0n ? -value : value).toString().padStart(3, '0');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

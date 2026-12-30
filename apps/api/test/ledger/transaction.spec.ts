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
import { OperationVoidedError } from '../../src/modules/ledger/domain/operation-voided.error.js';
import {
  changeTransaction,
  isSameTransaction,
  newTransaction,
  voidTransaction,
} from '../../src/modules/ledger/domain/transaction.js';
import { TransactionOnInvestmentAccountError } from '../../src/modules/ledger/domain/transaction-on-investment-account.error.js';

const ARCHIVED_AT = new Date('2026-12-01T08:00:00Z');

const GROCERIES = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c12';
const HEALTH = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c13';

const account = {
  kind: 'CHECKING' as AccountKind,
  opening: { date: CalendarDate.parse('2026-09-01'), balance: Money.zero('EUR') },
  archivedAt: null,
};

const limits = {
  today: CalendarDate.parse('2026-12-29'),
  account,
  categories: [{ id: GROCERIES, archivedAt: null }],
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
    categoryId: GROCERIES,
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
    const { lines, ...rest } = transactionOf('-10', ['-4', '-6']);
    const split = {
      ...rest,
      lines: lines.map((line, index) => (index === 1 ? { ...line, categoryId: HEALTH } : line)),
    };
    const categories = [...limits.categories, { id: HEALTH, archivedAt: ARCHIVED_AT }];

    expect(() => newTransaction(split, { ...limits, categories })).toThrow(CategoryArchivedError);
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

describe('changeTransaction', () => {
  const transaction = newTransaction(transactionOf('-10', ['-4', '-6']), limits);
  const [first, second] = transaction.lines;
  if (first === undefined || second === undefined) {
    throw new Error('Two lines are expected.');
  }
  const archived = { ...account, archivedAt: ARCHIVED_AT };
  const changeLimits = { ...limits, previousAccount: account };

  it('gives a new object, at the next version, and leaves the one before as it was', () => {
    const data = {
      ...transactionOf('5', ['5'], '2026-10-01'),
      label: 'Market, corrected',
      isFixed: true,
    };
    const before = { ...transaction };

    expect(changeTransaction(transaction, data, changeLimits)).toEqual({
      ...transaction,
      ...data,
      version: 2,
    });
    expect(transaction).toEqual(before);
  });

  it('O7: refuses a voided transaction', () => {
    const voided = { ...transaction, voidedAt: ARCHIVED_AT };

    expect(() =>
      changeTransaction(voided, { ...transaction, label: 'Baker' }, changeLimits),
    ).toThrow(OperationVoidedError);
  });

  describe('with an archived account', () => {
    const both = { ...changeLimits, account: archived, previousAccount: archived };

    it('A5: may be described and split in another way', () => {
      const data = {
        ...transaction,
        label: 'Baker',
        note: 'With Sam',
        isFixed: true,
        lines: [{ ...second, amount: Money.of('-10', 'EUR') }],
      };

      expect(changeTransaction(transaction, data, both)).toMatchObject({
        label: 'Baker',
        version: 2,
      });
    });

    it.each([
      ['its amount', transactionOf('-10.01', ['-4', '-6.01'])],
      ['its date', transactionOf('-10', ['-4', '-6'], '2026-12-27')],
    ])('A5: keeps %s', (_label, data) => {
      expect(() => changeTransaction(transaction, data, both)).toThrow(AccountArchivedError);
    });

    it.each([
      ['leaves', { account, previousAccount: archived }],
      ['reaches', { account: archived, previousAccount: account }],
    ])('A5: is not one that a transaction %s', (_label, accounts) => {
      const data = { ...transaction, accountId: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c14' };

      expect(() => changeTransaction(transaction, data, { ...changeLimits, ...accounts })).toThrow(
        AccountArchivedError,
      );
    });
  });

  it.each([
    ['A3', TransactionOnInvestmentAccountError, { kind: 'INVESTMENT' as const }, '2026-12-01'],
    ['A4', DateBeforeOpeningError, {}, '2026-08-31'],
    ['O6', DateInFutureError, {}, '2026-12-30'],
  ])('%s: applies to a movement that changes', (_id, error, change, date) => {
    const data = transactionOf('-10', ['-4', '-6'], date);
    const changed = { ...changeLimits, account: { ...account, ...change } };

    expect(() => changeTransaction(transaction, data, changed)).toThrow(error);
  });

  it('O6: leaves the date alone when today goes back, with the time zone of the workspace', () => {
    const yesterday = { ...changeLimits, today: CalendarDate.parse('2026-12-27') };

    expect(
      changeTransaction(transaction, { ...transaction, label: 'Baker' }, yesterday).version,
    ).toBe(2);
  });

  describe('with an archived category', () => {
    const categories = [
      { id: GROCERIES, archivedAt: ARCHIVED_AT },
      { id: HEALTH, archivedAt: null },
    ];
    const change = (...lines: (typeof first)[]) =>
      changeTransaction(transaction, { ...transaction, lines }, { ...changeLimits, categories });

    it('K3: keeps the lines that it had, whose amounts may change', () => {
      const lines = [
        { ...second, amount: first.amount },
        { ...first, amount: second.amount },
      ];

      expect(change(...lines).lines).toEqual(lines);
      expect(change({ ...first, categoryId: HEALTH }, second).version).toBe(2);
    });

    it('K3: refuses a new line', () => {
      expect(() => change(first, { ...second, id: 'line 3' })).toThrow(CategoryArchivedError);
    });

    it('K3: refuses a line that had another category', () => {
      const previous = { ...transaction, lines: [first, { ...second, categoryId: HEALTH }] };

      expect(() =>
        changeTransaction(previous, transaction, { ...changeLimits, categories }),
      ).toThrow(CategoryArchivedError);
    });
  });

  it.each([
    ['M1', AmountZeroError, transactionOf('-10', ['-10', '0'])],
    ['O2', LinesNotBalancedError, transactionOf('-10', ['-4', '-5.99'])],
  ])('%s: checks the lines again', (_id, error, data) => {
    expect(() => changeTransaction(transaction, data, changeLimits)).toThrow(error);
  });
});

describe('voidTransaction', () => {
  const transaction = newTransaction(market, limits);

  it('keeps everything but the date of its voiding, at the next version', () => {
    expect(voidTransaction(transaction, ARCHIVED_AT, account)).toEqual({
      ...transaction,
      voidedAt: ARCHIVED_AT,
      version: 2,
    });
    expect(transaction.voidedAt).toBeNull();
  });

  it('A5: refuses the operation of an archived account', () => {
    const archived = { ...account, archivedAt: ARCHIVED_AT };

    expect(() => voidTransaction(transaction, new Date(), archived)).toThrow(AccountArchivedError);
  });
});

describe('isSameTransaction', () => {
  const transaction = newTransaction(transactionOf('-10', ['-4', '-6']), limits);
  const withoutIds = transaction.lines.map((line) => ({ ...line, id: undefined }));

  it('recognises the same content, written in another way', () => {
    const data = transactionOf('-10.00', ['-4.0', '-6.00']);

    expect(isSameTransaction(transaction, data)).toBe(true);
  });

  it('recognises a new line that a first request has already added', () => {
    expect(isSameTransaction(transaction, { ...transaction, lines: withoutIds })).toBe(true);
  });

  it.each([
    ['the account', { accountId: GROCERIES }],
    ['the date', { date: CalendarDate.parse('2026-12-27') }],
    ['the label', { label: 'market' }],
    ['the note', { note: 'With Sam' }],
    ['the fixed charge', { isFixed: true }],
    ['the order of the lines', { lines: transaction.lines.toReversed() }],
    ['the number of lines', { lines: transaction.lines.slice(0, 1) }],
    ['one more line', { lines: [...transaction.lines, ...withoutIds] }],
    ['a category', { lines: withoutIds.map((line) => ({ ...line, categoryId: HEALTH })) }],
    ['a note of a line', { lines: withoutIds.map((line) => ({ ...line, note: 'Bread' })) }],
    ['a line that is another one', { lines: withoutIds.map((line) => ({ ...line, id: HEALTH })) }],
  ])('sees a change of %s', (_label, change) => {
    expect(isSameTransaction(transaction, { ...transaction, ...change })).toBe(false);
  });

  it('sees a change of the amount, alone or in a line', () => {
    const total = { ...transaction, amount: Money.of('-10.01', 'EUR') };

    expect(isSameTransaction(transaction, total)).toBe(false);
    expect(isSameTransaction(transaction, transactionOf('-10', ['-6', '-4']))).toBe(false);
  });
});

/** -9384n is "-93.84". */
function textOfCents(value: bigint): string {
  const digits = (value < 0n ? -value : value).toString().padStart(3, '0');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

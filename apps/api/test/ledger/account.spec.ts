import { CalendarDate, Money } from '@portolens/primitives';
import { describe, expect, it } from 'vitest';

import { newAccount } from '../../src/modules/ledger/domain/account.js';
import { DateInFutureError } from '../../src/modules/ledger/domain/date-in-future.error.js';

const TODAY = CalendarDate.parse('2026-12-29');

describe('newAccount', () => {
  const openedOn = (date: string) => ({
    id: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
    name: 'Checking',
    kind: 'CHECKING' as const,
    opening: { date: CalendarDate.parse(date), balance: Money.of('-20.50', 'EUR') },
  });

  it.each(['2026-12-29', '1998-02-14'])(
    'O6: starts its tracking on %s, today or before',
    (date) => {
      const account = openedOn(date);

      expect(newAccount(account, TODAY)).toEqual({ ...account, archivedAt: null, version: 1 });
    },
  );

  it('O6: does not start its tracking tomorrow', () => {
    expect(() => newAccount(openedOn('2026-12-30'), TODAY)).toThrow(DateInFutureError);
  });
});

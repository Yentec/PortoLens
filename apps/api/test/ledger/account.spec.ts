import { CalendarDate, Money } from '@portolens/primitives';
import { describe, expect, it } from 'vitest';

import {
  archiveAccount,
  changeOpening,
  newAccount,
} from '../../src/modules/ledger/domain/account.js';
import { AccountArchivedError } from '../../src/modules/ledger/domain/account-archived.error.js';
import { DateInFutureError } from '../../src/modules/ledger/domain/date-in-future.error.js';
import { OpeningAfterFirstEntryError } from '../../src/modules/ledger/domain/opening-after-first-entry.error.js';

const TODAY = CalendarDate.parse('2026-12-29');

const openingOn = (date: string) => ({
  date: CalendarDate.parse(date),
  balance: Money.of('-20.50', 'EUR'),
});

const openedOn = (date: string) => ({
  id: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
  name: 'Checking',
  kind: 'CHECKING' as const,
  opening: openingOn(date),
});

describe('newAccount', () => {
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

describe('changeOpening', () => {
  const account = newAccount(openedOn('2026-09-01'), TODAY);
  const firstEntryDate = CalendarDate.parse('2026-10-15');

  it.each(['1998-02-14', '2026-10-14', '2026-10-15'])(
    'A4: accepts %s, before the first entry or on its day',
    (date) => {
      const opening = openingOn(date);

      expect(changeOpening(account, opening, { today: TODAY, firstEntryDate })).toEqual({
        ...account,
        opening,
        version: 2,
      });
    },
  );

  it('A4: refuses the day after the first entry', () => {
    expect(() =>
      changeOpening(account, openingOn('2026-10-16'), { today: TODAY, firstEntryDate }),
    ).toThrow(OpeningAfterFirstEntryError);
  });

  it('O6: goes up to today when the account has no entry, but not further', () => {
    const limits = { today: TODAY, firstEntryDate: undefined };

    expect(changeOpening(account, openingOn('2026-12-29'), limits).version).toBe(2);
    expect(() => changeOpening(account, openingOn('2026-12-30'), limits)).toThrow(
      DateInFutureError,
    );
  });

  it('A5: refuses any change of an archived account', () => {
    const archived = archiveAccount(account, new Date('2026-12-01T08:00:00Z'));

    expect(() =>
      changeOpening(archived, openingOn('2026-08-01'), { today: TODAY, firstEntryDate }),
    ).toThrow(AccountArchivedError);
  });
});

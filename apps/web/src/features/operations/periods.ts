import { addDays, addMonths } from '../../ui/calendar-days';
import type { OperationFilters } from './operation-filters';

type Days = Pick<OperationFilters, 'from' | 'to'>;

/** The periods that have a name. `custom` is any other one. */
const NAMED_PERIODS = ['all', 'thisMonth', 'lastMonth', 'thisYear'] as const;
export const PERIODS = [...NAMED_PERIODS, 'custom'] as const;

export type Period = (typeof PERIODS)[number];

/** To the last day, even when it has not come: in January, this month and this year remain two periods. */
export function daysOf(period: (typeof NAMED_PERIODS)[number], today: string): Days {
  switch (period) {
    case 'all':
      return { from: undefined, to: undefined };
    case 'thisMonth':
      return monthOf(today);
    case 'lastMonth':
      return monthOf(addMonths(today, -1));
    case 'thisYear':
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  }
}

export function periodOf({ from, to }: Days, today: string): Period {
  const named = NAMED_PERIODS.find((period) => {
    const days = daysOf(period, today);
    return days.from === from && days.to === to;
  });
  return named ?? 'custom';
}

function monthOf(day: string): Days {
  const first = `${day.slice(0, 7)}-01`;
  return { from: first, to: addDays(addMonths(first, 1), -1) };
}

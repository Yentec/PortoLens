import type { Language } from '@portolens/contracts';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatDate } from '../i18n/format-date';
import { useLanguage } from '../i18n/use-language';
import { Button } from './button';
import { addDays, addMonths, dayOfWeek, weeksOfMonth } from './calendar-days';
import { Select } from './select';

/** The contracts refuse an older date (ADR 0039). */
const FIRST_DAY = '1900-01-01';

interface CalendarProps {
  /** The chosen day, as `YYYY-MM-DD`. Without one, the calendar opens on today. */
  readonly value: string | undefined;
  /** Today, which is also the last day that can be chosen. */
  readonly today: string;
  readonly onChoose: (day: string) => void;
  /** Receives the day that the keyboard reaches: one only, the arrows go to the others. */
  readonly reachedDay: RefObject<HTMLButtonElement | null>;
}

/** The days of a month, with the keyboard of the "grid" pattern of the WAI. */
export function Calendar({ value, today, onChoose, reachedDay }: CalendarProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [reached, setReached] = useState(() => within(value ?? today, today));
  // The arrows take the focus with them; the buttons and the lists above the days keep it.
  const isFocusMoving = useRef(false);

  useEffect(() => {
    if (isFocusMoving.current) {
      isFocusMoving.current = false;
      reachedDay.current?.focus();
    }
  }, [reached, reachedDay]);

  function moveWithKeyboard(event: KeyboardEvent): void {
    const day = dayAfterKey(event, reached);
    if (day === undefined) {
      return;
    }
    // Otherwise the page would scroll too.
    event.preventDefault();
    const next = within(day, today);
    isFocusMoving.current = next !== reached;
    setReached(next);
  }

  const [year = '', month = ''] = reached.split('-');
  const [lastYear = '', lastMonth = ''] = today.split('-');
  const weeks = weeksOfMonth(reached);
  const isFirstMonth = reached.slice(0, 7) === FIRST_DAY.slice(0, 7);
  const isLastMonth = reached.slice(0, 7) === today.slice(0, 7);
  const show = (months: number) => {
    setReached(within(addMonths(reached, months), today));
  };

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-1">
        <Button
          variant="ghost"
          aria-label={t('calendar.previousMonth')}
          aria-disabled={isFirstMonth}
          onClick={() => {
            show(isFirstMonth ? 0 : -1);
          }}
        >
          <ChevronLeftIcon aria-hidden className="size-4" />
        </Button>
        <div className="flex gap-1">
          <Select
            isQuiet
            aria-label={t('calendar.month')}
            options={numbers(1, year === lastYear ? Number(lastMonth) : 12).map((number) => ({
              value: String(number).padStart(2, '0'),
              label: monthName(number, language),
            }))}
            value={month}
            onChange={(chosen) => {
              show(Number(chosen) - Number(month));
            }}
          />
          <Select
            isQuiet
            aria-label={t('calendar.year')}
            options={numbers(Number(FIRST_DAY.slice(0, 4)), Number(lastYear))
              .reverse()
              .map((number) => ({ value: String(number), label: String(number) }))}
            value={year}
            onChange={(chosen) => {
              show(12 * (Number(chosen) - Number(year)));
            }}
          />
        </div>
        <Button
          variant="ghost"
          aria-label={t('calendar.nextMonth')}
          aria-disabled={isLastMonth}
          onClick={() => {
            show(isLastMonth ? 0 : 1);
          }}
        >
          <ChevronRightIcon aria-hidden className="size-4" />
        </Button>
      </div>
      <table
        role="grid"
        aria-label={formatDate(reached, language, { month: 'long', year: 'numeric' })}
        onKeyDown={moveWithKeyboard}
        className="w-full text-center text-sm"
      >
        <thead>
          <tr>
            {weekdays(language).map((weekday) => (
              <th
                key={weekday}
                scope="col"
                className="h-8 text-xs font-normal text-muted-foreground"
              >
                <span aria-hidden>{weekday.slice(0, 2)}</span>
                <span className="sr-only">{weekday}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={index}>
              {week.map((day, position) =>
                day === undefined ? (
                  <td key={position} role="gridcell" />
                ) : (
                  <td key={position} role="gridcell" aria-selected={day === value} className="p-0">
                    <button
                      ref={day === reached ? reachedDay : undefined}
                      type="button"
                      tabIndex={day === reached ? 0 : -1}
                      disabled={day > today}
                      aria-label={formatDate(day, language, { dateStyle: 'full' })}
                      aria-current={day === today ? 'date' : undefined}
                      onClick={() => {
                        onChoose(day);
                      }}
                      className={`mx-auto grid size-9 cursor-pointer place-items-center rounded-lg tabular-nums disabled:cursor-default disabled:text-muted-foreground disabled:opacity-50 aria-[current=date]:border aria-[current=date]:border-input pointer-coarse:size-11 pointer-coarse:text-base ${
                        day === value
                          ? 'bg-primary font-semibold text-primary-foreground'
                          : 'enabled:hover:bg-muted'
                      }`}
                    >
                      {Number(day.slice(8))}
                    </button>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function dayAfterKey({ key, shiftKey }: KeyboardEvent, day: string): string | undefined {
  switch (key) {
    case 'ArrowLeft':
      return addDays(day, -1);
    case 'ArrowRight':
      return addDays(day, 1);
    case 'ArrowUp':
      return addDays(day, -7);
    case 'ArrowDown':
      return addDays(day, 7);
    case 'Home':
      return addDays(day, -dayOfWeek(day));
    case 'End':
      return addDays(day, 6 - dayOfWeek(day));
    case 'PageUp':
      return addMonths(day, shiftKey ? -12 : -1);
    case 'PageDown':
      return addMonths(day, shiftKey ? 12 : 1);
    default:
      return undefined;
  }
}

/** The closest day that can be chosen. */
function within(day: string, today: string): string {
  if (day > today) {
    return today;
  }
  return day < FIRST_DAY ? FIRST_DAY : day;
}

function numbers(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** With a capital letter: French has none, and it stands alone here. */
function monthName(month: number, language: Language): string {
  const name = formatDate(`2026-${String(month).padStart(2, '0')}-01`, language, { month: 'long' });
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
}

/** From Monday to Sunday, in both languages: 2026-06-01 is a Monday. */
function weekdays(language: Language): string[] {
  return numbers(0, 6).map((index) =>
    formatDate(addDays('2026-06-01', index), language, { weekday: 'long' }),
  );
}

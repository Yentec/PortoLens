import type { AccountResponse, CategoryResponse } from '@portolens/contracts';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Combobox } from '../../ui/combobox';
import { DatePicker } from '../../ui/date-picker';
import { Select, type SelectOption } from '../../ui/select';
import { separateArchived } from '../workspace/separate-archived';
import { useToday } from '../workspace/use-today';
import { countFilters, type OperationFilters } from './operation-filters';
import { daysOf, type Period, periodOf, PERIODS } from './periods';

/** The option that filters nothing. */
const ALL = '';

interface OperationFiltersPanelProps {
  /** For the button that shows the panel. */
  readonly id: string;
  readonly accounts: readonly AccountResponse[];
  readonly categories: readonly CategoryResponse[];
  readonly filters: OperationFilters;
  readonly onChange: (filters: OperationFilters) => void;
}

/** The filters of the operations, applied as soon as they change. */
export function OperationFiltersPanel({
  id,
  accounts,
  categories,
  filters,
  onChange,
}: OperationFiltersPanelProps) {
  const { t } = useTranslation();
  const today = useToday();
  // The days that are being chosen may be those of a named period for a moment: the fields stay.
  const [isCustom, setIsCustom] = useState(false);
  const period = isCustom ? 'custom' : periodOf(filters, today);
  const { from, to } = filters;

  const categoryOptions = useMemo(
    () =>
      optionsOf(categories, t('operations.allCategories'), (name) =>
        t('operations.archivedCategory', { name }),
      ),
    [categories, t],
  );

  function choosePeriod(chosen: Period): void {
    setIsCustom(chosen === 'custom');
    if (chosen !== 'custom') {
      onChange({ ...filters, ...daysOf(chosen, today) });
    } else if (from === undefined && to === undefined) {
      onChange({ ...filters, from: daysOf('thisMonth', today).from, to: today });
    } else if (to !== undefined && to > today) {
      onChange({ ...filters, to: today });
    }
  }

  return (
    <div id={id} className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
      <Labelled label={t('operations.account')}>
        {(fieldId) => (
          <Select
            id={fieldId}
            options={optionsOf(accounts, t('operations.allAccounts'), (name) =>
              t('operations.archivedAccount', { name }),
            )}
            value={filters.accountId ?? ALL}
            onChange={(chosen) => {
              onChange({ ...filters, accountId: chosen || undefined });
            }}
          />
        )}
      </Labelled>
      <Labelled label={t('operations.category')}>
        {(fieldId) => (
          <Combobox
            id={fieldId}
            options={categoryOptions}
            value={filters.categoryId ?? ALL}
            onChange={(chosen) => {
              onChange({ ...filters, categoryId: chosen || undefined });
            }}
          />
        )}
      </Labelled>
      <Labelled label={t('operations.period')}>
        {(fieldId) => (
          <Select
            id={fieldId}
            options={PERIODS.map((value) => ({ value, label: t(`operations.periods.${value}`) }))}
            value={period}
            onChange={(chosen) => {
              choosePeriod(chosen as Period);
            }}
          />
        )}
      </Labelled>
      {period === 'custom' && (
        <div className="grid grid-cols-2 gap-4">
          <Labelled label={t('operations.from')}>
            {(fieldId) => (
              <DatePicker
                id={fieldId}
                today={today}
                value={from}
                // `readFilters` leaves out an end that comes before.
                onChange={(day) => {
                  onChange({ ...filters, from: day });
                }}
              />
            )}
          </Labelled>
          <Labelled label={t('operations.to')}>
            {(fieldId) => (
              <DatePicker
                id={fieldId}
                today={today}
                value={to}
                // The day that was just chosen is the one to keep.
                onChange={(day) => {
                  const isOver = day !== undefined && from !== undefined && day < from;
                  onChange({ ...filters, to: day, from: isOver ? undefined : from });
                }}
              />
            )}
          </Labelled>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
        <Checkbox
          isChecked={filters.voided === true}
          onChange={(isChecked) => {
            onChange({ ...filters, voided: isChecked || undefined });
          }}
        >
          {t('operations.showVoided')}
        </Checkbox>
        <Button
          variant="ghost"
          aria-disabled={countFilters(filters) === 0}
          onClick={() => {
            setIsCustom(false);
            onChange({});
          }}
        >
          {t('operations.clearFilters')}
        </Button>
      </div>
    </div>
  );
}

/** The archived ones last: they still have operations. */
function optionsOf(
  items: readonly (AccountResponse | CategoryResponse)[],
  all: string,
  archivedName: (name: string) => string,
): SelectOption[] {
  const { current, archived } = separateArchived(items);
  return [
    { value: ALL, label: all },
    ...current.map(({ id, name }) => ({ value: id, label: name })),
    ...archived.map(({ id, name }) => ({
      value: id,
      label: archivedName(name),
    })),
  ];
}

interface LabelledProps {
  readonly label: string;
  readonly children: (id: string) => ReactNode;
}

/** Not a `Field`: a filter is never refused. */
function Labelled({ label, children }: LabelledProps) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

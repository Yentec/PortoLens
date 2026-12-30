import {
  type AccountResponse,
  type CategoryResponse,
  LABEL_LENGTH,
  NOTE_MAX_LENGTH,
} from '@portolens/contracts';
import { type RefObject, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ComboboxField } from '../../forms/combobox-field';
import { DateField } from '../../forms/date-field';
import { Field } from '../../forms/field';
import { SelectField } from '../../forms/select-field';
import { TextField } from '../../forms/text-field';
import { Checkbox } from '../../ui/checkbox';
import { Input } from '../../ui/input';
import { SegmentedChoice } from '../../ui/segmented-choice';
import { separateSign, signedAmount } from './movement-amount';
import { type Direction, DIRECTION } from './operation-request';

interface OperationFieldsProps {
  /** Those that accept an operation. */
  readonly accounts: readonly AccountResponse[];
  /** All of them: the archived ones cannot be chosen. */
  readonly categories: readonly CategoryResponse[];
  readonly today: string;
  readonly accountId: string;
  readonly date: string;
  readonly dateRef: RefObject<HTMLInputElement | null>;
}

/** What one says about an operation (ADR 0048), named after the properties of its request. */
export function OperationFields({
  accounts,
  categories,
  today,
  accountId,
  date,
  dateRef,
}: OperationFieldsProps) {
  const { t } = useTranslation();
  const [direction, setDirection] = useState<Direction>('EXPENSE');
  const [amount, setAmount] = useState('');
  const signed = signedAmount(amount, direction) ?? '';
  const names = new Map(accounts.map(({ id, name }) => [id, name]));

  const categoryOptions = useMemo(
    () =>
      (['EXPENSE', 'INCOME'] as const).flatMap((kind) =>
        categories
          .filter((category) => category.kind === kind && category.archivedAt === null)
          .map(({ id, name }) => ({ value: id, label: name, group: t(`categories.kind.${kind}`) })),
      ),
    [categories, t],
  );

  function typeAmount(typed: string): void {
    const read = separateSign(typed);
    setAmount(read.digits);
    if (read.direction !== undefined) {
      setDirection(read.direction);
    }
  }

  return (
    <>
      <SegmentedChoice
        label={t('operation.direction')}
        name={DIRECTION}
        options={[
          { value: 'EXPENSE', label: t('operation.expense') },
          { value: 'INCOME', label: t('operation.income') },
        ]}
        value={direction}
        onChange={setDirection}
      />
      <SelectField
        name="accountId"
        options={[...names.keys()]}
        labelOf={(id) => names.get(id) ?? ''}
        defaultValue={accountId}
        label={t('operation.account')}
        expected={t('operation.accountExpected')}
      />
      <div className="grid grid-cols-2 items-start gap-4">
        <DateField
          name="date"
          today={today}
          defaultValue={date}
          inputRef={dateRef}
          label={t('operation.date')}
          expected={t('operation.dateExpected')}
        />
        <Field name="amount" label={t('operation.amount')} expected={t('operation.amountExpected')}>
          {(control) => (
            <>
              <Input
                {...control}
                name={undefined}
                autoComplete="off"
                value={amount}
                onChange={(event) => {
                  typeAmount(event.target.value);
                }}
              />
              <input type="hidden" name={control.name} value={signed} />
            </>
          )}
        </Field>
      </div>
      <TextField
        name="label"
        autoComplete="off"
        maxLength={LABEL_LENGTH.max}
        label={t('operation.label')}
        expected={t('operation.labelExpected', LABEL_LENGTH)}
      />
      <ComboboxField
        name="lines.0.categoryId"
        options={categoryOptions}
        label={t('operation.category')}
        expected={t('operation.categoryExpected')}
      />
      {/* The only line has all of the amount. */}
      <input type="hidden" name="lines.0.amount" value={signed} />
      <input type="hidden" name="lines.0.note" value="" />
      <details>
        <summary className="w-fit cursor-pointer text-sm text-link">{t('operation.more')}</summary>
        <div className="mt-3 grid gap-3">
          <Checkbox name="isFixed" defaultChecked={false}>
            {t('operation.isFixed')}
          </Checkbox>
          <TextField
            name="note"
            autoComplete="off"
            maxLength={NOTE_MAX_LENGTH}
            label={t('operation.note')}
            expected={t('operation.noteExpected', { max: NOTE_MAX_LENGTH })}
          />
        </div>
      </details>
    </>
  );
}

import {
  type AccountResponse,
  type CategoryResponse,
  LABEL_LENGTH,
  NOTE_MAX_LENGTH,
} from '@portolens/contracts';
import { SplitIcon } from 'lucide-react';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DateField } from '../../forms/date-field';
import { Field } from '../../forms/field';
import { SelectField } from '../../forms/select-field';
import { TextField } from '../../forms/text-field';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Combobox } from '../../ui/combobox';
import { Input } from '../../ui/input';
import { SegmentedChoice } from '../../ui/segmented-choice';
import { separateSign, signedAmount } from './movement-amount';
import { type Line, ONE_LINE, withNewLine } from './operation-lines';
import { type Direction, DIRECTION } from './operation-request';
import { SplitFields } from './split-fields';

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
  const [lines, setLines] = useState<readonly Line[]>(ONE_LINE);
  const onlyLine = lines.length === 1 ? lines[0] : undefined;
  // The button that removed the last line but one has gone.
  const isSplit = lines.length > 1;
  const wasSplit = useRef(isSplit);
  const category = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (wasSplit.current && !isSplit) {
      category.current?.querySelector('input')?.focus();
    }
    wasSplit.current = isSplit;
  }, [isSplit]);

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
      {onlyLine === undefined ? (
        <SplitFields
          lines={lines}
          onChange={setLines}
          total={signedAmount(amount, 'INCOME')}
          direction={direction}
          categoryOptions={categoryOptions}
        />
      ) : (
        <div ref={category}>
          <Field
            name="lines.0.categoryId"
            label={t('operation.category')}
            expected={t('operation.categoryExpected')}
          >
            {(control) => (
              <Combobox
                {...control}
                options={categoryOptions}
                value={onlyLine.categoryId}
                onChange={(categoryId) => {
                  setLines([{ ...onlyLine, categoryId }]);
                }}
              />
            )}
          </Field>
          {/* It has all of the amount. */}
          <input type="hidden" name="lines.0.amount" value={signed} />
          <input type="hidden" name="lines.0.note" value="" />
          <div className="-ms-2 mt-1">
            <Button
              variant="ghost"
              onClick={() => {
                setLines(withNewLine([{ ...onlyLine, amount: '' }]));
              }}
            >
              <SplitIcon aria-hidden className="size-4" />
              {t('operation.split')}
            </Button>
          </div>
        </div>
      )}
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

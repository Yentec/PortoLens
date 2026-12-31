import {
  type AccountResponse,
  type CategoryResponse,
  LABEL_LENGTH,
  NOTE_MAX_LENGTH,
  type TransactionResponse,
} from '@portolens/contracts';
import { SplitIcon } from 'lucide-react';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DateField } from '../../forms/date-field';
import { Field } from '../../forms/field';
import { SelectField } from '../../forms/select-field';
import { TextField } from '../../forms/text-field';
import { useLanguage } from '../../i18n/use-language';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Combobox } from '../../ui/combobox';
import { Input } from '../../ui/input';
import { SegmentedChoice } from '../../ui/segmented-choice';
import { type Direction, separateSign, signedAmount } from './movement-amount';
import { type Line, linesOf, ONE_LINE, typedAmount, withNewLine } from './operation-lines';
import { DIRECTION } from './operation-request';
import { LineIdentity, SplitFields } from './split-fields';

interface OperationFieldsProps {
  /**
   * The one to change, as it is now. The fields keep what they had when they appeared: someone else may change it in the
   * meantime.
   */
  readonly operation?: TransactionResponse;
  /** Those that accept an operation. */
  readonly accounts: readonly AccountResponse[];
  /** All of them: the archived ones cannot be chosen, except those that the operation has. */
  readonly categories: readonly CategoryResponse[];
  /** The names of the accounts and of the categories, by identifier. */
  readonly names: ReadonlyMap<string, string>;
  readonly today: string;
  readonly accountId: string;
  readonly date: string;
  readonly dateRef: RefObject<HTMLInputElement | null>;
}

/** What one says about an operation (ADR 0048), named after the properties of its request. */
export function OperationFields({
  operation,
  accounts,
  categories,
  names,
  today,
  accountId,
  date,
  dateRef,
}: OperationFieldsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [start] = useState(operation);
  const [direction, setDirection] = useState<Direction>(
    start === undefined || start.amount.amount.startsWith('-') ? 'EXPENSE' : 'INCOME',
  );
  const [amount, setAmount] = useState(() =>
    start === undefined ? '' : typedAmount(start.amount, direction, language),
  );
  const [ownLines, setLines] = useState(() =>
    start === undefined ? ONE_LINE : linesOf(start, direction, language),
  );
  const [firstLines] = useState(ownLines);
  // Someone else may have removed a line in the meantime: it is sent as a new one.
  const lines: readonly Line[] = ownLines.map((line) =>
    operation?.lines.some(({ id }) => id === line.id) ? line : { ...line, id: undefined },
  );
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
  // An archived account keeps its operations: it is there for them only.
  const startAccountId = start?.accountId ?? accountId;
  const accountIds = [...new Set([...accounts.map(({ id }) => id), startAccountId])];
  const nameOfAccount = (id: string) => {
    const name = names.get(id) ?? '';
    return accounts.some((account) => account.id === id)
      ? name
      : t('operations.archivedAccount', { name });
  };

  const categoryOptions = useMemo(
    () =>
      (['EXPENSE', 'INCOME'] as const).flatMap((kind) =>
        categories
          .filter(
            ({ id, kind: ofTheCategory, archivedAt }) =>
              ofTheCategory === kind &&
              (archivedAt === null || start?.lines.some(({ categoryId }) => categoryId === id)),
          )
          .map(({ id, name, archivedAt }) => ({
            value: id,
            label: archivedAt === null ? name : t('operations.archivedCategory', { name }),
            group: t(`categories.kind.${kind}`),
          })),
      ),
    [categories, start, t],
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
        options={accountIds}
        labelOf={nameOfAccount}
        defaultValue={startAccountId}
        label={t('operation.account')}
        expected={t('operation.accountExpected')}
      />
      <div className="grid grid-cols-2 items-start gap-4">
        <DateField
          name="date"
          today={today}
          defaultValue={start?.date ?? date}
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
        defaultValue={start?.label}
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
          // Not in front of the date, when the operation to change is split already.
          takesFocus={ownLines !== firstLines}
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
          <LineIdentity line={onlyLine} index={0} />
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
      <details open={start !== undefined && (start.isFixed || start.note !== null)}>
        <summary className="w-fit cursor-pointer text-sm text-link">{t('operation.more')}</summary>
        <div className="mt-3 grid gap-3">
          <Checkbox name="isFixed" defaultChecked={start?.isFixed ?? false}>
            {t('operation.isFixed')}
          </Checkbox>
          <TextField
            name="note"
            autoComplete="off"
            // The API accepts several lines, which this field would stick together.
            defaultValue={start?.note?.replaceAll(/\s*\n\s*/g, ' ')}
            maxLength={NOTE_MAX_LENGTH}
            label={t('operation.note')}
            expected={t('operation.noteExpected', { max: NOTE_MAX_LENGTH })}
          />
        </div>
      </details>
    </>
  );
}

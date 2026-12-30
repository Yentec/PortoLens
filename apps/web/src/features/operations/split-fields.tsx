import { MAX_LINES, nonZeroAmountSchema } from '@portolens/contracts';
import { CircleAlertIcon, Trash2Icon } from 'lucide-react';
import { useContext, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { InvalidFields } from '../../forms/invalid-fields';
import { formatAmount, formatMoney } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { Button } from '../../ui/button';
import { Combobox } from '../../ui/combobox';
import { Input } from '../../ui/input';
import type { SelectOption } from '../../ui/select';
import { type Direction, lineAmount } from './movement-amount';
import { type Line, restOf, withNewLine } from './operation-lines';

interface SplitFieldsProps {
  /** Two at least. */
  readonly lines: readonly Line[];
  readonly onChange: (lines: readonly Line[]) => void;
  /** The amount to split, without its sign. */
  readonly total: string | undefined;
  readonly direction: Direction;
  readonly categoryOptions: readonly SelectOption[];
  /** When a button has just split the amount: it has gone, with the focus. */
  readonly takesFocus: boolean;
}

/** What the API knows of a line, and that nothing on the screen changes. */
export function LineIdentity({ line, index }: { readonly line: Line; readonly index: number }) {
  return (
    <>
      {line.id !== undefined && <input type="hidden" name={`lines.${index}.id`} value={line.id} />}
      <input type="hidden" name={`lines.${index}.note`} value={line.note ?? ''} />
    </>
  );
}

/** An amount in several categories, with what is left to split (ADR 0048). Nothing is filled without a word. */
export function SplitFields({
  lines,
  onChange,
  total,
  direction,
  categoryOptions,
  takesFocus,
}: SplitFieldsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const id = useId();
  const refused = useContext(InvalidFields);
  const rest = restOf(
    total,
    lines.map(({ amount }) => lineAmount(amount, 'INCOME')),
  );
  const isBalanced = rest?.isZero() === true;

  // The marks go as soon as the line is corrected: they would otherwise move to another line when one is removed.
  const lacksCategory = (line: Line, index: number) =>
    refused.has(`lines.${index}.categoryId`) && line.categoryId === '';
  const lacksAmount = (line: Line, index: number) =>
    (refused.has(`lines.${index}.amount`) &&
      !nonZeroAmountSchema.safeParse(lineAmount(line.amount, direction)).success) ||
    (refused.has('lines') && !isBalanced);
  const isIncomplete = lines.some(
    (line, index) => lacksCategory(line, index) || lacksAmount(line, index),
  );

  // What was pressed may have gone, or the next thing to type may be elsewhere.
  const next = useRef<string>(undefined);
  const categoryOf = (line: Line | undefined) => `${id}-${line?.key ?? ''}-category`;
  const amountOf = (line: Line | undefined) => `${id}-${line?.key ?? ''}-amount`;
  useEffect(() => {
    if (next.current !== undefined) {
      document.getElementById(next.current)?.focus();
      next.current = undefined;
    }
  }, [lines]);
  const start = useRef(
    takesFocus
      ? lines[0]?.categoryId === ''
        ? categoryOf(lines[0])
        : amountOf(lines[0])
      : undefined,
  );
  useEffect(() => {
    if (start.current !== undefined) {
      document.getElementById(start.current)?.focus();
    }
  }, []);

  function change(changed: Line): void {
    onChange(lines.map((line) => (line.key === changed.key ? changed : line)));
  }

  function remove(index: number): void {
    const left = lines.filter((_line, place) => place !== index);
    next.current = categoryOf(left[index] ?? left.at(-1));
    onChange(left);
  }

  const emptyIndex = lines.findIndex(({ amount }) => amount.trim() === '');
  const emptyLine = lines[emptyIndex];
  const canTakeRest =
    emptyLine !== undefined &&
    rest?.isPositive() === true &&
    // Before a first amount, the rest is all of it: that is no split.
    lines.some(({ amount }) => amount.trim() !== '');

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-sm font-medium">{t('operation.splitTitle')}</legend>
      {lines.map((line, index) => {
        const number = index + 1;
        return (
          <div key={line.key} className="grid grid-cols-[1fr_6.5rem_auto] items-start gap-2">
            <Combobox
              id={categoryOf(line)}
              name={`lines.${index}.categoryId`}
              aria-label={t('operation.lineCategory', { number })}
              options={categoryOptions}
              value={line.categoryId}
              onChange={(categoryId) => {
                change({ ...line, categoryId });
              }}
              aria-invalid={lacksCategory(line, index)}
              aria-describedby={lacksCategory(line, index) ? `${id}-expected` : undefined}
            />
            <Input
              id={amountOf(line)}
              aria-label={t('operation.lineAmount', { number })}
              aria-invalid={lacksAmount(line, index)}
              aria-describedby={lacksAmount(line, index) ? `${id}-expected` : undefined}
              autoComplete="off"
              value={line.amount}
              onChange={(event) => {
                change({ ...line, amount: event.target.value });
              }}
            />
            <input
              type="hidden"
              name={`lines.${index}.amount`}
              value={lineAmount(line.amount, direction) ?? ''}
            />
            <LineIdentity line={line} index={index} />
            <Button
              variant="ghost"
              aria-label={t('operation.removeLine', { number })}
              onClick={() => {
                remove(index);
              }}
            >
              <Trash2Icon aria-hidden className="size-4" />
            </Button>
          </div>
        );
      })}
      {isIncomplete && (
        <p id={`${id}-expected`} className="flex gap-2 text-sm text-destructive">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {refused.has('lines') ? t('errors.LINES_NOT_BALANCED') : t('operation.linesExpected')}
          </span>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="-ms-2">
          {lines.length < MAX_LINES && (
            <Button
              variant="ghost"
              onClick={() => {
                const more = withNewLine(lines);
                next.current = categoryOf(more.at(-1));
                onChange(more);
              }}
            >
              {t('operation.addLine')}
            </Button>
          )}
        </div>
        <p
          role="status"
          className={`text-sm tabular-nums ${rest === undefined || isBalanced ? 'text-muted-foreground' : 'font-semibold'}`}
        >
          {rest === undefined
            ? t('operation.amountFirst')
            : isBalanced
              ? t('operation.balanced')
              : t(rest.isNegative() ? 'operation.tooMuch' : 'operation.rest', {
                  amount: formatMoney(rest.abs().toJSON(), language),
                })}
        </p>
      </div>
      {canTakeRest && (
        <Button
          onClick={() => {
            next.current =
              emptyLine.categoryId === '' ? categoryOf(emptyLine) : amountOf(emptyLine);
            change({ ...emptyLine, amount: formatAmount(rest.toJSON(), language) });
          }}
        >
          {t('operation.putRest', {
            amount: formatMoney(rest.toJSON(), language),
            number: emptyIndex + 1,
          })}
        </Button>
      )}
    </fieldset>
  );
}

import type { OperationsResponse } from '@portolens/contracts';
import { BanIcon, PencilIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatDate } from '../../i18n/format-date';
import { formatMoney, formatMovement } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { ActionMenu } from '../../ui/action-menu';
import { InfoBadge } from '../../ui/info-badge';
import { LineButton } from '../../ui/line-button';

type Operation = OperationsResponse['items'][number];
export type ListedTransaction = Extract<Operation, { type: 'TRANSACTION' }>;

export interface OperationListProps {
  /** In the order of the API: the most recent day first. */
  readonly operations: readonly Operation[];
  readonly today: string;
  /** The days are under the heading of the page, or under one of its sections. */
  readonly dayHeading: 'h2' | 'h3';
  /** The names of the accounts and of the categories, by identifier. */
  readonly names: ReadonlyMap<string, string>;
  /** Not in the list of one account, whose name is the same on every line. */
  readonly isAccountShown: boolean;
  readonly onChange: (operation: ListedTransaction) => void;
  readonly onVoid: (operation: ListedTransaction) => void;
}

/** The operations, day by day. */
export function OperationList({
  operations,
  today,
  dayHeading: DayHeading,
  ...line
}: OperationListProps) {
  const language = useLanguage();
  const days = Map.groupBy(operations, ({ date }) => date);

  return [...days].map(([day, ofTheDay]) => (
    <section key={day} className="not-first:border-t not-first:border-border">
      <DayHeading className="border-b border-border bg-muted px-4 py-1.5 text-xs font-medium text-muted-foreground first-letter:uppercase">
        {formatDate(day, language, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
        })}
      </DayHeading>
      <ul className="divide-y divide-border">
        {ofTheDay.map((operation) => (
          <OperationLine key={operation.id} operation={operation} {...line} />
        ))}
      </ul>
    </section>
  ));
}

function OperationLine({
  operation,
  names,
  isAccountShown,
  onChange,
  onVoid,
}: Omit<OperationListProps, 'operations' | 'today' | 'dayHeading'> & {
  readonly operation: Operation;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { accountId, amount, balanceAfter } = operation;
  const isOpening = operation.type === 'OPENING';
  const isVoided = !isOpening && operation.voidedAt !== null;
  // An opening is corrected with its account (0041), and a voided operation no longer changes (O7).
  const changeable = isOpening || isVoided ? undefined : operation;
  // Once each: a receipt may have several lines in one category.
  const categories = isOpening
    ? []
    : [...new Set(operation.lines.map(({ categoryId }) => names.get(categoryId)))];
  const details = [categories.join(', '), isAccountShown && names.get(accountId)].filter(Boolean);
  const struck = isVoided ? 'text-muted-foreground line-through' : 'font-medium';
  // Neither for an opening, which is a balance, nor for what no longer counts.
  const colour =
    isOpening || isVoided ? '' : amount.amount.startsWith('-') ? 'text-expense' : 'text-income';

  return (
    // The application may move the focus here, when the button that gave more operations has gone.
    <li
      tabIndex={-1}
      className={`relative flex items-center gap-3 py-2.5 ps-4 pe-2 outline-none ${changeable ? 'hover:bg-muted/60' : ''}`}
    >
      <div className="me-auto min-w-0">
        <p className="flex flex-wrap items-center gap-x-2">
          <span className={`wrap-anywhere ${struck}`}>
            {isOpening ? (
              t('operations.opening')
            ) : changeable ? (
              <LineButton
                label={t('operation.changeOf', { label: operation.label })}
                onClick={() => {
                  onChange(changeable);
                }}
              >
                {operation.label}
              </LineButton>
            ) : (
              operation.label
            )}
          </span>
          {!isOpening && operation.isFixed && (
            <span className="rounded-full bg-secondary px-2 text-xs text-secondary-foreground">
              {t('operations.fixed')}
            </span>
          )}
          {!isOpening && operation.note !== null && (
            <InfoBadge
              text={t('operations.note')}
              label={t('operations.noteOf', { label: operation.label })}
              info={operation.note}
            />
          )}
          {isVoided && (
            <span className="rounded-full border border-input px-2 text-xs text-muted-foreground">
              {t('operations.voided')}
            </span>
          )}
        </p>
        <p className="text-sm wrap-anywhere text-muted-foreground">{details.join(' · ')}</p>
      </div>
      <div className="text-end whitespace-nowrap tabular-nums">
        {/* An opening is a balance, not money that comes in. */}
        <p className={`${struck} ${colour}`}>
          {isOpening ? formatMoney(amount, language) : formatMovement(amount, language)}
        </p>
        {balanceAfter !== null && (
          <p className="text-sm text-muted-foreground">
            <span className="sr-only">{t('operations.balanceAfter')} </span>
            {formatMoney(balanceAfter, language)}
          </p>
        )}
      </div>
      {/* The amounts stay under each other on the lines without a menu. */}
      <div className="relative w-9 shrink-0 pointer-coarse:w-11">
        {changeable && (
          <ActionMenu
            label={t('form.actionsFor', { name: changeable.label })}
            isInList
            actions={[
              {
                label: t('form.change'),
                Icon: PencilIcon,
                onChoose: () => {
                  onChange(changeable);
                },
              },
              {
                label: t('operation.void'),
                Icon: BanIcon,
                onChoose: () => {
                  onVoid(changeable);
                },
              },
            ]}
          />
        )}
      </div>
    </li>
  );
}

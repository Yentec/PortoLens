import {
  type AccountResponse,
  type CategoryResponse,
  type TransactionResponse,
  transactionResponseSchema,
} from '@portolens/contracts';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { FormDialog } from '../../forms/form-dialog';
import { formatDate } from '../../i18n/format-date';
import { formatMovement } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { useToday } from '../workspace/use-today';
import { OperationFields } from './operation-fields';
import { changeOperationRequest } from './operation-request';
import { useCurrentOperation } from './use-current-operation';

interface ChangeOperationDialogProps {
  readonly workspaceId: string;
  /** As it was in the list. */
  readonly operation: TransactionResponse;
  /** Those that accept an operation. */
  readonly accounts: readonly AccountResponse[];
  readonly categories: readonly CategoryResponse[];
  /** The names of the accounts and of the categories, by identifier. */
  readonly names: ReadonlyMap<string, string>;
  readonly onClose: () => void;
  readonly onSaved: (saved: TransactionResponse) => void;
}

/** Changes anything of an operation (ADR 0045), in the form that adds one. */
export function ChangeOperationDialog({
  workspaceId,
  operation: listed,
  accounts,
  categories,
  names,
  onClose,
  onSaved,
}: ChangeOperationDialogProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const today = useToday();
  const operation = useCurrentOperation(workspaceId, listed);
  const date = useRef<HTMLInputElement>(null);

  const state = [
    operation.label,
    formatDate(operation.date, language),
    formatMovement(operation.amount, language),
    names.get(operation.accountId),
    [...new Set(operation.lines.map(({ categoryId }) => names.get(categoryId)))].join(', '),
    operation.isFixed && t('operations.fixed'),
    operation.note,
  ];

  return (
    <FormDialog title={t('operation.change')} initialFocus={date} onClose={onClose}>
      <ApiForm
        request={changeOperationRequest}
        answer={transactionResponseSchema}
        path={`/api/v1/workspaces/${workspaceId}/transactions/${operation.id}`}
        version={operation.version}
        currentState={
          operation.voidedAt === null
            ? t('operation.currentState', { state: state.filter(Boolean).join(' · ') })
            : t('operation.nowVoided')
        }
        submitLabel={t('form.save')}
        onCancel={onClose}
        onSuccess={onSaved}
      >
        <OperationFields
          operation={operation}
          accounts={accounts}
          categories={categories}
          names={names}
          today={today}
          accountId={operation.accountId}
          date={operation.date}
          dateRef={date}
        />
      </ApiForm>
    </FormDialog>
  );
}

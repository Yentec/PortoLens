import {
  type AccountResponse,
  type CategoryResponse,
  type TransactionResponse,
  transactionResponseSchema,
} from '@portolens/contracts';
import { CircleCheckIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { FormDialog } from '../../forms/form-dialog';
import { Checkbox } from '../../ui/checkbox';
import { useToday } from '../workspace/use-today';
import { OperationFields } from './operation-fields';
import { newOperationRequest } from './operation-request';

interface NewOperationDialogProps {
  readonly workspaceId: string;
  /** Those that accept an operation. */
  readonly accounts: readonly AccountResponse[];
  readonly categories: readonly CategoryResponse[];
  /** The names of the accounts and of the categories, by identifier. */
  readonly names: ReadonlyMap<string, string>;
  /** The account that is chosen from the start. */
  readonly accountId: string;
  /** Whether the form comes back, empty, after each operation. */
  readonly isSeries: boolean;
  readonly onSeriesChange: (isSeries: boolean) => void;
  /** Says what was added. */
  readonly addedText: (added: TransactionResponse) => string;
  readonly onClose: () => void;
  /** After each operation. In a series, the dialog says it itself, and stays. */
  readonly onAdded: (added: TransactionResponse) => void;
}

/** Adds one operation, or several one after the other (ADR 0048). */
export function NewOperationDialog({
  workspaceId,
  accountId,
  isSeries,
  onSeriesChange,
  addedText,
  onClose,
  onAdded,
  ...choices
}: NewOperationDialogProps) {
  const { t } = useTranslation();
  // Here and not in the page, which may be open since the day before.
  const today = useToday();
  const [added, setAdded] = useState<TransactionResponse>();
  const date = useRef<HTMLInputElement>(null);

  // The form is a new one: the button that was pressed has left with the former one.
  useEffect(() => {
    if (added !== undefined) {
      date.current?.focus();
    }
  }, [added]);

  return (
    <FormDialog title={t('operation.add')} initialFocus={date} onClose={onClose}>
      {/* Always there: a screen reader says what changes in it. */}
      <div role="status">
        {added !== undefined && (
          <p
            key={added.id}
            className="flex gap-2 text-sm wrap-anywhere transition-opacity starting:opacity-0"
          >
            <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
            <span>{addedText(added)}</span>
          </p>
        )}
      </div>
      <ApiForm
        key={added?.id}
        request={newOperationRequest}
        answer={transactionResponseSchema}
        path={`/api/v1/workspaces/${workspaceId}/transactions`}
        submitLabel={t('form.save')}
        onCancel={onClose}
        beforeActions={
          <div className="me-auto max-sm:w-full">
            <Checkbox isChecked={isSeries} onChange={onSeriesChange}>
              {t('operation.addAnother')}
            </Checkbox>
          </div>
        }
        onSuccess={(saved) => {
          if (isSeries) {
            setAdded(saved);
          }
          onAdded(saved);
        }}
      >
        <OperationFields
          {...choices}
          today={today}
          accountId={added?.accountId ?? accountId}
          date={added?.date ?? today}
          dateRef={date}
        />
      </ApiForm>
    </FormDialog>
  );
}

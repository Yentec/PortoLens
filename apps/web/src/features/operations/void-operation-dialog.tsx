import { operationResponseSchema, type TransactionResponse } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { useApiPost } from '../../api/use-api-post';
import { formatMovement } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { ConfirmDialog } from '../../ui/confirm-dialog';
import { useCurrentOperation } from './use-current-operation';

interface VoidOperationDialogProps {
  readonly workspaceId: string;
  /** As it was in the list. */
  readonly operation: TransactionResponse;
  readonly onClose: () => void;
  readonly onVoided: (label: string) => void;
}

/** Asks before an operation stops counting, for good (ADR 0045). */
export function VoidOperationDialog({
  workspaceId,
  operation: listed,
  onClose,
  onVoided,
}: VoidOperationDialogProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  // What the user reads is what they void, with its version.
  const { id, label, amount, version } = useCurrentOperation(workspaceId, listed);
  const command = useApiPost(
    operationResponseSchema,
    `/api/v1/workspaces/${workspaceId}/operations/${id}/void`,
    version,
  );

  return (
    <ConfirmDialog
      title={t('operation.voidTitle')}
      cancelLabel={t('operation.keep')}
      onCancel={onClose}
      confirmLabel={t('operation.void')}
      onConfirm={() => {
        // Not the callbacks of `mutate`: they are not called once this dialog is closed.
        command.mutateAsync({}).then(
          () => {
            onVoided(label);
          },
          () => undefined,
        );
      }}
      isPending={command.isPending}
      problem={command.isError ? errorMessage(command.error, t) : undefined}
    >
      {t('operation.voidWarning', { label, amount: formatMovement(amount, language) })}
    </ConfirmDialog>
  );
}

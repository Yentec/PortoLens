import {
  type AccountResponse,
  accountResponseSchema,
  openingRequestSchema,
  renameAccountRequestSchema,
} from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { formatDate } from '../../i18n/format-date';
import { formatMoney } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { Dialog } from '../../ui/dialog';
import { AccountNameField } from './account-name-field';
import { OpeningFields } from './opening-fields';

export interface AccountDialogProps {
  readonly workspaceId: string;
  /** The account to change, as it is now. */
  readonly account: AccountResponse;
  readonly onClose: () => void;
  readonly onSaved: (saved: AccountResponse) => void;
}

export function RenameAccountDialog({
  workspaceId,
  account,
  onClose,
  onSaved,
}: AccountDialogProps) {
  const { t } = useTranslation();
  const { id, name, version } = account;

  return (
    <Dialog title={t('accounts.renameTitle')} onClose={onClose}>
      <ApiForm
        request={renameAccountRequestSchema}
        answer={accountResponseSchema}
        path={`/api/v1/workspaces/${workspaceId}/accounts/${id}`}
        version={version}
        currentState={t('accounts.currentName', { name })}
        submitLabel={t('form.save')}
        onCancel={onClose}
        onSuccess={onSaved}
      >
        <AccountNameField defaultValue={name} />
      </ApiForm>
    </Dialog>
  );
}

export function CorrectOpeningDialog({
  workspaceId,
  account,
  onClose,
  onSaved,
}: AccountDialogProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { id, opening, version } = account;

  return (
    <Dialog title={t('accounts.correctOpening')} onClose={onClose}>
      <ApiForm
        request={openingRequestSchema}
        answer={accountResponseSchema}
        path={`/api/v1/workspaces/${workspaceId}/accounts/${id}/opening`}
        version={version}
        currentState={t('accounts.currentOpening', {
          balance: formatMoney(opening.balance, language),
          date: formatDate(opening.date, language),
        })}
        submitLabel={t('form.save')}
        onCancel={onClose}
        onSuccess={onSaved}
      >
        <OpeningFields opening={opening} />
      </ApiForm>
    </Dialog>
  );
}

import {
  ACCOUNT_KINDS,
  type AccountKind,
  type AccountResponse,
  accountResponseSchema,
  createAccountRequestSchema,
} from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { SelectField } from '../../forms/select-field';
import { Dialog } from '../../ui/dialog';
import { AccountNameField } from './account-name-field';
import { OpeningFields } from './opening-fields';

interface NewAccountDialogProps {
  readonly workspaceId: string;
  readonly onClose: () => void;
  readonly onSaved: (saved: AccountResponse) => void;
}

export function NewAccountDialog({ workspaceId, onClose, onSaved }: NewAccountDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog title={t('accounts.add')} onClose={onClose}>
      <ApiForm
        request={createAccountRequestSchema}
        answer={accountResponseSchema}
        path={`/api/v1/workspaces/${workspaceId}/accounts`}
        submitLabel={t('form.save')}
        onCancel={onClose}
        onSuccess={onSaved}
      >
        <AccountNameField />
        <SelectField
          name="kind"
          options={ACCOUNT_KINDS}
          labelOf={(kind) => t(`accounts.kind.${kind as AccountKind}`)}
          defaultValue="CHECKING"
          isRule
          label={t('accounts.kindLabel')}
          expected={t('accounts.kindExpected')}
        />
        <OpeningFields within="opening." />
      </ApiForm>
    </Dialog>
  );
}

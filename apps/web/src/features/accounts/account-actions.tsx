import { type AccountResponse, accountResponseSchema } from '@portolens/contracts';
import { Money } from '@portolens/primitives';
import { ArchiveIcon, ArchiveRestoreIcon, PencilIcon, ScaleIcon } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { useApiPost } from '../../api/use-api-post';
import { formatMoney } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { ActionMenu } from '../../ui/action-menu';
import { Alert } from '../../ui/alert';
import { Button } from '../../ui/button';
import { Dialog, DialogActions } from '../../ui/dialog';

interface AccountActionsProps {
  readonly workspaceId: string;
  readonly account: AccountResponse;
  readonly onRename: () => void;
  readonly onCorrectOpening: () => void;
  /** Once archived or restored. */
  readonly onMoved: (moved: AccountResponse) => void;
}

/**
 * What can be done with an account. It is archived or restored from here, after a question when there is money
 * left (ADR 0041).
 *
 * Give it a `key` that changes with `archivedAt`: TanStack Query sends a lost request again with the last
 * path of the component, and an archiving would become its opposite.
 */
export function AccountActions({
  workspaceId,
  account,
  onRename,
  onCorrectOpening,
  onMoved,
}: AccountActionsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [isConfirming, setIsConfirming] = useState(false);
  const { id, balance, archivedAt, version } = account;
  const isArchived = archivedAt !== null;
  const command = useApiPost(
    accountResponseSchema,
    `/api/v1/workspaces/${workspaceId}/accounts/${id}/${isArchived ? 'unarchive' : 'archive'}`,
    version,
  );
  const hasMoneyLeft = !Money.of(balance.amount, balance.currency).isZero();
  const problem = command.isError && <Alert>{errorMessage(command.error, t)}</Alert>;

  const close = () => {
    setIsConfirming(false);
  };
  const send = () => {
    // Not the callbacks of `mutate`: they are not called once this component has gone.
    command.mutateAsync({}).then(
      (moved) => {
        close();
        onMoved(moved);
      },
      () => undefined,
    );
  };
  const askToArchive = () => {
    command.reset();
    setIsConfirming(true);
  };

  const rename = { label: t('accounts.rename'), Icon: PencilIcon, onChoose: onRename };
  const actions = isArchived
    ? // Not its opening: the API refuses it (A5), because the balance would change.
      [rename, { label: t('accounts.unarchive'), Icon: ArchiveRestoreIcon, onChoose: send }]
    : [
        rename,
        { label: t('accounts.correctOpening'), Icon: ScaleIcon, onChoose: onCorrectOpening },
        {
          label: t('accounts.archive'),
          Icon: ArchiveIcon,
          onChoose: hasMoneyLeft ? askToArchive : send,
        },
      ];

  return (
    <>
      <ActionMenu label={t('form.actions')} isPending={command.isPending} actions={actions} />
      {isConfirming ? (
        <Dialog title={t('accounts.archiveTitle')} onClose={close}>
          <p>{t('accounts.archiveWarning', { balance: formatMoney(balance, language) })}</p>
          {problem}
          <form
            onSubmit={(event: SubmitEvent) => {
              event.preventDefault();
              send();
            }}
          >
            <DialogActions>
              <Button onClick={close}>{t('form.cancel')}</Button>
              <Button type="submit" isPending={command.isPending}>
                {t('accounts.archive')}
              </Button>
            </DialogActions>
          </form>
        </Dialog>
      ) : (
        problem && <div className="basis-full">{problem}</div>
      )}
    </>
  );
}

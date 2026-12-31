import type { TransactionResponse } from '@portolens/contracts';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatMovement } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { Button } from '../../ui/button';
import { NewOperationDialog } from './new-operation-dialog';
import { useOperationChoices } from './use-operation-choices';

interface AddOperationProps {
  readonly workspaceId: string;
  /** The account that the page is about, if there is one: the operation starts on it. */
  readonly accountId?: string | undefined;
  /** Says what was added. */
  readonly tell: (text: string) => void;
}

/** The button that adds operations, with its dialog. Nothing when no account accepts one. */
export function AddOperation({ workspaceId, accountId, tell }: AddOperationProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const choices = useOperationChoices(workspaceId);
  const [isAdding, setIsAdding] = useState(false);
  const [isSeries, setIsSeries] = useState(false);
  const [lastAccountId, setLastAccountId] = useState<string>();
  const startAccount =
    choices.accounts.find(({ id }) => id === accountId) ??
    choices.accounts.find(({ id }) => id === lastAccountId) ??
    choices.accounts[0];
  if (startAccount === undefined) {
    return null;
  }

  const addedText = ({ label, amount }: Pick<TransactionResponse, 'label' | 'amount'>) =>
    t('operation.added', { label, amount: formatMovement(amount, language) });

  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          setIsAdding(true);
        }}
      >
        <PlusIcon aria-hidden className="size-4" />
        {t('operation.add')}
      </Button>
      {isAdding && (
        <NewOperationDialog
          {...choices}
          workspaceId={workspaceId}
          accountId={startAccount.id}
          isSeries={isSeries}
          onSeriesChange={setIsSeries}
          addedText={addedText}
          onClose={() => {
            setIsAdding(false);
          }}
          onAdded={(added) => {
            setLastAccountId(added.accountId);
            if (!isSeries) {
              setIsAdding(false);
              tell(addedText(added));
            }
          }}
        />
      )}
    </>
  );
}

import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';
import { Archived } from '../../ui/archived';
import { Button } from '../../ui/button';
import { useOutcome } from '../../ui/use-outcome';
import { separateArchived } from '../workspace/separate-archived';
import { accountsQuery } from './accounts-query';
import { AccountsTable } from './accounts-table';
import { NewAccountDialog } from './new-account-dialog';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/accounts');

export function AccountsPage() {
  const { t } = useTranslation();
  const { workspaceId } = route.useParams();
  const { data } = useSuspenseQuery(accountsQuery(workspaceId));
  const { current, archived } = separateArchived(data.items);
  const archivedLabel = t('accounts.archived', { number: archived.length });

  const [isAdding, setIsAdding] = useState(false);
  const { outcome, tell } = useOutcome();

  const close = () => {
    setIsAdding(false);
  };

  return (
    <Page title={t('accounts.title')}>
      <Button
        variant="primary"
        onClick={() => {
          setIsAdding(true);
        }}
      >
        {t('accounts.add')}
      </Button>
      {current.length === 0 ? (
        <p className="text-muted-foreground">{t('accounts.empty')}</p>
      ) : (
        <AccountsTable workspaceId={workspaceId} label={t('accounts.title')} accounts={current} />
      )}
      {archived.length > 0 && (
        <Archived label={archivedLabel}>
          <AccountsTable workspaceId={workspaceId} label={archivedLabel} accounts={archived} />
        </Archived>
      )}
      {isAdding && (
        <NewAccountDialog
          workspaceId={workspaceId}
          onClose={close}
          onSaved={({ name }) => {
            close();
            tell(t('accounts.added', { name }));
          }}
        />
      )}
      {outcome}
    </Page>
  );
}

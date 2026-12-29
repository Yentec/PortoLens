import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';
import { Archived } from '../../ui/archived';
import { separateArchived } from '../workspace/separate-archived';
import { accountsQuery } from './accounts-query';
import { AccountsTable } from './accounts-table';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/accounts');

export function AccountsPage() {
  const { t } = useTranslation();
  const { workspaceId } = route.useParams();
  const { data } = useSuspenseQuery(accountsQuery(workspaceId));
  const { current, archived } = separateArchived(data.items);
  const archivedLabel = t('accounts.archived', { number: archived.length });

  return (
    <Page title={t('accounts.title')}>
      {current.length === 0 ? (
        <p className="text-muted">{t('accounts.empty')}</p>
      ) : (
        <AccountsTable label={t('accounts.title')} accounts={current} />
      )}
      {archived.length > 0 && (
        <Archived label={archivedLabel}>
          <AccountsTable label={archivedLabel} accounts={archived} />
        </Archived>
      )}
    </Page>
  );
}

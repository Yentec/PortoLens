import { ACCOUNT_KINDS } from '@portolens/contracts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { PiggyBankIcon, PlusIcon, TrendingUpIcon, WalletIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';
import { Archived } from '../../ui/archived';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { useOutcome } from '../../ui/use-outcome';
import { separateArchived } from '../workspace/separate-archived';
import { AccountList } from './account-list';
import { accountsQuery } from './accounts-query';
import { NewAccountDialog } from './new-account-dialog';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/accounts');

const ICONS = {
  CHECKING: WalletIcon,
  SAVINGS: PiggyBankIcon,
  INVESTMENT: TrendingUpIcon,
};

/** The accounts by kind, because their balances do not mean the same thing (ADR 0007). */
export function AccountsPage() {
  const { t } = useTranslation();
  const { workspaceId } = route.useParams();
  const { data } = useSuspenseQuery(accountsQuery(workspaceId));
  const { current, archived } = separateArchived(data.items);

  const [isAdding, setIsAdding] = useState(false);
  const { outcome, tell } = useOutcome();

  const close = () => {
    setIsAdding(false);
  };

  return (
    <Page
      title={t('accounts.title')}
      action={
        <Button
          variant="primary"
          onClick={() => {
            setIsAdding(true);
          }}
        >
          <PlusIcon aria-hidden className="size-4" />
          {t('accounts.add')}
        </Button>
      }
    >
      {current.length === 0 && (
        <Card>
          <p className="p-4 text-muted-foreground">{t('accounts.empty')}</p>
        </Card>
      )}
      {ACCOUNT_KINDS.map((kind) => {
        const accounts = current.filter((account) => account.kind === kind);
        return (
          accounts.length > 0 && (
            <Card
              key={kind}
              title={t(`accounts.group.${kind}`)}
              Icon={ICONS[kind]}
              note={kind === 'INVESTMENT' ? t('accounts.netContributions') : undefined}
            >
              <AccountList workspaceId={workspaceId} accounts={accounts} />
            </Card>
          )
        );
      })}
      {archived.length > 0 && (
        <Archived label={t('accounts.archived', { number: archived.length })}>
          <AccountList workspaceId={workspaceId} accounts={archived} isKindShown />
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

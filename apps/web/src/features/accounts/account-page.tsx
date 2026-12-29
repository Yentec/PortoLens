import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatDate } from '../../i18n/format-date';
import { formatMoney } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { Button } from '../../ui/button';
import { useOutcome } from '../../ui/use-outcome';
import {
  type AccountDialogProps,
  CorrectOpeningDialog,
  RenameAccountDialog,
} from './account-dialogs';
import { AccountKindText } from './account-kind-text';
import { ArchiveAccount } from './archive-account';
import { useAccount } from './load-account';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/accounts/$accountId');

/** An account, and what can be done with it. */
export function AccountPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const { workspaceId, accountId } = route.useParams();
  const account = useAccount(workspaceId, accountId);
  const [opened, setOpened] = useState<'name' | 'opening'>();
  const { outcome, tell } = useOutcome();
  const { name, kind, opening, balance, archivedAt } = account;
  const isArchived = archivedAt !== null;

  const close = () => {
    setOpened(undefined);
  };
  const dialogFor = (
    saved: 'accounts.changed' | 'accounts.openingChanged',
  ): AccountDialogProps => ({
    workspaceId,
    account,
    onClose: close,
    onSaved: (changed) => {
      close();
      tell(t(saved, { name: changed.name }));
    },
  });

  return (
    <Page title={name}>
      <p className="text-muted-foreground">
        <AccountKindText kind={kind} />
      </p>
      {isArchived && <p>{t('accounts.isArchived')}</p>}
      <dl className="grid gap-4">
        <div>
          <dt className="text-sm text-muted-foreground">{t('accounts.balanceToday')}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{formatMoney(balance, language)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">
            {t('accounts.openingOn', { date: formatDate(opening.date, language) })}
          </dt>
          <dd className="tabular-nums">{formatMoney(opening.balance, language)}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => {
            setOpened('name');
          }}
        >
          {t('accounts.rename')}
        </Button>
        {/* The API refuses it for an archived account (A5): its balance would change. */}
        {!isArchived && (
          <Button
            onClick={() => {
              setOpened('opening');
            }}
          >
            {t('accounts.correctOpening')}
          </Button>
        )}
        <ArchiveAccount
          key={String(isArchived)}
          workspaceId={workspaceId}
          account={account}
          onMoved={(moved) => {
            tell(
              moved.archivedAt === null
                ? t('accounts.hasBeenUnarchived', { name: moved.name })
                : t('accounts.hasBeenArchived', { name: moved.name }),
            );
          }}
        />
      </div>
      {opened === 'name' && <RenameAccountDialog {...dialogFor('accounts.changed')} />}
      {opened === 'opening' && <CorrectOpeningDialog {...dialogFor('accounts.openingChanged')} />}
      {outcome}
    </Page>
  );
}

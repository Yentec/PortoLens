import { getRouteApi, Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatDate } from '../../i18n/format-date';
import { formatMoney } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { Card } from '../../ui/card';
import { useOutcome } from '../../ui/use-outcome';
import { AddOperation } from '../operations/add-operation';
import { OperationResults } from '../operations/operation-results';
import { acceptsOperations } from '../operations/use-operation-choices';
import { AccountActions } from './account-actions';
import {
  type AccountDialogProps,
  CorrectOpeningDialog,
  RenameAccountDialog,
} from './account-dialogs';
import { useAccount } from './load-account';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/accounts/$accountId');

/** An account, what can be done with it, and its operations. */
export function AccountPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const { workspaceId, accountId } = route.useParams();
  const account = useAccount(workspaceId, accountId);
  const [opened, setOpened] = useState<'name' | 'opening'>();
  const { outcome, tell } = useOutcome();
  const headingId = useId();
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
    <Page
      title={name}
      action={
        <div className="flex flex-wrap gap-2">
          {acceptsOperations(account) && (
            <AddOperation workspaceId={workspaceId} accountId={accountId} tell={tell} />
          )}
          <AccountActions
            key={String(isArchived)}
            workspaceId={workspaceId}
            account={account}
            onRename={() => {
              setOpened('name');
            }}
            onCorrectOpening={() => {
              setOpened('opening');
            }}
            onMoved={(moved) => {
              tell(
                moved.archivedAt === null
                  ? t('accounts.hasBeenUnarchived', { name: moved.name })
                  : t('accounts.hasBeenArchived', { name: moved.name }),
              );
            }}
          />
        </div>
      }
    >
      {isArchived && <p>{t('accounts.isArchived')}</p>}
      <Card>
        <dl className="p-6">
          <div>
            <dt className="text-sm text-muted-foreground">{t('accounts.balanceToday')}</dt>
            <dd className="text-4xl font-semibold tracking-tight wrap-anywhere tabular-nums">
              {formatMoney(balance, language)}
            </dd>
          </div>
          <div className="mt-2">
            <dt className="sr-only">{t('accounts.kindLabel')}</dt>
            <dd className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
                {t(`accounts.kind.${kind}`)}
              </span>
              {kind === 'INVESTMENT' && (
                <span className="block first-letter:uppercase">
                  {t('accounts.netContributions')}
                </span>
              )}
            </dd>
          </div>
          <div className="mt-6 flex flex-wrap justify-between gap-x-4 border-t border-border pt-4 text-sm">
            <dt className="text-muted-foreground">
              {t('accounts.openingOn', { date: formatDate(opening.date, language) })}
            </dt>
            <dd className="font-medium tabular-nums">{formatMoney(opening.balance, language)}</dd>
          </div>
        </dl>
      </Card>
      <section aria-labelledby={headingId} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id={headingId} className="font-semibold">
            {t('operations.title')}
          </h2>
          <Link
            to="/workspaces/$workspaceId/operations"
            params={{ workspaceId }}
            search={{ accountId }}
            className="text-sm"
          >
            {t('operations.searchAndFilter')}
          </Link>
        </div>
        <OperationResults
          workspaceId={workspaceId}
          search={{ accountId }}
          dayHeading="h3"
          empty={t('operations.noneFound')}
          tell={tell}
        />
      </section>
      {opened === 'name' && <RenameAccountDialog {...dialogFor('accounts.changed')} />}
      {opened === 'opening' && <CorrectOpeningDialog {...dialogFor('accounts.openingChanged')} />}
      {outcome}
    </Page>
  );
}

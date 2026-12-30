import { SEARCH_MAX_LENGTH } from '@portolens/contracts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { SlidersHorizontalIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';
import { Button } from '../../ui/button';
import { SearchInput } from '../../ui/search-input';
import { useOutcome } from '../../ui/use-outcome';
import { accountsQuery } from '../accounts/accounts-query';
import { categoriesQuery } from '../categories/categories-query';
import { useToday } from '../workspace/use-today';
import { AddOperation } from './add-operation';
import { countFilters } from './operation-filters';
import { OperationFiltersPanel } from './operation-filters-panel';
import { OperationResults } from './operation-results';
import { useSettled } from './use-settled';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/operations');

/** Every operation of the workspace, the most recent first (ADR 0048). */
export function OperationsPage() {
  const { t } = useTranslation();
  const { workspaceId } = route.useParams();
  const filters = route.useSearch();
  const navigate = route.useNavigate();
  const today = useToday();
  const { data: accounts } = useSuspenseQuery(accountsQuery(workspaceId));
  const { data: categories } = useSuspenseQuery(categoriesQuery(workspaceId));
  const [typed, setTyped] = useState('');
  const search = useSettled(typed.trim()) || undefined;
  const [areFiltersShown, setAreFiltersShown] = useState(false);
  const panelId = useId();
  const { outcome, tell } = useOutcome();
  const count = countFilters(filters);

  return (
    <Page
      title={t('operations.title')}
      action={<AddOperation workspaceId={workspaceId} accountId={filters.accountId} tell={tell} />}
    >
      <div className="space-y-3">
        <div className="flex gap-2">
          <SearchInput
            label={t('operations.search')}
            maxLength={SEARCH_MAX_LENGTH}
            value={typed}
            onChange={setTyped}
          />
          <div className="shrink-0">
            <Button
              aria-expanded={areFiltersShown}
              aria-controls={panelId}
              onClick={() => {
                setAreFiltersShown(!areFiltersShown);
              }}
            >
              <SlidersHorizontalIcon aria-hidden className="size-4" />
              {count === 0
                ? t('operations.filters')
                : t('operations.filtersInUse', { number: count })}
            </Button>
          </div>
        </div>
        {areFiltersShown && (
          <OperationFiltersPanel
            id={panelId}
            accounts={accounts.items}
            categories={categories.items}
            today={today}
            filters={filters}
            onChange={(changed) => {
              void navigate({ search: changed });
            }}
          />
        )}
      </div>
      <OperationResults
        workspaceId={workspaceId}
        search={{ ...filters, search }}
        dayHeading="h2"
        empty={
          count > 0 || search !== undefined ? (
            t('operations.noneFound')
          ) : (
            // An account always has its opening: without an operation, there is no account.
            <>
              {t('operations.empty')}{' '}
              <Link to="/workspaces/$workspaceId/accounts" params={{ workspaceId }}>
                {t('operations.toAccounts')}
              </Link>
            </>
          )
        }
        tell={tell}
      />
      {outcome}
    </Page>
  );
}

import { SEARCH_MAX_LENGTH, type TransactionResponse } from '@portolens/contracts';
import { keepPreviousData, useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { PlusIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { formatMovement } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { Alert } from '../../ui/alert';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { SearchInput } from '../../ui/search-input';
import { useOutcome } from '../../ui/use-outcome';
import { accountsQuery } from '../accounts/accounts-query';
import { categoriesQuery } from '../categories/categories-query';
import { separateArchived } from '../workspace/separate-archived';
import { useToday } from '../workspace/use-today';
import { ChangeOperationDialog } from './change-operation-dialog';
import { NewOperationDialog } from './new-operation-dialog';
import { countFilters } from './operation-filters';
import { OperationFiltersPanel } from './operation-filters-panel';
import { type ListedTransaction, OperationList } from './operation-list';
import { operationsQuery } from './operations-query';
import { useSettled } from './use-settled';
import { VoidOperationDialog } from './void-operation-dialog';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/operations');

/** Every operation of the workspace, the most recent first (ADR 0048). */
export function OperationsPage() {
  const { t } = useTranslation();
  const language = useLanguage();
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
  const list = useRef<HTMLDivElement>(null);
  const { data, error, isPlaceholderData, ...query } = useInfiniteQuery({
    ...operationsQuery(workspaceId, { ...filters, search }),
    // The former list stays while the next one comes: the page would jump at each letter.
    placeholderData: keepPreviousData,
  });

  const names = useMemo(
    () => new Map([...accounts.items, ...categories.items].map(({ id, name }) => [id, name])),
    [accounts, categories],
  );
  // Once each: an operation that someone moves to an older day may be on two pages.
  const operations = useMemo(
    () => [
      ...new Map(
        data?.pages.flatMap(({ items }) => items).map((operation) => [operation.id, operation]),
      ).values(),
    ],
    [data],
  );

  /** How many operations there were when more were asked for. */
  const shownBefore = useRef<number>(undefined);
  // On the last page, the button leaves with the focus: the first new operation takes it.
  useEffect(() => {
    if (shownBefore.current !== undefined && operations.length > shownBefore.current) {
      if (document.activeElement === document.body) {
        list.current?.querySelectorAll('li')[shownBefore.current]?.focus({ preventScroll: true });
      }
      shownBefore.current = undefined;
    }
  }, [operations]);

  const count = countFilters(filters);

  const [isAdding, setIsAdding] = useState(false);
  const [isSeries, setIsSeries] = useState(false);
  const [lastAccountId, setLastAccountId] = useState<string>();
  const [changing, setChanging] = useState<ListedTransaction>();
  const [voiding, setVoiding] = useState<ListedTransaction>();
  const { outcome, tell } = useOutcome();
  // An investment account has transfers only (ADR 0007).
  const openAccounts = separateArchived(accounts.items).current.filter(
    ({ kind }) => kind !== 'INVESTMENT',
  );
  const startAccount =
    openAccounts.find(({ id }) => id === filters.accountId) ??
    openAccounts.find(({ id }) => id === lastAccountId) ??
    openAccounts[0];
  const addedText = ({ label, amount }: Pick<TransactionResponse, 'label' | 'amount'>) =>
    t('operation.added', { label, amount: formatMovement(amount, language) });

  return (
    <Page
      title={t('operations.title')}
      action={
        startAccount !== undefined && (
          <Button
            variant="primary"
            onClick={() => {
              setIsAdding(true);
            }}
          >
            <PlusIcon aria-hidden className="size-4" />
            {t('operation.add')}
          </Button>
        )
      }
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
      {data !== undefined && (
        <div
          ref={list}
          aria-busy={isPlaceholderData}
          className={`transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`}
        >
          <Card>
            {operations.length > 0 ? (
              <OperationList
                operations={operations}
                today={today}
                names={names}
                isAccountShown={filters.accountId === undefined}
                onChange={setChanging}
                onVoid={setVoiding}
              />
            ) : (
              <p className="p-4 text-muted-foreground">
                {count > 0 || search !== undefined ? (
                  t('operations.noneFound')
                ) : (
                  // An account always has its opening: without an operation, there is no account.
                  <>
                    {t('operations.empty')}{' '}
                    <Link to="/workspaces/$workspaceId/accounts" params={{ workspaceId }}>
                      {t('operations.toAccounts')}
                    </Link>
                  </>
                )}
              </p>
            )}
          </Card>
        </div>
      )}
      {error !== null && (
        <>
          <Alert>{errorMessage(error, t)}</Alert>
          {data === undefined && (
            <Button
              isPending={query.isFetching}
              onClick={() => {
                void query.refetch();
              }}
            >
              {t('page.retry')}
            </Button>
          )}
        </>
      )}
      {query.hasNextPage && (
        <div className="flex justify-center">
          <Button
            isPending={query.isFetchingNextPage}
            onClick={() => {
              if (!isPlaceholderData && !query.isFetchingNextPage) {
                shownBefore.current = operations.length;
                void query.fetchNextPage();
              }
            }}
          >
            {t('operations.showMore')}
          </Button>
        </div>
      )}
      {isAdding && startAccount !== undefined && (
        <NewOperationDialog
          workspaceId={workspaceId}
          accounts={openAccounts}
          categories={categories.items}
          names={names}
          today={today}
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
      {changing !== undefined && (
        <ChangeOperationDialog
          workspaceId={workspaceId}
          operation={changing}
          accounts={openAccounts}
          categories={categories.items}
          names={names}
          today={today}
          onClose={() => {
            setChanging(undefined);
          }}
          onSaved={({ label }) => {
            setChanging(undefined);
            tell(t('operation.changed', { label }));
          }}
        />
      )}
      {voiding !== undefined && (
        <VoidOperationDialog
          workspaceId={workspaceId}
          operation={voiding}
          onClose={() => {
            setVoiding(undefined);
          }}
          onVoided={(label) => {
            // The user may have left this question before the answer, and be reading another one.
            setVoiding((asked) => (asked === voiding ? undefined : asked));
            tell(t('operation.hasBeenVoided', { label }));
          }}
        />
      )}
      {outcome}
    </Page>
  );
}

import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { Alert } from '../../ui/alert';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { useToday } from '../workspace/use-today';
import { ChangeOperationDialog } from './change-operation-dialog';
import { type ListedTransaction, OperationList, type OperationListProps } from './operation-list';
import { type OperationSearch, operationsQuery } from './operations-query';
import { useOperationChoices } from './use-operation-choices';
import { VoidOperationDialog } from './void-operation-dialog';

interface OperationResultsProps extends Pick<OperationListProps, 'dayHeading'> {
  readonly workspaceId: string;
  readonly search: OperationSearch;
  /** What is said when there is no operation. */
  readonly empty: ReactNode;
  /** Says what was changed. */
  readonly tell: (text: string) => void;
}

/** The operations that a search finds, page by page, with what can be done with each of them (ADR 0048). */
export function OperationResults({
  workspaceId,
  search,
  dayHeading,
  empty,
  tell,
}: OperationResultsProps) {
  const { t } = useTranslation();
  const today = useToday();
  const choices = useOperationChoices(workspaceId);
  const [changing, setChanging] = useState<ListedTransaction>();
  const [voiding, setVoiding] = useState<ListedTransaction>();
  const list = useRef<HTMLDivElement>(null);
  const { data, error, isPlaceholderData, ...query } = useInfiniteQuery({
    ...operationsQuery(workspaceId, search),
    // The former list stays while the next one comes: the page would jump at each letter.
    placeholderData: keepPreviousData,
  });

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

  return (
    <>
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
                names={choices.names}
                dayHeading={dayHeading}
                isAccountShown={search.accountId === undefined}
                onChange={setChanging}
                onVoid={setVoiding}
              />
            ) : (
              <p className="p-4 text-muted-foreground">{empty}</p>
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
      {changing !== undefined && (
        <ChangeOperationDialog
          {...choices}
          workspaceId={workspaceId}
          operation={changing}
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
    </>
  );
}

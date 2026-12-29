import { CATEGORY_KINDS, type CategoryResponse } from '@portolens/contracts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';
import { Archived } from '../../ui/archived';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { useOutcome } from '../../ui/use-outcome';
import { separateArchived } from '../workspace/separate-archived';
import { categoriesQuery } from './categories-query';
import { CategoryDialog } from './category-dialog';
import { CategoryRow } from './category-row';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/categories');

/** Expenses first: there are more of them, and they are looked for more often. */
const KINDS = CATEGORY_KINDS.toReversed();

export function CategoriesPage() {
  const { t } = useTranslation();
  const { workspaceId } = route.useParams();
  const { data } = useSuspenseQuery(categoriesQuery(workspaceId));
  const { current, archived } = separateArchived(data.items);
  /** What the dialog is open for: the category with this identifier or, without one, a new category. */
  const [opened, setOpened] = useState<{ readonly id?: string }>();
  const { outcome, tell } = useOutcome();

  const close = () => {
    setOpened(undefined);
  };
  const rowOf = (category: CategoryResponse) => (
    <CategoryRow
      key={category.id}
      workspaceId={workspaceId}
      category={category}
      onChange={() => {
        setOpened({ id: category.id });
      }}
      onMoved={({ name, archivedAt }) => {
        tell(
          archivedAt === null
            ? t('categories.hasBeenUnarchived', { name })
            : t('categories.hasBeenArchived', { name }),
        );
      }}
    />
  );

  return (
    <Page
      title={t('categories.title')}
      action={
        <Button
          variant="primary"
          onClick={() => {
            setOpened({});
          }}
        >
          <PlusIcon aria-hidden className="size-4" />
          {t('categories.add')}
        </Button>
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {KINDS.map((kind) => {
          const categories = current.filter((category) => category.kind === kind);
          return (
            <Card key={kind} title={t(`categories.kind.${kind}`)}>
              {categories.length === 0 ? (
                <p className="px-4 py-3 text-muted-foreground">{t('categories.empty')}</p>
              ) : (
                <ul className="divide-y divide-border">{categories.map(rowOf)}</ul>
              )}
            </Card>
          );
        })}
      </div>
      {archived.length > 0 && (
        <Archived label={t('categories.archived', { number: archived.length })}>
          <ul className="divide-y divide-border">{archived.map(rowOf)}</ul>
        </Archived>
      )}
      {opened !== undefined && (
        <CategoryDialog
          workspaceId={workspaceId}
          category={data.items.find(({ id }) => id === opened.id)}
          onClose={close}
          onSaved={({ name }) => {
            close();
            tell(t(opened.id === undefined ? 'categories.added' : 'categories.changed', { name }));
          }}
        />
      )}
      {outcome}
    </Page>
  );
}

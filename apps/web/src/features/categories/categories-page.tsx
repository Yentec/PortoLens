import { CATEGORY_KINDS } from '@portolens/contracts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';
import { Archived } from '../../ui/archived';
import { separateArchived } from '../workspace/separate-archived';
import { categoriesQuery } from './categories-query';

const route = getRouteApi('/signed-in/workspaces/$workspaceId/categories');

/** Expenses first: there are more of them, and they are looked for more often. */
const KINDS = CATEGORY_KINDS.toReversed();

export function CategoriesPage() {
  const { t } = useTranslation();
  const { workspaceId } = route.useParams();
  const { data } = useSuspenseQuery(categoriesQuery(workspaceId));
  const { current, archived } = separateArchived(data.items);

  return (
    <Page title={t('categories.title')}>
      {KINDS.map((kind) => {
        const categories = current.filter((category) => category.kind === kind);
        return (
          <section key={kind}>
            <h2 className="border-b border-line py-2 font-semibold">
              {t(`categories.kind.${kind}`)}
            </h2>
            {categories.length === 0 ? (
              <p className="py-3 text-muted">{t('categories.empty')}</p>
            ) : (
              <ul>
                {categories.map(({ id, name }) => (
                  <li key={id} className="border-b border-line py-3 wrap-anywhere">
                    {name}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {archived.length > 0 && (
        <Archived label={t('categories.archived', { number: archived.length })}>
          <ul>
            {archived.map(({ id, name, kind }) => (
              <li key={id} className="border-b border-line py-3">
                <span className="wrap-anywhere">{name}</span>
                <span className="block text-sm text-muted">{t(`categories.kind.${kind}`)}</span>
              </li>
            ))}
          </ul>
        </Archived>
      )}
    </Page>
  );
}

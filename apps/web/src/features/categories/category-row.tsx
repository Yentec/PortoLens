import { type CategoryResponse, categoryResponseSchema } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { useApiPost } from '../../api/use-api-post';
import { Alert } from '../../ui/alert';
import { Button } from '../../ui/button';

interface CategoryRowProps {
  readonly workspaceId: string;
  readonly category: CategoryResponse;
  readonly onChange: () => void;
  /** Once archived or restored: the category has gone to the other list, and this line with it. */
  readonly onMoved: (moved: CategoryResponse) => void;
}

/** A category in its list, with what can be done with it. */
export function CategoryRow({ workspaceId, category, onChange, onMoved }: CategoryRowProps) {
  const { t } = useTranslation();
  const { id, name, kind, archivedAt, version } = category;
  const isArchived = archivedAt !== null;
  const command = useApiPost(
    categoryResponseSchema,
    `/api/v1/workspaces/${workspaceId}/categories/${id}/${isArchived ? 'unarchive' : 'archive'}`,
    version,
  );
  const commandLabel = isArchived ? t('categories.unarchive') : t('categories.archive');

  return (
    <li className="border-b border-border py-1">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="me-auto py-2 wrap-anywhere">
          {name}
          {isArchived && (
            <span className="block text-sm text-muted-foreground">
              {t(`categories.kind.${kind}`)}
            </span>
          )}
        </span>
        <Button
          variant="ghost"
          aria-label={t('form.namedAction', { action: t('form.change'), name })}
          onClick={onChange}
        >
          {t('form.change')}
        </Button>
        <Button
          variant="ghost"
          aria-label={t('form.namedAction', { action: commandLabel, name })}
          isPending={command.isPending}
          onClick={() => {
            // Not the callbacks of `mutate`: they are not called once this line has gone.
            command.mutateAsync({}).then(onMoved, () => undefined);
          }}
        >
          {commandLabel}
        </Button>
      </div>
      {command.isError && <Alert>{errorMessage(command.error, t)}</Alert>}
    </li>
  );
}

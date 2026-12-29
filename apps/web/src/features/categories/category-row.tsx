import { type CategoryResponse, categoryResponseSchema } from '@portolens/contracts';
import { ArchiveIcon, ArchiveRestoreIcon, PencilIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { useApiPost } from '../../api/use-api-post';
import { ActionMenu } from '../../ui/action-menu';
import { Alert } from '../../ui/alert';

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

  return (
    <li className="py-1 ps-4 pe-2">
      <div className="flex items-center gap-2">
        <span className="me-auto py-2 wrap-anywhere">
          {name}
          {isArchived && (
            <span className="block text-sm text-muted-foreground">
              {t(`categories.kind.${kind}`)}
            </span>
          )}
        </span>
        <ActionMenu
          label={t('form.actionsFor', { name })}
          isInList
          isPending={command.isPending}
          actions={[
            { label: t('form.change'), Icon: PencilIcon, onChoose: onChange },
            {
              label: isArchived ? t('categories.unarchive') : t('categories.archive'),
              Icon: isArchived ? ArchiveRestoreIcon : ArchiveIcon,
              onChoose: () => {
                // Not the callbacks of `mutate`: they are not called once this line has gone.
                command.mutateAsync({}).then(onMoved, () => undefined);
              },
            },
          ]}
        />
      </div>
      {command.isError && (
        <div className="pe-2 pb-2">
          <Alert>{errorMessage(command.error, t)}</Alert>
        </div>
      )}
    </li>
  );
}

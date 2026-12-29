import {
  CATEGORY_KINDS,
  type CategoryKind,
  categoryRequestSchema,
  type CategoryResponse,
  categoryResponseSchema,
  NAME_LENGTH,
} from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { SelectField } from '../../forms/select-field';
import { TextField } from '../../forms/text-field';
import { Dialog } from '../../ui/dialog';

interface CategoryDialogProps {
  readonly workspaceId: string;
  /**
   * The category to change, as it is now: a change that arrives while the dialog is open does not touch the
   * fields. Without it, the dialog creates one.
   */
  readonly category?: CategoryResponse | undefined;
  readonly onClose: () => void;
  readonly onSaved: (saved: CategoryResponse) => void;
}

/** Creates a category, or changes its name and its kind (ADR 0040). */
export function CategoryDialog({ workspaceId, category, onClose, onSaved }: CategoryDialogProps) {
  const { t } = useTranslation();
  const path = `/api/v1/workspaces/${workspaceId}/categories` as const;

  return (
    <Dialog title={category ? t('categories.change') : t('categories.add')} onClose={onClose}>
      <ApiForm
        request={categoryRequestSchema}
        answer={categoryResponseSchema}
        {...(category
          ? {
              path: `${path}/${category.id}`,
              version: category.version,
              currentState: t('categories.currentState', {
                name: category.name,
                kind: t(`categories.kind.${category.kind}`),
              }),
            }
          : { path })}
        submitLabel={t('form.save')}
        onCancel={onClose}
        onSuccess={onSaved}
      >
        <TextField
          name="name"
          autoComplete="off"
          defaultValue={category?.name}
          label={t('categories.name')}
          expected={t('categories.nameExpected', NAME_LENGTH)}
        />
        <SelectField
          name="kind"
          options={CATEGORY_KINDS}
          labelOf={(kind) => t(`categories.kind.${kind as CategoryKind}`)}
          defaultValue={category?.kind ?? 'EXPENSE'}
          label={t('categories.kindLabel')}
          expected={t('categories.kindExpected')}
        />
      </ApiForm>
    </Dialog>
  );
}

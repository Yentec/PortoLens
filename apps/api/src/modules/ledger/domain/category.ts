/** The kind carries the budget meaning of a category, not the sign of its amounts (ADR 0006). */
export type CategoryKind = 'INCOME' | 'EXPENSE';

/** Immutable: a change gives a new object, and both are the snapshots of its audit event (ADR 0040). */
export interface Category {
  readonly id: string;
  /** K1: unique in the workspace, whatever its case, archived categories included. */
  readonly name: string;
  readonly kind: CategoryKind;
  /** An archived category is no longer offered for new operations. */
  readonly archivedAt: Date | null;
  readonly version: number;
}

export function newCategory({ id, name, kind }: Pick<Category, 'id' | 'name' | 'kind'>): Category {
  return { id, name, kind, archivedAt: null, version: 1 };
}

export function changeCategory(
  category: Category,
  { name, kind }: Pick<Category, 'name' | 'kind'>,
): Category {
  return { ...category, name, kind, version: category.version + 1 };
}

export function archiveCategory(category: Category, archivedAt: Date): Category {
  return { ...category, archivedAt, version: category.version + 1 };
}

export function unarchiveCategory(category: Category): Category {
  return { ...category, archivedAt: null, version: category.version + 1 };
}

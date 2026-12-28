/** The kind carries the budget meaning of a category, not the sign of its amounts (ADR 0006). */
export type CategoryKind = 'INCOME' | 'EXPENSE';

export interface Category {
  readonly id: string;
  /** Unique in the workspace, whatever the case. */
  readonly name: string;
  readonly kind: CategoryKind;
}

/**
 * The categories of the workspace of the request, never those of another one (ADR 0009). Queried
 * inside a unit of work. Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class CategoryRepository {
  abstract create(category: Category): Promise<void>;
}

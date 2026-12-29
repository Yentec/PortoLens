import type { Category } from '../domain/category.js';

/** The category that has a name already. */
export interface NameHolder {
  readonly id: string;
  readonly isArchived: boolean;
}

/**
 * The categories of the workspace of the request, never those of another one (ADR 0009). Queried
 * inside a unit of work. Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class CategoryRepository {
  /** All of them, archived ones included, in the order of their names. */
  abstract findAll(): Promise<Category[]>;

  /** The category with this name, whatever its case, archived or not (K1). */
  abstract findNameHolder(name: string): Promise<NameHolder | undefined>;

  /**
   * @throws CategoryNameTakenError when a simultaneous request has just taken the name: look for its
   * holder first, which also tells whether it is archived.
   */
  abstract create(category: Category): Promise<void>;
}

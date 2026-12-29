import type { CategoryRepository } from './category.repository.js';
import {
  ArchivedCategoryNameTakenError,
  CategoryNameTakenError,
} from './category-name-taken.error.js';

/**
 * K1, before a category is written. `categoryId` is the one that wants the name: it may have it
 * already, in another case.
 *
 * @throws CategoryNameTakenError, ArchivedCategoryNameTakenError
 */
export async function expectCategoryNameFree(
  categories: CategoryRepository,
  name: string,
  categoryId?: string,
): Promise<void> {
  const holder = await categories.findNameHolder(name);
  if (holder !== undefined && holder.id !== categoryId) {
    throw holder.isArchived ? new ArchivedCategoryNameTakenError() : new CategoryNameTakenError();
  }
}

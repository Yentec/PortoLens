import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { expectVersion } from '../../platform/application/concurrent-modification.error.js';
import { type Category, changeCategory } from '../domain/category.js';
import { CategoryRepository } from './category.repository.js';
import { CategoryKindLockedError } from './category-kind-locked.error.js';
import { expectCategoryNameFree } from './expect-category-name-free.js';

export interface CategoryChange extends Pick<Category, 'id' | 'name' | 'kind'> {
  /** The one that the client read. */
  readonly version: number;
}

/** Changes the name and the kind of a category, archived or not (ADR 0040). */
@Injectable()
export class ChangeCategory {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly audit: AuditLog,
  ) {}

  /**
   * @throws NotFoundError, ConcurrentModificationError
   * @throws CategoryNameTakenError, ArchivedCategoryNameTakenError (K1)
   * @throws CategoryKindLockedError (K2)
   */
  async execute({ id, name, kind, version }: CategoryChange): Promise<Category> {
    const category = await this.categories.load(id);
    if (category.name === name && category.kind === kind) {
      return category;
    }
    expectVersion(category, version);
    if (category.name !== name) {
      await expectCategoryNameFree(this.categories, name, id);
    }
    if (category.kind !== kind && (await this.categories.isUsed(id))) {
      throw new CategoryKindLockedError();
    }

    const changed = changeCategory(category, { name, kind });
    await this.categories.save(changed);
    await this.audit.record({
      action: 'category.updated',
      entityId: id,
      before: category,
      after: changed,
    });
    return changed;
  }
}

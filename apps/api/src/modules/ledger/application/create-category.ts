import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { type Category, newCategory } from '../domain/category.js';
import { CategoryRepository } from './category.repository.js';
import {
  ArchivedCategoryNameTakenError,
  CategoryNameTakenError,
} from './category-name-taken.error.js';

@Injectable()
export class CreateCategory {
  constructor(
    private readonly ids: IdGenerator,
    private readonly categories: CategoryRepository,
    private readonly audit: AuditLog,
  ) {}

  /** @throws CategoryNameTakenError, ArchivedCategoryNameTakenError (K1) */
  async execute({ name, kind }: Pick<Category, 'name' | 'kind'>): Promise<Category> {
    const holder = await this.categories.findNameHolder(name);
    if (holder !== undefined) {
      throw holder.isArchived ? new ArchivedCategoryNameTakenError() : new CategoryNameTakenError();
    }

    const category = newCategory({ id: this.ids.next(), name, kind });
    await this.categories.create(category);
    await this.audit.record({
      action: 'category.created',
      entityId: category.id,
      after: category,
    });
    return category;
  }
}

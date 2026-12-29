import { Injectable } from '@nestjs/common';
import type { Language } from '@portolens/contracts';

import { AuditLog } from '../../platform/application/audit-log.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { type CategoryKind, newCategory } from '../domain/category.js';
import { CategoryRepository } from './category.repository.js';

/** A language without its names does not compile. */
const NAMES: Readonly<Record<Language, Readonly<Record<CategoryKind, string>>>> = {
  en: { INCOME: 'Income', EXPENSE: 'Expenses' },
  fr: { INCOME: 'Revenus', EXPENSE: 'Dépenses' },
};

const KINDS = ['INCOME', 'EXPENSE'] as const satisfies readonly CategoryKind[];

/**
 * The categories that a new workspace starts with, one per kind, for the creation of a workspace
 * (ADR 0035). They are ordinary categories afterwards: never translated again (ADR 0006).
 */
@Injectable()
export class DefaultCategories {
  constructor(
    private readonly ids: IdGenerator,
    private readonly categories: CategoryRepository,
    private readonly audit: AuditLog,
  ) {}

  /** Joins the unit of work of its caller: saved with the workspace, or not at all. */
  async create(language: Language): Promise<void> {
    for (const kind of KINDS) {
      const category = newCategory({ id: this.ids.next(), name: NAMES[language][kind], kind });
      await this.categories.create(category);
      await this.audit.record({
        action: 'category.created',
        entityId: category.id,
        after: category,
      });
    }
  }
}

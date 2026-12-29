import { Injectable } from '@nestjs/common';

import { type AuditAction, AuditLog } from '../../platform/application/audit-log.js';
import { Clock } from '../../platform/application/clock.js';
import { expectVersion } from '../../platform/application/concurrent-modification.error.js';
import { archiveCategory, type Category, unarchiveCategory } from '../domain/category.js';
import { CategoryRepository } from './category.repository.js';

/** What the client wants to archive or restore, at the version that it read. */
export type CategoryVersion = Pick<Category, 'id' | 'version'>;

/** Archives a category, used or not, and restores it (ADR 0006, 0040). */
@Injectable()
export class ArchiveCategory {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly clock: Clock,
    private readonly audit: AuditLog,
  ) {}

  /** @throws NotFoundError, ConcurrentModificationError */
  async archive({ id, version }: CategoryVersion): Promise<Category> {
    const category = await this.categories.load(id);
    if (category.archivedAt !== null) {
      return category;
    }
    expectVersion(category, version);
    return this.save('category.archived', category, archiveCategory(category, this.clock.now()));
  }

  /** Its name is still free: an archived category keeps it (K1). The errors are those of `archive`. */
  async unarchive({ id, version }: CategoryVersion): Promise<Category> {
    const category = await this.categories.load(id);
    if (category.archivedAt === null) {
      return category;
    }
    expectVersion(category, version);
    return this.save('category.unarchived', category, unarchiveCategory(category));
  }

  private async save(action: AuditAction, before: Category, after: Category): Promise<Category> {
    await this.categories.save(after);
    await this.audit.record({ action, entityId: after.id, before, after });
    return after;
  }
}

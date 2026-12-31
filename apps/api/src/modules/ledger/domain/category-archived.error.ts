import { DomainError } from '@portolens/primitives';

/** K3: an archived category is no longer offered. Restoring it comes first (ADR 0006, 0045). */
export class CategoryArchivedError extends DomainError<'CATEGORY_ARCHIVED'> {
  constructor() {
    super('CATEGORY_ARCHIVED', 'A line cannot be put in an archived category.');
  }
}

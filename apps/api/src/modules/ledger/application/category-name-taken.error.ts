import { ConflictError } from '../../platform/application/conflict.error.js';

/** K1: another category of the workspace has this name, whatever its case (ADR 0040). */
export class CategoryNameTakenError extends ConflictError<'CATEGORY_NAME_TAKEN'> {
  constructor() {
    super('CATEGORY_NAME_TAKEN', 'Another category has this name.');
  }
}

/** The same, when it is an archived one: the user may not see it, and can restore it instead. */
export class ArchivedCategoryNameTakenError extends ConflictError<'ARCHIVED_CATEGORY_NAME_TAKEN'> {
  constructor() {
    super('ARCHIVED_CATEGORY_NAME_TAKEN', 'An archived category has this name.');
  }
}

import { DomainError } from '@portolens/primitives';

/** K2: a line uses the category, whose kind gives this line its meaning (ADR 0006, 0040). */
export class CategoryKindLockedError extends DomainError<'CATEGORY_KIND_LOCKED'> {
  constructor() {
    super('CATEGORY_KIND_LOCKED', 'The kind of a category in use cannot change.');
  }
}

import { DomainError } from '@portolens/primitives';

/**
 * A4: the operation would change a balance that the user has declared. They correct the opening of the
 * account first (ADR 0045).
 */
export class DateBeforeOpeningError extends DomainError<'DATE_BEFORE_OPENING'> {
  constructor() {
    super('DATE_BEFORE_OPENING', 'The operation is older than the opening of its account.');
  }
}

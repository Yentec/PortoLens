import { DomainError } from '@portolens/primitives';

/** A5: the balance of an archived account no longer changes. Restoring it comes first (ADR 0041). */
export class AccountArchivedError extends DomainError<'ACCOUNT_ARCHIVED'> {
  constructor() {
    super('ACCOUNT_ARCHIVED', 'The balance of an archived account cannot change.');
  }
}

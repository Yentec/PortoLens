import { DomainError } from '@portolens/primitives';

/** A4: an entry would precede the opening of its account, and so be in no balance (ADR 0041). */
export class OpeningAfterFirstEntryError extends DomainError<'OPENING_AFTER_FIRST_ENTRY'> {
  constructor() {
    super('OPENING_AFTER_FIRST_ENTRY', 'The account has an entry before this opening date.');
  }
}

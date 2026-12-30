import { DomainError } from '@portolens/primitives';

/** O4: an account always has its starting balance. A wrong one is corrected instead (ADR 0037, 0041). */
export class OpeningNotVoidableError extends DomainError<'OPENING_NOT_VOIDABLE'> {
  constructor() {
    super('OPENING_NOT_VOIDABLE', 'The opening of an account cannot be voided.');
  }
}

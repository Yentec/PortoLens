import { DomainError } from '@portolens/primitives';

/** M1: an entry or a line that moves nothing. Only an opening may be zero (ADR 0004). */
export class AmountZeroError extends DomainError<'AMOUNT_ZERO'> {
  constructor() {
    super('AMOUNT_ZERO', 'The amount of an entry or a line cannot be zero.');
  }
}

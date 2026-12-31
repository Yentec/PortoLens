import { DomainError } from '@portolens/primitives';

/** O2: the lines of a transaction say where its whole amount goes, no more and no less (ADR 0004). */
export class LinesNotBalancedError extends DomainError<'LINES_NOT_BALANCED'> {
  constructor() {
    super('LINES_NOT_BALANCED', 'The lines do not add up to the amount of the transaction.');
  }
}

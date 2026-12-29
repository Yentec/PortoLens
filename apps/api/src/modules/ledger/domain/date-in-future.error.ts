import { type CalendarDate, DomainError } from '@portolens/primitives';

/** O6: what is planned is not in the ledger yet (ADR 0005). */
export class DateInFutureError extends DomainError<'DATE_IN_FUTURE'> {
  constructor() {
    super('DATE_IN_FUTURE', 'An operation cannot be dated after today.');
  }
}

/**
 * @param today in the time zone of the workspace.
 * @throws DateInFutureError (O6)
 */
export function expectNotInFuture(date: CalendarDate, today: CalendarDate): void {
  if (date.isAfter(today)) {
    throw new DateInFutureError();
  }
}

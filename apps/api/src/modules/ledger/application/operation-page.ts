import type { CalendarDate } from '@portolens/primitives';

import type { Operation } from '../domain/operation.js';

/** Which operations a list has. A filter that is not given keeps them all. */
export interface OperationFilter {
  readonly accountId: string | undefined;
  /** The operations with at least one line in this category. */
  readonly categoryId: string | undefined;
  /** The first day of the list, included. */
  readonly from: CalendarDate | undefined;
  /** The last one, included too. */
  readonly to: CalendarDate | undefined;
  /** Shows the voided operations among the others. */
  readonly withVoided: boolean;
}

/**
 * The place of an operation in every list, the most recent first: by day, then the opening of an account
 * below the operations of its day, then by identifier, which tells two of them apart (ADR 0046).
 */
export interface OperationPosition {
  readonly date: CalendarDate;
  readonly isOpening: boolean;
  readonly id: string;
}

export interface OperationPage {
  readonly operations: readonly Operation[];
  /** The place of the last operation of the page, undefined when nothing follows it. */
  readonly end: OperationPosition | undefined;
}

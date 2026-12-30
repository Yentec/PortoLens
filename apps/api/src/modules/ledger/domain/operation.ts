import type { CalendarDate, Money } from '@portolens/primitives';

import type { Transaction } from './transaction.js';

/** The opening of an account, as one of its operations: it is corrected through its account (ADR 0041). */
export interface OpeningOperation {
  readonly id: string;
  readonly type: 'OPENING';
  readonly accountId: string;
  readonly date: CalendarDate;
  readonly amount: Money;
}

/** What a list of operations is made of: `type` tells the shape. */
export type Operation = OpeningOperation | Transaction;

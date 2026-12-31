import { DomainError } from '@portolens/primitives';

/** A3: the balance of an investment account is what was paid in: only transfers move it (ADR 0007). */
export class TransactionOnInvestmentAccountError extends DomainError<'TRANSACTION_ON_INVESTMENT_ACCOUNT'> {
  constructor() {
    super('TRANSACTION_ON_INVESTMENT_ACCOUNT', 'An investment account accepts no transaction.');
  }
}

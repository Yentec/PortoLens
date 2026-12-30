import type { AccountKind } from '../domain/account.js';
import type { Operation } from '../domain/operation.js';
import type { Transaction } from '../domain/transaction.js';

/**
 * The operations of the workspace of the request, never those of another one (ADR 0009). Queried inside a
 * unit of work. Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class OperationRepository {
  /** @throws NotFoundError */
  abstract find(id: string): Promise<Operation>;

  /**
   * The operation to change, held until the end of the transaction of the database: another change of it waits.
   *
   * @throws NotFoundError
   */
  abstract load(id: string): Promise<Operation>;

  /** The same. @throws NotFoundError when it is an operation of another type, too. */
  abstract loadTransaction(id: string): Promise<Transaction>;

  /** @param accountKind the one of its account, which the entry copies (ADR 0010). */
  abstract createTransaction(transaction: Transaction, accountKind: AccountKind): Promise<void>;

  /** Saves the change of a transaction that was loaded, lines included. */
  abstract saveTransaction(transaction: Transaction, accountKind: AccountKind): Promise<void>;

  /** Saves the voiding of a transaction that was loaded, and nothing else, with the user who asked for it. */
  abstract saveVoiding(transaction: Transaction): Promise<void>;
}

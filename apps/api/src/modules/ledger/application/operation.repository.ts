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

  /** @param accountKind the one of its account, which the entry copies (ADR 0010). */
  abstract createTransaction(transaction: Transaction, accountKind: AccountKind): Promise<void>;
}

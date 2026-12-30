import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { type Line, newTransaction, type Transaction } from '../domain/transaction.js';
import { AccountRepository } from './account.repository.js';
import { CategoryRepository } from './category.repository.js';
import { OperationRepository } from './operation.repository.js';
import { WorkspaceCalendar } from './workspace-calendar.js';

/** What the client gives of a transaction: the identifiers come from here. */
export interface TransactionData extends Pick<
  Transaction,
  'accountId' | 'date' | 'amount' | 'label' | 'note' | 'isFixed'
> {
  readonly lines: readonly Omit<Line, 'id'>[];
}

/** Records money that comes in or goes out of an account (ADR 0045). */
@Injectable()
export class CreateTransaction {
  constructor(
    private readonly ids: IdGenerator,
    private readonly calendar: WorkspaceCalendar,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
    private readonly operations: OperationRepository,
    private readonly audit: AuditLog,
  ) {}

  /** @throws NotFoundError when the account or a category is unknown, and what `newTransaction` throws. */
  async execute(data: TransactionData): Promise<Transaction> {
    // Always the account first, then the categories: two requests never wait for each other.
    const account = await this.accounts.hold(data.accountId);
    const categories = await this.categories.hold(data.lines.map((line) => line.categoryId));

    const transaction = newTransaction(
      {
        ...data,
        id: this.ids.next(),
        lines: data.lines.map((line) => ({ ...line, id: this.ids.next() })),
      },
      { today: await this.calendar.today(), account, categories },
    );
    await this.operations.createTransaction(transaction, account.kind);
    await this.audit.record({
      action: 'operation.created',
      entityId: transaction.id,
      after: transaction,
    });
    return transaction;
  }
}

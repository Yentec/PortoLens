import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { expectVersion } from '../../platform/application/concurrent-modification.error.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { NotFoundError } from '../../platform/application/not-found.error.js';
import type { Account } from '../domain/account.js';
import {
  changeTransaction,
  isSameTransaction,
  type Line,
  type LineData,
  type Transaction,
  type TransactionData,
} from '../domain/transaction.js';
import { AccountRepository } from './account.repository.js';
import { CategoryRepository } from './category.repository.js';
import { OperationRepository } from './operation.repository.js';
import { WorkspaceCalendar } from './workspace-calendar.js';

export interface TransactionChange {
  readonly id: string;
  /** All of it, changed or not. */
  readonly data: TransactionData;
  /** The one that the client read. */
  readonly version: number;
}

/** Corrects a transaction: its movement, its lines, or what is written on it (ADR 0045). */
@Injectable()
export class ChangeTransaction {
  constructor(
    private readonly ids: IdGenerator,
    private readonly calendar: WorkspaceCalendar,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
    private readonly operations: OperationRepository,
    private readonly audit: AuditLog,
  ) {}

  /**
   * @throws NotFoundError when the transaction, the account, a category or a line is unknown.
   * @throws ConcurrentModificationError, and what `changeTransaction` throws.
   */
  async execute({ id, data, version }: TransactionChange): Promise<Transaction> {
    const transaction = await this.operations.loadTransaction(id);
    if (isSameTransaction(transaction, data)) {
      return transaction;
    }
    expectVersion(transaction, version);

    const lines = this.identify(data.lines, transaction);
    const [previousAccount, account] = await this.holdAccounts(
      transaction.accountId,
      data.accountId,
    );
    const categories = await this.categories.hold(lines.map((line) => line.categoryId));
    const changed = changeTransaction(
      transaction,
      { ...data, lines },
      { today: await this.calendar.today(), previousAccount, account, categories },
    );
    await this.operations.saveTransaction(changed, account.kind);
    await this.audit.record({
      action: 'operation.updated',
      entityId: id,
      before: transaction,
      after: changed,
    });
    return changed;
  }

  /** A line without an identifier is a new one. */
  private identify(lines: readonly LineData[], transaction: Transaction): Line[] {
    const known = new Set(transaction.lines.map((line) => line.id));
    return lines.map((line) => {
      if (line.id !== undefined && !known.has(line.id)) {
        throw new NotFoundError();
      }
      return { ...line, id: line.id ?? this.ids.next() };
    });
  }

  /** In the order of the identifiers, whichever comes first in the change: never a deadlock. */
  private async holdAccounts(previousId: string, id: string): Promise<[Account, Account]> {
    if (previousId === id) {
      const account = await this.accounts.hold(id);
      return [account, account];
    }
    if (previousId < id) {
      const previous = await this.accounts.hold(previousId);
      return [previous, await this.accounts.hold(id)];
    }
    const account = await this.accounts.hold(id);
    return [await this.accounts.hold(previousId), account];
  }
}

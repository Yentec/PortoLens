import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { Clock } from '../../platform/application/clock.js';
import { expectVersion } from '../../platform/application/concurrent-modification.error.js';
import { OpeningNotVoidableError } from '../domain/opening-not-voidable.error.js';
import { type Transaction, voidTransaction } from '../domain/transaction.js';
import { AccountRepository } from './account.repository.js';
import { OperationRepository } from './operation.repository.js';

/** Takes an operation out of the balance of its account, for good: it stays in the history (ADR 0045). */
@Injectable()
export class VoidOperation {
  constructor(
    private readonly clock: Clock,
    private readonly accounts: AccountRepository,
    private readonly operations: OperationRepository,
    private readonly audit: AuditLog,
  ) {}

  /**
   * @param version the one that the client read.
   * @throws NotFoundError, ConcurrentModificationError
   * @throws OpeningNotVoidableError (O4), AccountArchivedError (A5)
   */
  async execute({ id, version }: Pick<Transaction, 'id' | 'version'>): Promise<Transaction> {
    const operation = await this.operations.load(id);
    if (operation.type === 'OPENING') {
      throw new OpeningNotVoidableError();
    }
    if (operation.voidedAt !== null) {
      return operation;
    }
    expectVersion(operation, version);

    const account = await this.accounts.hold(operation.accountId);
    const voided = voidTransaction(operation, this.clock.now(), account);
    await this.operations.saveVoiding(voided);
    await this.audit.record({
      action: 'operation.voided',
      entityId: id,
      before: operation,
      after: voided,
    });
    return voided;
  }
}

import { Injectable } from '@nestjs/common';

import { type AuditAction, AuditLog } from '../../platform/application/audit-log.js';
import { Clock } from '../../platform/application/clock.js';
import { expectVersion } from '../../platform/application/concurrent-modification.error.js';
import { type Account, archiveAccount, unarchiveAccount } from '../domain/account.js';
import { AccountRepository } from './account.repository.js';

/** What the client wants to archive or restore, at the version that it read. */
export type AccountVersion = Pick<Account, 'id' | 'version'>;

/** Archives an account, whatever its balance, and restores it (ADR 0041). */
@Injectable()
export class ArchiveAccount {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly clock: Clock,
    private readonly audit: AuditLog,
  ) {}

  /** @throws NotFoundError, ConcurrentModificationError */
  async archive({ id, version }: AccountVersion): Promise<Account> {
    const account = await this.accounts.load(id);
    if (account.archivedAt !== null) {
      return account;
    }
    expectVersion(account, version);
    return this.save('account.archived', account, archiveAccount(account, this.clock.now()));
  }

  /** Its name is still free: an archived account keeps it (K1). The errors are those of `archive`. */
  async unarchive({ id, version }: AccountVersion): Promise<Account> {
    const account = await this.accounts.load(id);
    if (account.archivedAt === null) {
      return account;
    }
    expectVersion(account, version);
    return this.save('account.unarchived', account, unarchiveAccount(account));
  }

  private async save(action: AuditAction, before: Account, after: Account): Promise<Account> {
    await this.accounts.save(after);
    await this.audit.record({ action, entityId: after.id, before, after });
    return after;
  }
}

import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { expectVersion } from '../../platform/application/concurrent-modification.error.js';
import { type Account, renameAccount } from '../domain/account.js';
import { AccountRepository } from './account.repository.js';
import { expectAccountNameFree } from './expect-account-name-free.js';

/** Changes the name of an account, archived or not: nothing else of it can (A1, ADR 0041). */
@Injectable()
export class RenameAccount {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly audit: AuditLog,
  ) {}

  /**
   * @param change with the version that the client read.
   * @throws NotFoundError, ConcurrentModificationError
   * @throws AccountNameTakenError, ArchivedAccountNameTakenError (K1)
   */
  async execute({ id, name, version }: Pick<Account, 'id' | 'name' | 'version'>): Promise<Account> {
    const account = await this.accounts.load(id);
    if (account.name === name) {
      return account;
    }
    expectVersion(account, version);
    await expectAccountNameFree(this.accounts, name, id);

    const renamed = renameAccount(account, name);
    await this.accounts.save(renamed);
    await this.audit.record({
      action: 'account.updated',
      entityId: id,
      before: account,
      after: renamed,
    });
    return renamed;
  }
}

import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { type Account, newAccount } from '../domain/account.js';
import { AccountRepository } from './account.repository.js';
import {
  AccountNameTakenError,
  ArchivedAccountNameTakenError,
} from './account-name-taken.error.js';
import { WorkspaceCalendar } from './workspace-calendar.js';

/** Creates an account and its opening, in one operation for the user (ADR 0041). */
@Injectable()
export class CreateAccount {
  constructor(
    private readonly ids: IdGenerator,
    private readonly calendar: WorkspaceCalendar,
    private readonly accounts: AccountRepository,
    private readonly audit: AuditLog,
  ) {}

  /**
   * @throws DateInFutureError (O6)
   * @throws AccountNameTakenError, ArchivedAccountNameTakenError (K1)
   */
  async execute(data: Pick<Account, 'name' | 'kind' | 'opening'>): Promise<Account> {
    const account = newAccount({ ...data, id: this.ids.next() }, await this.calendar.today());
    const holder = await this.accounts.findNameHolder(account.name);
    if (holder !== undefined) {
      throw holder.isArchived ? new ArchivedAccountNameTakenError() : new AccountNameTakenError();
    }

    await this.accounts.create(account);
    await this.audit.record({ action: 'account.created', entityId: account.id, after: account });
    return account;
  }
}

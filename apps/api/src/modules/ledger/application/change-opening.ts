import { Injectable } from '@nestjs/common';

import { AuditLog } from '../../platform/application/audit-log.js';
import { expectVersion } from '../../platform/application/concurrent-modification.error.js';
import { type Account, changeOpening } from '../domain/account.js';
import { AccountRepository } from './account.repository.js';
import { WorkspaceCalendar } from './workspace-calendar.js';

/** Corrects the opening of an account: its date, its balance or both (ADR 0041). */
@Injectable()
export class ChangeOpening {
  constructor(
    private readonly calendar: WorkspaceCalendar,
    private readonly accounts: AccountRepository,
    private readonly audit: AuditLog,
  ) {}

  /**
   * @param change with the version of the account that the client read: the opening has none of its own.
   * @throws NotFoundError, ConcurrentModificationError
   * @throws AccountArchivedError (A5), DateInFutureError (O6), OpeningAfterFirstEntryError (A4)
   */
  async execute({
    id,
    opening,
    version,
  }: Pick<Account, 'id' | 'opening' | 'version'>): Promise<Account> {
    const account = await this.accounts.load(id);
    const { date, balance } = account.opening;
    if (date.equals(opening.date) && balance.equals(opening.balance)) {
      return account;
    }
    expectVersion(account, version);

    const changed = changeOpening(account, opening, {
      today: await this.calendar.today(),
      firstEntryDate: await this.accounts.findFirstEntryDate(id),
    });
    await this.accounts.saveOpening(changed);
    await this.audit.record({
      action: 'account.opening_changed',
      entityId: id,
      before: account,
      after: changed,
    });
    return changed;
  }
}

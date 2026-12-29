import { Injectable } from '@nestjs/common';

import { AccountRepository, type AccountWithBalance } from './account.repository.js';
import { WorkspaceCalendar } from './workspace-calendar.js';

/** The accounts with their balance today, in the time zone of the workspace (ADR 0004, 0005). */
@Injectable()
export class ReadAccounts {
  constructor(
    private readonly calendar: WorkspaceCalendar,
    private readonly accounts: AccountRepository,
  ) {}

  async list(): Promise<AccountWithBalance[]> {
    return this.accounts.findAll(await this.calendar.today());
  }

  /** @throws NotFoundError */
  async read(id: string): Promise<AccountWithBalance> {
    return this.accounts.find(id, await this.calendar.today());
  }
}

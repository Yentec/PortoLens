import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '@portolens/primitives';

import { Clock } from '../../platform/application/clock.js';
import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { NotFoundError } from '../../platform/application/not-found.error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { WorkspaceCalendar } from '../application/workspace-calendar.js';

@Injectable()
export class PrismaWorkspaceCalendar implements WorkspaceCalendar {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
    private readonly clock: Clock,
  ) {}

  async today(): Promise<CalendarDate> {
    const workspace = await this.transaction.client.workspace.findUnique({
      where: { id: this.requestContext.tenant.workspaceId },
      select: { timezone: true },
    });
    if (workspace === null) {
      throw new NotFoundError();
    }
    return this.clock.today(workspace.timezone);
  }
}

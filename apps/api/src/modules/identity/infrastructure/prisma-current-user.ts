import { Injectable } from '@nestjs/common';

import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { RequestContext } from '../../platform/application/request-context.js';
import { UnauthenticatedError } from '../../platform/application/unauthenticated.error.js';
import type { CurrentUser, UserProfile } from '../application/current-user.js';

@Injectable()
export class PrismaCurrentUser implements CurrentUser {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
  ) {}

  async read(): Promise<UserProfile> {
    // "user" has no Row-Level Security: this filter is the only one.
    const user = await this.transaction.client.user.findUnique({
      where: { id: this.requestContext.userId },
      select: { id: true, email: true },
    });
    if (user === null) {
      throw new UnauthenticatedError();
    }
    return user;
  }
}

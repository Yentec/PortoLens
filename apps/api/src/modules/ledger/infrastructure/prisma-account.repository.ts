import { Injectable } from '@nestjs/common';
import { CalendarDate, CURRENCIES, Money } from '@portolens/primitives';
import { z } from 'zod';

import { Prisma } from '../../../generated/prisma/client.js';
import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { NotFoundError } from '../../platform/application/not-found.error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { AccountRepository, AccountWithBalance } from '../application/account.repository.js';
import { AccountNameTakenError } from '../application/account-name-taken.error.js';
import type { NameHolder } from '../application/name-holder.js';
import type { Account } from '../domain/account.js';
import { nameHolderRows, refuseTakenName } from './taken-name.js';

/** The unique index of K1: written in a migration, Prisma does not know it. */
const NAME_INDEX = 'account_workspace_name_lower_key';

/** The amounts are text: a driver could turn a NUMERIC into a floating-point number. */
const accountRows = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    kind: z.enum(['CHECKING', 'SAVINGS', 'INVESTMENT']),
    currency: z.enum(CURRENCIES),
    archivedAt: z.date().nullable(),
    version: z.int(),
    openingDate: z.string(),
    openingBalance: z.string(),
    balance: z.string(),
  }),
);

@Injectable()
export class PrismaAccountRepository implements AccountRepository {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
    private readonly ids: IdGenerator,
  ) {}

  findAll(day: CalendarDate): Promise<AccountWithBalance[]> {
    return this.query(day, Prisma.empty);
  }

  async find(id: string, day: CalendarDate): Promise<AccountWithBalance> {
    const [account] = await this.query(day, Prisma.sql`AND account.id = ${id}::uuid`);
    if (account === undefined) {
      throw new NotFoundError();
    }
    return account;
  }

  async findNameHolder(name: string): Promise<NameHolder | undefined> {
    const { workspaceId } = this.requestContext.tenant;
    // The expression of the index, so that both agree on what the same name is.
    const rows = await this.transaction.client.$queryRaw`
      SELECT id::text, archived_at IS NOT NULL AS "isArchived"
        FROM account
       WHERE workspace_id = ${workspaceId}::uuid AND lower(name) = lower(${name})`;
    return nameHolderRows.parse(rows)[0];
  }

  async create({ id, name, kind, opening, archivedAt, version }: Account): Promise<void> {
    const { workspaceId, userId } = this.requestContext.tenant;
    const { client } = this.transaction;
    const { amount, currency } = opening.balance;
    const date = opening.date.toUtcDate();
    await refuseTakenName(
      client.account.create({
        data: {
          id,
          workspaceId,
          name,
          kind,
          currency,
          trackingStartDate: date,
          archivedAt,
          version,
        },
      }),
      NAME_INDEX,
      AccountNameTakenError,
    );
    const type = 'OPENING';
    const operationId = this.ids.next();
    await client.operation.create({
      data: { id: operationId, workspaceId, type, createdBy: userId, updatedBy: userId },
    });
    await client.entry.create({
      data: {
        id: this.ids.next(),
        workspaceId,
        operationId,
        operationType: type,
        accountId: id,
        accountKind: kind,
        date,
        amount,
      },
    });
  }

  /** One query for any number of accounts. `filter` narrows them down. */
  private async query(day: CalendarDate, filter: Prisma.Sql): Promise<AccountWithBalance[]> {
    const { workspaceId } = this.requestContext.tenant;
    // LEFT JOIN: an account without its opening is a bug, which must fail and not hide the account.
    const rows = await this.transaction.client.$queryRaw`
      SELECT account.id::text, account.name, account.kind::text, account.currency,
             account.archived_at AS "archivedAt", account.version,
             to_char(opening.date, 'YYYY-MM-DD') AS "openingDate",
             opening.amount::text AS "openingBalance",
             (SELECT coalesce(sum(entry.amount), 0)
                FROM entry
                JOIN operation ON operation.id = entry.operation_id
               WHERE entry.account_id = account.id
                 AND entry.date <= ${day.toString()}::date
                 AND operation.voided_at IS NULL)::text AS balance
        FROM account
        LEFT JOIN entry AS opening
               ON opening.account_id = account.id AND opening.operation_type = 'OPENING'
       WHERE account.workspace_id = ${workspaceId}::uuid ${filter}
       ORDER BY account.name`;
    return accountRows.parse(rows).map(toAccount);
  }
}

function toAccount({
  currency,
  openingDate,
  openingBalance,
  balance,
  ...account
}: z.infer<typeof accountRows>[number]): AccountWithBalance {
  return {
    ...account,
    opening: {
      date: CalendarDate.parse(openingDate),
      balance: Money.of(openingBalance, currency),
    },
    balance: Money.of(balance, currency),
  };
}

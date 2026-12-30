import { Injectable } from '@nestjs/common';
import { CalendarDate, CURRENCIES, Money } from '@portolens/primitives';
import { z } from 'zod';

import { Prisma } from '../../../generated/prisma/client.js';
import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { NotFoundError } from '../../platform/application/not-found.error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type {
  OperationFilter,
  OperationPage,
  OperationPosition,
} from '../application/operation-page.js';
import type { OperationRepository } from '../application/operation.repository.js';
import type { AccountKind } from '../domain/account.js';
import type { Operation } from '../domain/operation.js';
import type { Line, Transaction } from '../domain/transaction.js';

const currencies = z.enum(CURRENCIES);

const positionRows = z.array(
  z.object({
    date: z.string().transform((date) => CalendarDate.parse(date)),
    isOpening: z.boolean(),
    id: z.uuid(),
  }),
);

const OPERATION = {
  id: true,
  type: true,
  label: true,
  note: true,
  isFixed: true,
  voidedAt: true,
  version: true,
  entries: {
    select: {
      accountId: true,
      date: true,
      amount: true,
      account: { select: { currency: true } },
    },
  },
  lines: {
    select: { id: true, categoryId: true, amount: true, note: true },
    orderBy: { position: 'asc' },
  },
} as const satisfies Prisma.OperationSelect;

/** Beyond the number of lines that a transaction can have. */
const FREE_POSITIONS = 1_000;

@Injectable()
export class PrismaOperationRepository implements OperationRepository {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
    private readonly ids: IdGenerator,
  ) {}

  async findPage(
    filter: OperationFilter,
    limit: number,
    after: OperationPosition | undefined,
  ): Promise<OperationPage> {
    // One more than the page, to know whether something follows it.
    const positions = await this.findPositions(filter, limit + 1, after);
    const page = positions.slice(0, limit);
    const ids = page.map(({ id }) => id);
    const { workspaceId } = this.requestContext.tenant;
    const rows = await this.transaction.client.operation.findMany({
      where: { workspaceId, id: { in: ids } },
      select: OPERATION,
    });
    const operations = new Map(rows.map((row) => [row.id, toOperation(row)]));
    return {
      operations: ids.flatMap((id) => operations.get(id) ?? []),
      end: positions.length > limit ? page.at(-1) : undefined,
    };
  }

  /** In SQL: Prisma compares neither several columns at once, nor an expression. */
  private async findPositions(
    { accountId, categoryId, from, to, withVoided }: OperationFilter,
    limit: number,
    after: OperationPosition | undefined,
  ): Promise<OperationPosition[]> {
    const { workspaceId } = this.requestContext.tenant;
    const conditions = [Prisma.sql`entry.workspace_id = ${workspaceId}::uuid`];
    if (accountId !== undefined) {
      conditions.push(Prisma.sql`entry.account_id = ${accountId}::uuid`);
    }
    if (categoryId !== undefined) {
      conditions.push(Prisma.sql`EXISTS (
        SELECT 1 FROM line
         WHERE line.workspace_id = entry.workspace_id
           AND line.operation_id = entry.operation_id
           AND line.category_id = ${categoryId}::uuid)`);
    }
    if (from !== undefined) {
      conditions.push(Prisma.sql`entry.date >= ${from.toString()}::date`);
    }
    if (to !== undefined) {
      conditions.push(Prisma.sql`entry.date <= ${to.toString()}::date`);
    }
    if (!withVoided) {
      conditions.push(Prisma.sql`operation.voided_at IS NULL`);
    }
    if (after !== undefined) {
      // The first condition says nothing more, but the index on the date only serves with it (ADR 0046).
      conditions.push(Prisma.sql`entry.date <= ${after.date.toString()}::date
        AND (entry.date, entry.operation_type <> 'OPENING', entry.operation_id)
          < (${after.date.toString()}::date, ${!after.isOpening}, ${after.id}::uuid)`);
    }
    const rows = await this.transaction.client.$queryRaw`
      SELECT to_char(entry.date, 'YYYY-MM-DD') AS date,
             entry.operation_type = 'OPENING' AS "isOpening",
             entry.operation_id::text AS id
        FROM entry
        JOIN operation ON operation.workspace_id = entry.workspace_id
                      AND operation.id = entry.operation_id
       WHERE ${Prisma.join(conditions, ' AND ')}
       ORDER BY entry.date DESC, entry.operation_type <> 'OPENING' DESC, entry.operation_id DESC
       LIMIT ${limit}`;
    return positionRows.parse(rows);
  }

  async find(id: string): Promise<Operation> {
    const { workspaceId } = this.requestContext.tenant;
    const row = await this.transaction.client.operation.findUnique({
      where: { workspaceId_id: { workspaceId, id } },
      select: OPERATION,
    });
    if (row === null) {
      throw new NotFoundError();
    }
    return toOperation(row);
  }

  async load(id: string): Promise<Operation> {
    const { workspaceId } = this.requestContext.tenant;
    // Prisma has no row lock. The read comes after it, and so sees what the wait was for.
    await this.transaction.client.$queryRaw`
      SELECT 1 AS locked FROM operation
       WHERE workspace_id = ${workspaceId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    return this.find(id);
  }

  async loadTransaction(id: string): Promise<Transaction> {
    const operation = await this.load(id);
    if (operation.type !== 'TRANSACTION') {
      throw new NotFoundError();
    }
    return operation;
  }

  async createTransaction(
    { id, type, accountId, date, amount, label, note, isFixed, lines, version }: Transaction,
    accountKind: AccountKind,
  ): Promise<void> {
    const { workspaceId, userId } = this.requestContext.tenant;
    const { client } = this.transaction;
    await client.operation.create({
      data: {
        id,
        workspaceId,
        type,
        label,
        note,
        isFixed,
        version,
        createdBy: userId,
        updatedBy: userId,
      },
    });
    await client.entry.create({
      data: {
        id: this.ids.next(),
        workspaceId,
        operationId: id,
        operationType: type,
        accountId,
        accountKind,
        date: date.toUtcDate(),
        amount: amount.amount,
      },
    });
    await client.line.createMany({
      data: lines.map((line, position) => ({
        id: line.id,
        workspaceId,
        operationId: id,
        operationType: type,
        ...lineColumns(line, position),
      })),
    });
  }

  async saveTransaction(
    { id, type, accountId, date, amount, label, note, isFixed, lines, version }: Transaction,
    accountKind: AccountKind,
  ): Promise<void> {
    const { workspaceId, userId } = this.requestContext.tenant;
    const { client } = this.transaction;
    await client.operation.update({
      where: { workspaceId_id: { workspaceId, id } },
      data: { label, note, isFixed, version, updatedBy: userId },
    });
    await client.entry.updateMany({
      where: { workspaceId, operationId: id },
      data: { accountId, accountKind, date: date.toUtcDate(), amount: amount.amount },
    });

    const ofOperation = { workspaceId, operationId: id };
    await client.line.deleteMany({
      where: { ...ofOperation, id: { notIn: lines.map((line) => line.id) } },
    });
    // Two lines never have the same position, not even for a moment: the ones that stay leave them all free.
    await client.line.updateMany({
      where: ofOperation,
      data: { position: { increment: FREE_POSITIONS } },
    });
    for (const [position, line] of lines.entries()) {
      const data = lineColumns(line, position);
      const { count } = await client.line.updateMany({
        where: { ...ofOperation, id: line.id },
        data,
      });
      if (count === 0) {
        await client.line.create({
          data: { ...ofOperation, id: line.id, operationType: type, ...data },
        });
      }
    }
  }

  async saveVoiding({ id, voidedAt, version }: Transaction): Promise<void> {
    const { workspaceId, userId } = this.requestContext.tenant;
    await this.transaction.client.operation.update({
      where: { workspaceId_id: { workspaceId, id } },
      data: { voidedAt, voidedBy: userId, version, updatedBy: userId },
    });
  }
}

function toOperation({
  id,
  type,
  label,
  entries,
  lines,
  ...rest
}: Prisma.OperationGetPayload<{ select: typeof OPERATION }>): Operation {
  const [entry] = entries;
  if (entry === undefined) {
    throw new Error('This operation has no entry.');
  }
  const currency = currencies.parse(entry.account.currency);
  const movement = {
    id,
    accountId: entry.accountId,
    date: CalendarDate.fromUtcDate(entry.date),
    amount: Money.of(entry.amount.toFixed(), currency),
  };
  if (type === 'OPENING') {
    return { ...movement, type };
  }
  if (type !== 'TRANSACTION' || label === null) {
    throw new Error('This operation was not written by the ledger.');
  }
  return {
    ...movement,
    ...rest,
    type,
    label,
    lines: lines.map((line) => ({ ...line, amount: Money.of(line.amount.toFixed(), currency) })),
  };
}

function lineColumns({ categoryId, amount, note }: Line, position: number) {
  return { categoryId, amount: amount.amount, note, position };
}

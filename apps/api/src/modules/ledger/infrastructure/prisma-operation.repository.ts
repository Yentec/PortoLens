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

const placeRows = z.array(
  z.object({
    date: z.string().transform((date) => CalendarDate.parse(date)),
    isOpening: z.boolean(),
    id: z.uuid(),
    balanceAfter: z.string().nullable(),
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

/** The sum of the entries of an account, in the order of the lists. A voided one has no balance (ADR 0046). */
const BALANCE_AFTER = Prisma.sql`
  CASE WHEN operation.voided_at IS NULL THEN
    sum(entry.amount) FILTER (WHERE operation.voided_at IS NULL)
      OVER (ORDER BY entry.date, entry.operation_type <> 'OPENING', entry.operation_id)
  END`;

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
    const places = await this.findPlaces(filter, limit + 1, after);
    const page = places.slice(0, limit);
    const { workspaceId } = this.requestContext.tenant;
    const rows = await this.transaction.client.operation.findMany({
      where: { workspaceId, id: { in: page.map(({ id }) => id) } },
      select: OPERATION,
    });
    const operations = new Map(rows.map((row) => [row.id, toOperation(row)]));
    return {
      items: page.flatMap(({ id, balanceAfter }) => {
        const operation = operations.get(id);
        if (operation === undefined) {
          return [];
        }
        const { currency } = operation.amount;
        return {
          operation,
          balanceAfter: balanceAfter === null ? null : Money.of(balanceAfter, currency),
        };
      }),
      end: places.length > limit ? page.at(-1) : undefined,
    };
  }

  /**
   * In SQL: Prisma compares neither several columns at once, nor an expression, and has no window function.
   * The balances add up the whole account in `movement`, before the other filters and the cursor.
   */
  private async findPlaces(
    { accountId, categoryId, from, to, words, withVoided }: OperationFilter,
    limit: number,
    after: OperationPosition | undefined,
  ): Promise<z.infer<typeof placeRows>> {
    const { workspaceId } = this.requestContext.tenant;
    const [ofAccount, balance] =
      accountId === undefined
        ? [Prisma.empty, Prisma.sql`NULL::numeric`]
        : [Prisma.sql`AND entry.account_id = ${accountId}::uuid`, BALANCE_AFTER];
    const conditions = [Prisma.sql`TRUE`];
    if (categoryId !== undefined) {
      conditions.push(Prisma.sql`EXISTS (
        SELECT 1 FROM line
         WHERE line.workspace_id = ${workspaceId}::uuid
           AND line.operation_id = movement.operation_id
           AND line.category_id = ${categoryId}::uuid)`);
    }
    if (from !== undefined) {
      conditions.push(Prisma.sql`movement.date >= ${from.toString()}::date`);
    }
    if (to !== undefined) {
      conditions.push(Prisma.sql`movement.date <= ${to.toString()}::date`);
    }
    if (words.length > 0) {
      // OFFSET 0 keeps PostgreSQL from folding the text again for each word.
      conditions.push(Prisma.sql`NOT EXISTS (
        SELECT 1
          FROM (SELECT ${folded(Prisma.sql`concat_ws(' ', movement.label, movement.note)`)} AS text
                OFFSET 0) AS searched
          JOIN word ON strpos(searched.text, word.text) = 0)`);
    }
    if (!withVoided) {
      conditions.push(Prisma.sql`movement.voided_at IS NULL`);
    }
    if (after !== undefined) {
      // The first condition says nothing more, but the index on the date only serves with it (ADR 0046).
      conditions.push(Prisma.sql`movement.date <= ${after.date.toString()}::date
        AND (movement.date, movement.operation_type <> 'OPENING', movement.operation_id)
          < (${after.date.toString()}::date, ${!after.isOpening}, ${after.id}::uuid)`);
    }
    const rows = await this.transaction.client.$queryRaw`
      WITH movement AS (
        SELECT entry.date, entry.operation_type, entry.operation_id,
               operation.label, operation.note, operation.voided_at,
               ${balance} AS balance_after
          FROM entry
          JOIN operation ON operation.workspace_id = entry.workspace_id
                        AND operation.id = entry.operation_id
         WHERE entry.workspace_id = ${workspaceId}::uuid ${ofAccount}
      ), word AS MATERIALIZED (
        SELECT ${folded(Prisma.sql`word`)} AS text FROM unnest(${words}::text[]) AS word
      )
      SELECT to_char(movement.date, 'YYYY-MM-DD') AS date,
             movement.operation_type = 'OPENING' AS "isOpening",
             movement.operation_id::text AS id,
             movement.balance_after::text AS "balanceAfter"
        FROM movement
       WHERE ${Prisma.join(conditions, ' AND ')}
       ORDER BY movement.date DESC, movement.operation_type <> 'OPENING' DESC,
                movement.operation_id DESC
       LIMIT ${limit}`;
    return placeRows.parse(rows);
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

/**
 * A text without what a search ignores: its case, its accents, the letters written together, and the shape of
 * its apostrophes (ADR 0046). The accents come apart from their letters in the NFD form.
 */
function folded(text: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    replace(replace(replace(
      lower(regexp_replace(normalize(${text}, NFD), '[\\u0300-\\u036f]', '', 'g')),
      'œ', 'oe'), 'æ', 'ae'), '’', '''')`;
}

function lineColumns({ categoryId, amount, note }: Line, position: number) {
  return { categoryId, amount: amount.amount, note, position };
}

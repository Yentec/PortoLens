import { Injectable } from '@nestjs/common';
import { CalendarDate, CURRENCIES, Money } from '@portolens/primitives';
import { z } from 'zod';

import { CurrentTransaction } from '../../platform/application/current-transaction.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { NotFoundError } from '../../platform/application/not-found.error.js';
import { RequestContext } from '../../platform/application/request-context.js';
import type { OperationRepository } from '../application/operation.repository.js';
import type { AccountKind } from '../domain/account.js';
import type { Operation } from '../domain/operation.js';
import type { Line, Transaction } from '../domain/transaction.js';

const currencies = z.enum(CURRENCIES);

/** Beyond the number of lines that a transaction can have. */
const FREE_POSITIONS = 1_000;

@Injectable()
export class PrismaOperationRepository implements OperationRepository {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
    private readonly ids: IdGenerator,
  ) {}

  async find(id: string): Promise<Operation> {
    const { workspaceId } = this.requestContext.tenant;
    const row = await this.transaction.client.operation.findUnique({
      where: { workspaceId_id: { workspaceId, id } },
      select: {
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
      },
    });
    if (row === null) {
      throw new NotFoundError();
    }
    const { type, label, entries, lines, ...rest } = row;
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

function lineColumns({ categoryId, amount, note }: Line, position: number) {
  return { categoryId, amount: amount.amount, note, position };
}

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
import type { Transaction } from '../domain/transaction.js';

const currencies = z.enum(CURRENCIES);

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
        categoryId: line.categoryId,
        amount: line.amount.amount,
        note: line.note,
        position,
      })),
    });
  }
}

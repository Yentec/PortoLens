import { Body, Controller, Param, Post, Put } from '@nestjs/common';
import {
  type ChangeTransactionRequest,
  changeTransactionRequestSchema,
  idSchema,
  type TransactionRequest,
  transactionRequestSchema,
  type TransactionResponse,
} from '@portolens/contracts';
import { CalendarDate, Money } from '@portolens/primitives';
import { z } from 'zod';

import { IfMatch } from '../../platform/http/if-match.js';
import { createZodDto } from '../../platform/http/zod-dto.js';
import { ChangeTransaction } from '../application/change-transaction.js';
import { CreateTransaction } from '../application/create-transaction.js';
import type { TransactionData } from '../domain/transaction.js';
import { toTransactionResponse } from './operation-response.js';

class TransactionBody extends createZodDto(transactionRequestSchema) {}

class ChangeTransactionBody extends createZodDto(changeTransactionRequestSchema) {}

class TransactionParams extends createZodDto(
  z.strictObject({ workspaceId: idSchema, transactionId: idSchema }),
) {}

/** Writes the transactions of a workspace: they are read among its operations (ADR 0012, 0045). */
@Controller('v1/workspaces/:workspaceId/transactions')
export class TransactionsController {
  constructor(
    private readonly createTransaction: CreateTransaction,
    private readonly changeTransaction: ChangeTransaction,
  ) {}

  @Post()
  async create(@Body() body: TransactionBody): Promise<TransactionResponse> {
    return toTransactionResponse(await this.createTransaction.execute(toData(body)));
  }

  @Put(':transactionId')
  async change(
    @Param() { transactionId: id }: TransactionParams,
    @Body() body: ChangeTransactionBody,
    @IfMatch() version: number,
  ): Promise<TransactionResponse> {
    return toTransactionResponse(
      await this.changeTransaction.execute({ id, data: toData(body), version }),
    );
  }
}

function toData({
  date,
  amount,
  lines,
  ...details
}: TransactionRequest | ChangeTransactionRequest): TransactionData {
  return {
    ...details,
    date: CalendarDate.parse(date),
    amount: toMoney(amount),
    lines: lines.map((line) => ({ ...line, amount: toMoney(line.amount) })),
  };
}

function toMoney(amount: string): Money {
  // The only currency for now (M4).
  return Money.of(amount, 'EUR');
}

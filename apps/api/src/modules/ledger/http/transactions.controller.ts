import { Body, Controller, Post } from '@nestjs/common';
import {
  type TransactionRequest,
  transactionRequestSchema,
  type TransactionResponse,
} from '@portolens/contracts';
import { CalendarDate, Money } from '@portolens/primitives';

import { createZodDto } from '../../platform/http/zod-dto.js';
import { CreateTransaction, type TransactionData } from '../application/create-transaction.js';
import { toTransactionResponse } from './operation-response.js';

class TransactionBody extends createZodDto(transactionRequestSchema) {}

/** Writes the transactions of a workspace: they are read among its operations (ADR 0012, 0045). */
@Controller('v1/workspaces/:workspaceId/transactions')
export class TransactionsController {
  constructor(private readonly createTransaction: CreateTransaction) {}

  @Post()
  async create(@Body() body: TransactionBody): Promise<TransactionResponse> {
    return toTransactionResponse(await this.createTransaction.execute(toData(body)));
  }
}

function toData({ date, amount, lines, ...details }: TransactionRequest): TransactionData {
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

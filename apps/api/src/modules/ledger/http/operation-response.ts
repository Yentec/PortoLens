import type { OperationResponse, TransactionResponse } from '@portolens/contracts';

import type { Operation } from '../domain/operation.js';
import type { Transaction } from '../domain/transaction.js';

/** The answer of every route that gives a transaction (ADR 0045). */
export function toTransactionResponse({
  id,
  type,
  accountId,
  date,
  amount,
  label,
  note,
  isFixed,
  lines,
  voidedAt,
  version,
}: Transaction): TransactionResponse {
  return {
    id,
    type,
    accountId,
    date: date.toJSON(),
    amount: amount.toJSON(),
    label,
    note,
    isFixed,
    lines: lines.map((line) => ({
      id: line.id,
      categoryId: line.categoryId,
      amount: line.amount.toJSON(),
      note: line.note,
    })),
    voidedAt: voidedAt?.toISOString() ?? null,
    version,
  };
}

export function toOperationResponse(operation: Operation): OperationResponse {
  if (operation.type === 'TRANSACTION') {
    return toTransactionResponse(operation);
  }
  const { id, type, accountId, date, amount } = operation;
  return { id, type, accountId, date: date.toJSON(), amount: amount.toJSON() };
}

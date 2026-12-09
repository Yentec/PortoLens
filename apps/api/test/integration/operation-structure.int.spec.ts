import type { PoolClient } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  createLedger,
  insertEntry,
  insertLine,
  insertOperation,
  type Ledger,
  type OperationType,
} from './support/ledger-fixtures.js';
import { type TestDatabase, useTestDatabase } from './support/test-database.js';

// The structure of an operation (ADR 0004) is checked at COMMIT by deferred constraint triggers:
// the application writes an operation, its entries and its lines in any order within one
// transaction. Every violation raises the same constraint, so the tests also check the message.
//
// Two branches of ledger_assert_operation cannot be reached today, and stay as a safety net:
// lines on another type than TRANSACTION (line_only_on_transaction_check refuses them first) and a
// transfer across currencies (every account is in EUR, account_currency_prototype_check).

interface StructureCase {
  readonly rule: string;
  readonly type: OperationType;
  readonly problem: string;
  readonly change: (client: PoolClient, ledger: Ledger) => Promise<unknown>;
}

const rejections: readonly StructureCase[] = [
  {
    rule: 'O2: a transaction without entry',
    type: 'TRANSACTION',
    problem: 'expected 1 entry, found 0',
    change: (client, ledger) => insertOperation(client, ledger, 'TRANSACTION'),
  },
  {
    rule: 'O2: a transaction with two entries',
    type: 'TRANSACTION',
    problem: 'expected 1 entry, found 2',
    change: (client, ledger) =>
      insertEntry(client, ledger, {
        operationId: ledger.groceries.operationId,
        account: 'savings',
        date: '2026-10-03',
        amount: '-10',
      }),
  },
  {
    rule: 'O2: a transaction without lines',
    type: 'TRANSACTION',
    problem: 'expected at least 1 line',
    change: async (client, ledger) => {
      const operationId = await insertOperation(client, ledger, 'TRANSACTION');
      return insertEntry(client, ledger, {
        operationId,
        account: 'checking',
        date: '2026-10-10',
        amount: '-50',
      });
    },
  },
  {
    rule: 'O2: lines that do not add up to the entry',
    type: 'TRANSACTION',
    problem: 'lines sum -49.9900 <> entry amount -50.0000',
    change: async (client, ledger) => {
      const operationId = await insertOperation(client, ledger, 'TRANSACTION');
      await insertEntry(client, ledger, {
        operationId,
        account: 'checking',
        date: '2026-10-10',
        amount: '-50',
      });
      return insertLine(client, ledger, {
        operationId,
        category: 'groceries',
        amount: '-49.99',
        position: 0,
      });
    },
  },
  {
    rule: 'O2: a line edited alone, which unbalances its split',
    type: 'TRANSACTION',
    problem: 'lines sum -92.8400 <> entry amount -93.8400',
    change: (client, { groceries }) =>
      client.query('UPDATE line SET amount = -79 WHERE id = $1', [groceries.lineIds[0]]),
  },
  {
    rule: 'O2: the only line of a transaction deleted alone',
    type: 'TRANSACTION',
    problem: 'expected at least 1 line',
    change: (client, { refund }) => client.query('DELETE FROM line WHERE id = $1', [refund.lineId]),
  },
  {
    rule: 'O3: a transfer with one entry left',
    type: 'TRANSFER',
    problem: 'expected 2 entries, found 1',
    change: (client, { transfer }) =>
      client.query('DELETE FROM entry WHERE id = $1', [transfer.creditEntryId]),
  },
  {
    rule: 'O3: a transfer with three entries',
    type: 'TRANSFER',
    problem: 'expected 2 entries, found 3',
    change: (client, ledger) =>
      insertEntry(client, ledger, {
        operationId: ledger.transfer.operationId,
        operationType: 'TRANSFER',
        account: 'investment',
        date: '2026-11-02',
        amount: '10',
      }),
  },
  {
    rule: 'O3: a transfer whose entries do not cancel out',
    type: 'TRANSFER',
    problem: 'entries sum -1.0000 <> 0',
    change: (client, { transfer }) =>
      client.query('UPDATE entry SET amount = 299 WHERE id = $1', [transfer.creditEntryId]),
  },
  {
    rule: 'O3: a transfer credited before it is debited',
    type: 'TRANSFER',
    problem: 'credit date 2026-10-29 before debit date 2026-10-30',
    change: (client, { transfer }) =>
      client.query(`UPDATE entry SET date = '2026-10-29' WHERE id = $1`, [transfer.creditEntryId]),
  },
  {
    rule: 'an opening on two accounts',
    type: 'OPENING',
    problem: 'expected 1 entry, found 2',
    change: (client, ledger) =>
      insertEntry(client, ledger, {
        operationId: ledger.opening.operationId,
        operationType: 'OPENING',
        account: 'savings',
        date: '2026-09-01',
        amount: '3000',
      }),
  },
  {
    rule: 'an opening without entry',
    type: 'OPENING',
    problem: 'expected 1 entry, found 0',
    change: (client, { opening }) =>
      client.query('DELETE FROM entry WHERE id = $1', [opening.entryId]),
  },
  {
    rule: 'an adjustment without entry',
    type: 'ADJUSTMENT',
    problem: 'expected 1 entry, found 0',
    change: (client, { adjustment }) =>
      client.query('DELETE FROM entry WHERE id = $1', [adjustment.entryId]),
  },
];

describe('operation structure', () => {
  const database = useTestDatabase();

  // A loop rather than it.each: Vitest truncates long $placeholders in test names.
  for (const { rule, type, problem, change } of rejections) {
    it(`rejects ${rule} at commit`, async () => {
      const ledger = await createLedger(database);

      const attempt = database.asRuntime(ledger.context, (client) => change(client, ledger));

      await expect(attempt).rejects.toMatchObject({
        constraint: 'operation_structure',
        message: expect.stringMatching(
          new RegExp(`^invalid ${type} operation [0-9a-f-]{36}: ${escapeRegExp(problem)}$`),
        ) as unknown,
      });
    });
  }

  it('O2 accepts a split rebalanced within one transaction', async () => {
    const ledger = await createLedger(database);
    const [first, second] = ledger.groceries.lineIds;

    await database.asRuntime(ledger.context, async (client) => {
      await client.query('UPDATE line SET amount = -70 WHERE id = $1', [first]);
      await client.query('UPDATE line SET amount = -23.84 WHERE id = $1', [second]);
    });

    const { rows } = await database.asRuntime(ledger.context, (client) =>
      client.query('SELECT amount FROM line WHERE id = ANY($1) ORDER BY position', [
        [first, second],
      ]),
    );
    expect(rows).toEqual([{ amount: '-70.0000' }, { amount: '-23.8400' }]);
  });

  it('P4 moves a refund to the new category of its origin', async () => {
    const ledger = await createLedger(database);

    await database.asRuntime(ledger.context, (client) =>
      client.query('UPDATE line SET category_id = $2 WHERE id = $1', [
        ledger.doctor.lineId,
        ledger.categories.leisure,
      ]),
    );

    const { rows } = await database.asRuntime(ledger.context, (client) =>
      client.query('SELECT category_id FROM line WHERE id = $1', [ledger.refund.lineId]),
    );
    expect(rows).toEqual([{ category_id: ledger.categories.leisure }]);
  });

  it('deletes an operation with its entries and lines', async () => {
    const ledger = await createLedger(database);
    const { operationId } = ledger.groceries;

    await database.asRuntime(ledger.context, (client) =>
      client.query('DELETE FROM operation WHERE id = $1', [operationId]),
    );

    const { rows } = await database.asRuntime(ledger.context, (client) =>
      client.query(
        `SELECT (SELECT count(*)::int FROM entry WHERE operation_id = $1) AS entries,
                (SELECT count(*)::int FROM line WHERE operation_id = $1) AS lines`,
        [operationId],
      ),
    );
    expect(rows).toEqual([{ entries: 0, lines: 0 }]);
  });

  // ADR 0010: foreign keys are NO ACTION, checked at the end of the statement, so the cascade can
  // delete refunds with their origin and adjustments with their checkpoint. The purge belongs to
  // app_maintenance, which has no privileges yet (lot 11): the table owner runs it here.
  it('purges a whole workspace, refunds, checkpoints and audit log included', async () => {
    const ledger = await createLedger(database);
    const other = await createLedger(database);
    const otherRows = await countRows(database, other);

    await database.asOwner(ledger.context, (client) =>
      client.query('DELETE FROM workspace WHERE id = $1', [ledger.workspaceId]),
    );

    expect(await countRows(database, ledger)).toEqual(EMPTY);
    expect(await countRows(database, other)).toEqual(otherRows);
  });
});

const WORKSPACE_TABLES = [
  'membership',
  'account',
  'category',
  'operation',
  'entry',
  'line',
  'checkpoint',
  'audit_event',
  'idempotency_key',
] as const;

const EMPTY = Object.fromEntries(WORKSPACE_TABLES.map((table) => [table, 0]));

async function countRows(
  database: TestDatabase,
  { context }: Ledger,
): Promise<Record<string, number>> {
  const { rows } = await database.asOwner(context, (client) =>
    client.query<Record<string, number>>(
      `SELECT ${WORKSPACE_TABLES.map((table) => `(SELECT count(*)::int FROM ${table}) AS ${table}`).join(', ')}`,
    ),
  );
  return rows[0] ?? {};
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

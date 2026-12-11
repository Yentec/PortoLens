/**
 * A small valid ledger, created in its own workspace for each test: a test changes one row and
 * expects the database to refuse it for the right reason. Tests never share rows, so one test
 * cannot break another (data stays until the end of the file, ADR 0015).
 */
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { RequestContext, TestDatabase } from './test-database.js';

/**
 * The tables under Row-Level Security, with the column that holds their workspace. The schema lint
 * checks their policies; tenant-isolation.int.spec.ts checks this list against the catalog.
 */
export const WORKSPACE_TABLES = {
  workspace: 'id',
  membership: 'workspace_id',
  account: 'workspace_id',
  category: 'workspace_id',
  operation: 'workspace_id',
  entry: 'workspace_id',
  line: 'workspace_id',
  checkpoint: 'workspace_id',
  audit_event: 'workspace_id',
  idempotency_key: 'workspace_id',
} as const;

export type WorkspaceTable = keyof typeof WORKSPACE_TABLES;

const ACCOUNT_KINDS = {
  checking: 'CHECKING',
  savings: 'SAVINGS',
  investment: 'INVESTMENT',
} as const;
const CATEGORY_KINDS = {
  salary: 'INCOME',
  groceries: 'EXPENSE',
  health: 'EXPENSE',
  leisure: 'EXPENSE',
} as const;

export type AccountName = keyof typeof ACCOUNT_KINDS;
export type CategoryName = keyof typeof CATEGORY_KINDS;
export type OperationType = 'TRANSACTION' | 'TRANSFER' | 'OPENING' | 'ADJUSTMENT';

export interface Ledger {
  readonly workspaceId: string;
  readonly userId: string;
  readonly email: string;
  /** The request context of the workspace, for asRuntime and asOwner. */
  readonly context: Required<RequestContext>;
  readonly accounts: Readonly<Record<AccountName, string>>;
  readonly categories: Readonly<Record<CategoryName, string>>;
  /** Opening balance of the checking account. */
  readonly opening: { readonly operationId: string; readonly entryId: string };
  /** One payment split over two categories. */
  readonly groceries: {
    readonly operationId: string;
    readonly entryId: string;
    readonly lineIds: readonly [string, string];
  };
  readonly doctor: {
    readonly operationId: string;
    readonly entryId: string;
    readonly lineId: string;
  };
  /** Partial refund of the doctor line (P4: same category). */
  readonly refund: {
    readonly operationId: string;
    readonly entryId: string;
    readonly lineId: string;
  };
  /** From checking to savings, across two months: the credit comes three days later. */
  readonly transfer: {
    readonly operationId: string;
    readonly debitEntryId: string;
    readonly creditEntryId: string;
  };
  readonly checkpointId: string;
  /** Adjustment of the checking account to the checkpoint. */
  readonly adjustment: { readonly operationId: string; readonly entryId: string };
  readonly auditEventId: string;
  readonly idempotencyKey: string;
}

/** Creates a workspace, its owner and a valid ledger, committed as the table owner. */
export async function createLedger(database: TestDatabase): Promise<Ledger> {
  const workspaceId = uuidv7();
  const userId = uuidv7();
  const accounts = { checking: uuidv7(), savings: uuidv7(), investment: uuidv7() };
  const categories = { salary: uuidv7(), groceries: uuidv7(), health: uuidv7(), leisure: uuidv7() };
  const ledger = {
    workspaceId,
    userId,
    email: `${userId}@example.test`,
    context: { workspaceId, userId },
    accounts,
    categories,
  };

  return database.asOwner(ledger.context, async (client) => {
    await client.query(`INSERT INTO "user" (id, email, updated_at) VALUES ($1, $2, now())`, [
      userId,
      ledger.email,
    ]);
    await client.query(
      `INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Household', now())`,
      [workspaceId],
    );
    await client.query(
      `INSERT INTO membership (workspace_id, user_id, role) VALUES ($1, $2, 'OWNER')`,
      [workspaceId, userId],
    );
    for (const [name, kind] of Object.entries(ACCOUNT_KINDS)) {
      await client.query(
        `INSERT INTO account (id, workspace_id, name, kind, currency, tracking_start_date, updated_at)
         VALUES ($1, $2, $3, $4, 'EUR', '2026-09-01', now())`,
        [accounts[name as AccountName], workspaceId, capitalize(name), kind],
      );
    }
    for (const [name, kind] of Object.entries(CATEGORY_KINDS)) {
      await client.query(
        `INSERT INTO category (id, workspace_id, name, kind, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [categories[name as CategoryName], workspaceId, capitalize(name), kind],
      );
    }

    const opening = await insertOperation(client, ledger, 'OPENING');
    const openingEntry = await insertEntry(client, ledger, {
      operationId: opening,
      operationType: 'OPENING',
      account: 'checking',
      date: '2026-09-01',
      amount: '1000',
    });

    const groceries = await insertOperation(client, ledger, 'TRANSACTION');
    const groceriesEntry = await insertEntry(client, ledger, {
      operationId: groceries,
      account: 'checking',
      date: '2026-10-03',
      amount: '-93.84',
    });
    const groceriesLines = [
      await insertLine(client, ledger, {
        operationId: groceries,
        category: 'groceries',
        amount: '-80',
        position: 0,
      }),
      await insertLine(client, ledger, {
        operationId: groceries,
        category: 'health',
        amount: '-13.84',
        position: 1,
      }),
    ] as const;

    const doctor = await insertOperation(client, ledger, 'TRANSACTION');
    const doctorEntry = await insertEntry(client, ledger, {
      operationId: doctor,
      account: 'checking',
      date: '2026-10-05',
      amount: '-60',
    });
    const doctorLine = await insertLine(client, ledger, {
      operationId: doctor,
      category: 'health',
      amount: '-60',
      position: 0,
    });

    const refund = await insertOperation(client, ledger, 'TRANSACTION');
    const refundEntry = await insertEntry(client, ledger, {
      operationId: refund,
      account: 'checking',
      date: '2026-10-20',
      amount: '45',
    });
    const refundLine = await insertLine(client, ledger, {
      operationId: refund,
      category: 'health',
      amount: '45',
      position: 0,
      refundOf: doctorLine,
    });

    const transfer = await insertOperation(client, ledger, 'TRANSFER');
    const debitEntry = await insertEntry(client, ledger, {
      operationId: transfer,
      operationType: 'TRANSFER',
      account: 'checking',
      date: '2026-10-30',
      amount: '-300',
    });
    const creditEntry = await insertEntry(client, ledger, {
      operationId: transfer,
      operationType: 'TRANSFER',
      account: 'savings',
      date: '2026-11-02',
      amount: '300',
    });

    const checkpointId = uuidv7();
    await client.query(
      `INSERT INTO checkpoint (id, workspace_id, account_id, date, declared_balance, created_by)
       VALUES ($1, $2, $3, '2026-10-31', '545.66', $4)`,
      [checkpointId, workspaceId, accounts.checking, userId],
    );
    const adjustment = await insertOperation(client, ledger, 'ADJUSTMENT', { checkpointId });
    const adjustmentEntry = await insertEntry(client, ledger, {
      operationId: adjustment,
      operationType: 'ADJUSTMENT',
      account: 'checking',
      date: '2026-10-31',
      amount: '-0.50',
    });

    const auditEventId = uuidv7();
    await client.query(
      `INSERT INTO audit_event (id, workspace_id, actor_user_id, action, entity_type, entity_id)
       VALUES ($1, $2, $3, 'operation.created', 'operation', $4)`,
      [auditEventId, workspaceId, userId, groceries],
    );

    const idempotencyKey = uuidv7();
    await client.query(
      `INSERT INTO idempotency_key
         (workspace_id, key, request_hash, response_status, response_body, expires_at)
       VALUES ($1, $2, 'sha256:0', 201, '{}', now() + interval '1 day')`,
      [workspaceId, idempotencyKey],
    );

    return {
      ...ledger,
      opening: { operationId: opening, entryId: openingEntry },
      groceries: { operationId: groceries, entryId: groceriesEntry, lineIds: groceriesLines },
      doctor: { operationId: doctor, entryId: doctorEntry, lineId: doctorLine },
      refund: { operationId: refund, entryId: refundEntry, lineId: refundLine },
      transfer: { operationId: transfer, debitEntryId: debitEntry, creditEntryId: creditEntry },
      checkpointId,
      adjustment: { operationId: adjustment, entryId: adjustmentEntry },
      auditEventId,
      idempotencyKey,
    };
  });
}

/** What the inserts need from a ledger: its workspace, owner, accounts and categories. */
type LedgerScope = Pick<Ledger, 'workspaceId' | 'userId' | 'accounts' | 'categories'>;

export async function insertOperation(
  client: PoolClient,
  ledger: LedgerScope,
  type: OperationType,
  options: { readonly checkpointId?: string } = {},
): Promise<string> {
  const id = uuidv7();
  await client.query(
    `INSERT INTO operation
       (id, workspace_id, type, checkpoint_id, created_by, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5, now())`,
    [id, ledger.workspaceId, type, options.checkpointId ?? null, ledger.userId],
  );
  return id;
}

export async function insertEntry(
  client: PoolClient,
  ledger: LedgerScope,
  entry: {
    readonly operationId: string;
    /** The type of the operation, copied on the entry. */
    readonly operationType?: OperationType;
    readonly account: AccountName;
    readonly date: string;
    readonly amount: string;
  },
): Promise<string> {
  const id = uuidv7();
  await client.query(
    `INSERT INTO entry
       (id, workspace_id, operation_id, operation_type, account_id, account_kind, date, amount)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      ledger.workspaceId,
      entry.operationId,
      entry.operationType ?? 'TRANSACTION',
      ledger.accounts[entry.account],
      ACCOUNT_KINDS[entry.account],
      entry.date,
      entry.amount,
    ],
  );
  return id;
}

export async function insertLine(
  client: PoolClient,
  ledger: LedgerScope,
  line: {
    readonly operationId: string;
    readonly category: CategoryName;
    readonly amount: string;
    readonly position: number;
    readonly refundOf?: string;
  },
): Promise<string> {
  const id = uuidv7();
  await client.query(
    `INSERT INTO line
       (id, workspace_id, operation_id, operation_type, category_id, amount, position,
        refund_of_line_id)
     VALUES ($1, $2, $3, 'TRANSACTION', $4, $5, $6, $7)`,
    [
      id,
      ledger.workspaceId,
      line.operationId,
      ledger.categories[line.category],
      line.amount,
      line.position,
      line.refundOf ?? null,
    ],
  );
  return id;
}

/** The rows of a workspace in each workspace table, counted as the table owner. */
export async function countRows(
  database: TestDatabase,
  { context }: Pick<Ledger, 'context'>,
): Promise<Record<WorkspaceTable, number>> {
  const counts = Object.keys(WORKSPACE_TABLES).map(
    (table) => `(SELECT count(*)::int FROM ${table}) AS ${table}`,
  );
  const { rows } = await database.asOwner(context, (client) =>
    client.query<Record<WorkspaceTable, number>>(`SELECT ${counts.join(', ')}`),
  );
  const [row] = rows;
  if (row === undefined) {
    throw new Error('The count query returned no row.');
  }
  return row;
}

function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

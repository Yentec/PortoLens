import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';

import type { WorkspaceOwner } from './signed-in-user.js';
import type { TestDatabase } from './test-database.js';

interface AdjustedAccount {
  readonly id: string;
  readonly kind: string;
}

interface AdjustmentEntry {
  readonly date: string;
  readonly amount: string;
  readonly isVoided?: boolean;
}

/** Writes an adjustment of an account, the simplest operation: one entry, no line. */
export async function adjustAccount(
  database: TestDatabase,
  owner: WorkspaceOwner,
  account: AdjustedAccount,
  entry: AdjustmentEntry,
): Promise<void> {
  await database.asRuntime(owner, (client) => insertAdjustment(client, owner, account, entry));
}

/** The same, in a transaction of the test. */
export async function insertAdjustment(
  client: PoolClient,
  owner: WorkspaceOwner,
  account: AdjustedAccount,
  entry: AdjustmentEntry,
): Promise<void> {
  const operationId = uuidv7();
  await client.query(
    `INSERT INTO operation
         (id, workspace_id, type, created_by, updated_by, updated_at, voided_at, voided_by)
       VALUES ($1, $2, 'ADJUSTMENT', $3, $3, now(),
               CASE WHEN $4 THEN now() END, CASE WHEN $4 THEN $3::uuid END)`,
    [operationId, owner.workspaceId, owner.id, entry.isVoided === true],
  );
  await client.query(
    `INSERT INTO entry
         (id, workspace_id, operation_id, operation_type, account_id, account_kind, date, amount)
       VALUES ($1, $2, $3, 'ADJUSTMENT', $4, $5, $6, $7)`,
    [uuidv7(), owner.workspaceId, operationId, account.id, account.kind, entry.date, entry.amount],
  );
}

import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createLedger,
  insertEntry,
  insertOperation,
  type Ledger,
} from './support/ledger-fixtures.js';
import { useTestDatabase } from './support/test-database.js';

// The safety net of the ledger (ADR 0010): CHECK constraints, unique indexes, composite foreign
// keys and immediate triggers. Each case starts from a valid ledger, changes one thing as the
// application role, and expects the database to name the constraint it broke. The deferred
// structure check has its own file (operation-structure.int.spec.ts).

interface RejectionCase {
  readonly rule: string;
  readonly constraint: string;
  readonly change: (client: PoolClient, ledger: Ledger, other: Ledger) => Promise<unknown>;
}

const rejections: readonly RejectionCase[] = [
  // ─── workspace ───
  {
    rule: 'a workspace in another currency than EUR (prototype)',
    constraint: 'workspace_base_currency_prototype_check',
    change: (client, { workspaceId }) =>
      client.query(`UPDATE workspace SET base_currency = 'USD' WHERE id = $1`, [workspaceId]),
  },
  {
    rule: 'a blank workspace name',
    constraint: 'workspace_name_not_blank_check',
    change: (client, { workspaceId }) =>
      client.query(`UPDATE workspace SET name = '  ' WHERE id = $1`, [workspaceId]),
  },
  // ─── user ───
  {
    rule: 'an email already used',
    constraint: 'user_email_key',
    change: (client, { email }) =>
      client.query(`INSERT INTO "user" (id, email, updated_at) VALUES ($1, $2, now())`, [
        uuidv7(),
        email,
      ]),
  },
  {
    rule: 'an email with upper case, which could hide a duplicate',
    constraint: 'user_email_lowercase_check',
    change: (client, { email }) =>
      client.query(`INSERT INTO "user" (id, email, updated_at) VALUES ($1, $2, now())`, [
        uuidv7(),
        email.toUpperCase(),
      ]),
  },
  // ─── authentication (ADR 0030) ───
  {
    rule: 'a session token in clear',
    constraint: 'session_token_hashed_check',
    change: (client, { userId }) =>
      client.query(
        `INSERT INTO session (id, token, user_id, expires_at, updated_at)
         VALUES ($1, $2, $3, now(), now())`,
        // 32 letters and digits, like the tokens of Better Auth.
        [uuidv7(), 'a1B2'.repeat(8), userId],
      ),
  },
  {
    rule: 'a password reset token in clear',
    constraint: 'verification_identifier_hashed_check',
    change: (client, { userId }) =>
      client.query(
        `INSERT INTO verification (id, identifier, value, expires_at, updated_at)
         VALUES ($1, $2, $3, now(), now())`,
        // 15 + 28 = 43 characters, the length of a hash: only the colon gives it away.
        [uuidv7(), `reset-password:${'a1B2'.repeat(7)}`, userId],
      ),
  },
  {
    rule: 'a password hashed by the default scrypt of Better Auth',
    constraint: 'auth_account_password_argon2id_check',
    change: (client, { userId }) =>
      client.query(
        `INSERT INTO auth_account (id, account_id, provider_id, user_id, password, updated_at)
         VALUES ($1, $2::uuid::text, 'credential', $2::uuid, $3, now())`,
        // <salt>:<key>, in hexadecimal.
        [uuidv7(), userId, `${'0a'.repeat(16)}:${'0b'.repeat(64)}`],
      ),
  },
  {
    rule: 'a second password for the same user',
    constraint: 'auth_account_provider_id_account_id_key',
    change: (client, { userId }) =>
      client.query(
        `INSERT INTO auth_account (id, account_id, provider_id, user_id, updated_at)
         VALUES ($1, $3::uuid::text, 'credential', $3::uuid, now()),
                ($2, $3::uuid::text, 'credential', $3::uuid, now())`,
        [uuidv7(), uuidv7(), userId],
      ),
  },
  // ─── account ───
  {
    rule: 'M4: an account in another currency than EUR (prototype)',
    constraint: 'account_currency_prototype_check',
    change: (client, { workspaceId }) =>
      client.query(
        `INSERT INTO account (id, workspace_id, name, kind, currency, tracking_start_date, updated_at)
         VALUES ($1, $2, 'Dollars', 'CHECKING', 'USD', '2026-09-01', now())`,
        [uuidv7(), workspaceId],
      ),
  },
  {
    rule: 'a blank account name',
    constraint: 'account_name_not_blank_check',
    change: (client, { accounts }) =>
      client.query(`UPDATE account SET name = ' ' WHERE id = $1`, [accounts.checking]),
  },
  {
    rule: 'K1: an account name already used in the workspace, whatever its case',
    constraint: 'account_workspace_name_lower_key',
    change: (client, { accounts }) =>
      client.query(`UPDATE account SET name = 'CHECKING' WHERE id = $1`, [accounts.savings]),
  },
  {
    rule: 'an account version below 1',
    constraint: 'account_version_check',
    change: (client, { accounts }) =>
      client.query('UPDATE account SET version = 0 WHERE id = $1', [accounts.checking]),
  },
  {
    rule: 'A1: a change of currency',
    constraint: 'account_currency_immutable',
    change: (client, { accounts }) =>
      client.query(`UPDATE account SET currency = 'USD' WHERE id = $1`, [accounts.checking]),
  },
  {
    rule: 'A1: a change of kind once the account has entries',
    constraint: 'entry_workspace_id_account_id_account_kind_fkey',
    change: (client, { accounts }) =>
      client.query(`UPDATE account SET kind = 'SAVINGS' WHERE id = $1`, [accounts.checking]),
  },
  // ─── category ───
  {
    rule: 'a blank category name',
    constraint: 'category_name_not_blank_check',
    change: (client, { categories }) =>
      client.query(`UPDATE category SET name = '' WHERE id = $1`, [categories.health]),
  },
  {
    rule: 'K1: a category name already used in the workspace, whatever its case',
    constraint: 'category_workspace_name_lower_key',
    change: (client, { workspaceId }) =>
      client.query(
        `INSERT INTO category (id, workspace_id, name, kind, updated_at)
         VALUES ($1, $2, 'HEALTH', 'EXPENSE', now())`,
        [uuidv7(), workspaceId],
      ),
  },
  {
    rule: 'a category version below 1',
    constraint: 'category_version_check',
    change: (client, { categories }) =>
      client.query('UPDATE category SET version = 0 WHERE id = $1', [categories.health]),
  },
  // ─── operation ───
  {
    rule: 'a fixed charge that is not a transaction',
    constraint: 'operation_is_fixed_check',
    change: (client, { transfer }) =>
      client.query('UPDATE operation SET is_fixed = true WHERE id = $1', [transfer.operationId]),
  },
  {
    rule: 'a checkpoint on an operation that is not an adjustment',
    constraint: 'operation_checkpoint_check',
    change: (client, { groceries, checkpointId }) =>
      client.query('UPDATE operation SET checkpoint_id = $2 WHERE id = $1', [
        groceries.operationId,
        checkpointId,
      ]),
  },
  {
    rule: 'a voided operation without the user who voided it',
    constraint: 'operation_voided_check',
    change: (client, { groceries }) =>
      client.query('UPDATE operation SET voided_at = now() WHERE id = $1', [groceries.operationId]),
  },
  {
    rule: 'a voided opening',
    constraint: 'operation_opening_not_voided_check',
    change: (client, { opening, userId }) =>
      client.query('UPDATE operation SET voided_at = now(), voided_by = $2 WHERE id = $1', [
        opening.operationId,
        userId,
      ]),
  },
  {
    rule: 'an operation version below 1',
    constraint: 'operation_version_check',
    change: (client, { groceries }) =>
      client.query('UPDATE operation SET version = 0 WHERE id = $1', [groceries.operationId]),
  },
  {
    rule: 'a change of type once the operation has entries',
    constraint: 'entry_workspace_id_operation_id_operation_type_fkey',
    change: (client, { transfer }) =>
      client.query(`UPDATE operation SET type = 'TRANSACTION' WHERE id = $1`, [
        transfer.operationId,
      ]),
  },
  // ─── entry ───
  {
    rule: 'M1: a zero entry that is not an opening',
    constraint: 'entry_amount_non_zero_check',
    change: (client, { transfer }) =>
      client.query('UPDATE entry SET amount = 0 WHERE id = $1', [transfer.debitEntryId]),
  },
  {
    rule: 'M2: an entry amount with more than 2 decimals (prototype, EUR)',
    constraint: 'entry_amount_scale_prototype_check',
    change: (client, { transfer }) =>
      client.query('UPDATE entry SET amount = -300.001 WHERE id = $1', [transfer.debitEntryId]),
  },
  {
    rule: 'A3: a transaction on an investment account',
    constraint: 'entry_transaction_on_cash_account_check',
    change: (client, { groceries, accounts }) =>
      client.query(`UPDATE entry SET account_id = $2, account_kind = 'INVESTMENT' WHERE id = $1`, [
        groceries.entryId,
        accounts.investment,
      ]),
  },
  {
    rule: 'A3: an entry that misstates the kind of its account',
    constraint: 'entry_workspace_id_account_id_account_kind_fkey',
    change: (client, { groceries, accounts }) =>
      client.query(`UPDATE entry SET account_id = $2, account_kind = 'CHECKING' WHERE id = $1`, [
        groceries.entryId,
        accounts.investment,
      ]),
  },
  {
    rule: 'T2: an entry on the account of another workspace',
    constraint: 'entry_workspace_id_account_id_account_kind_fkey',
    change: (client, { groceries }, other) =>
      client.query('UPDATE entry SET account_id = $2 WHERE id = $1', [
        groceries.entryId,
        other.accounts.checking,
      ]),
  },
  {
    rule: 'O3: a transfer with the same account on both sides',
    constraint: 'entry_operation_id_account_id_key',
    change: (client, { transfer, accounts }) =>
      client.query(`UPDATE entry SET account_id = $2, account_kind = 'CHECKING' WHERE id = $1`, [
        transfer.creditEntryId,
        accounts.checking,
      ]),
  },
  {
    rule: 'a second workspace with the same owner (ADR 0035)',
    constraint: 'membership_one_workspace_per_owner_key',
    change: async (client, { userId }) => {
      const otherId = uuidv7();
      // Row-Level Security comes first: the request acts in the workspace that it creates.
      await client.query(`SELECT set_config('app.workspace_id', $1, true)`, [otherId]);
      await client.query(
        `INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Second', now())`,
        [otherId],
      );
      return client.query(
        `INSERT INTO membership (workspace_id, user_id, role) VALUES ($1, $2, 'OWNER')`,
        [otherId, userId],
      );
    },
  },
  {
    rule: 'O4: a second opening on the same account',
    constraint: 'entry_one_opening_per_account_key',
    change: async (client, ledger) => {
      const operationId = await insertOperation(client, ledger, 'OPENING');
      return insertEntry(client, ledger, {
        operationId,
        operationType: 'OPENING',
        account: 'checking',
        date: '2026-09-01',
        amount: '0',
      });
    },
  },
  // ─── line ───
  {
    rule: 'a line on an operation that is not a transaction',
    constraint: 'line_only_on_transaction_check',
    change: (client, { workspaceId, transfer, categories }) =>
      client.query(
        `INSERT INTO line
           (id, workspace_id, operation_id, operation_type, category_id, amount, position)
         VALUES ($1, $2, $3, 'TRANSFER', $4, -1, 0)`,
        [uuidv7(), workspaceId, transfer.operationId, categories.groceries],
      ),
  },
  {
    rule: 'a zero line',
    constraint: 'line_amount_non_zero_check',
    change: (client, { groceries }) =>
      client.query('UPDATE line SET amount = 0 WHERE id = $1', [groceries.lineIds[0]]),
  },
  {
    rule: 'M2: a line amount with more than 2 decimals (prototype, EUR)',
    constraint: 'line_amount_scale_prototype_check',
    change: (client, { groceries }) =>
      client.query('UPDATE line SET amount = -80.001 WHERE id = $1', [groceries.lineIds[0]]),
  },
  {
    rule: 'R1: a negative refund',
    constraint: 'line_refund_check',
    change: (client, { refund }) =>
      client.query('UPDATE line SET amount = -45 WHERE id = $1', [refund.lineId]),
  },
  {
    rule: 'R3: a line that refunds itself',
    constraint: 'line_refund_check',
    change: (client, { refund }) =>
      client.query('UPDATE line SET refund_of_line_id = id WHERE id = $1', [refund.lineId]),
  },
  {
    rule: 'P4: a refund in another category than its origin',
    constraint: 'line_workspace_id_refund_of_line_id_category_id_fkey',
    change: (client, { refund, categories }) =>
      client.query('UPDATE line SET category_id = $2 WHERE id = $1', [
        refund.lineId,
        categories.leisure,
      ]),
  },
  {
    rule: 'a negative line position',
    constraint: 'line_position_check',
    change: (client, { groceries }) =>
      client.query('UPDATE line SET position = -1 WHERE id = $1', [groceries.lineIds[0]]),
  },
  {
    rule: 'two lines of a transaction at the same position',
    constraint: 'line_operation_id_position_key',
    change: (client, { groceries }) =>
      client.query('UPDATE line SET position = 0 WHERE id = $1', [groceries.lineIds[1]]),
  },
  // ─── checkpoint ───
  {
    rule: 'a declared balance with more than 2 decimals (prototype, EUR)',
    constraint: 'checkpoint_balance_scale_prototype_check',
    change: (client, { checkpointId }) =>
      client.query('UPDATE checkpoint SET declared_balance = 545.661 WHERE id = $1', [
        checkpointId,
      ]),
  },
  {
    rule: 'a checkpoint version below 1',
    constraint: 'checkpoint_version_check',
    change: (client, { checkpointId }) =>
      client.query('UPDATE checkpoint SET version = 0 WHERE id = $1', [checkpointId]),
  },
  {
    rule: 'two checkpoints of an account on the same date',
    constraint: 'checkpoint_account_id_date_key',
    change: (client, { workspaceId, accounts, userId }) =>
      client.query(
        `INSERT INTO checkpoint (id, workspace_id, account_id, date, declared_balance, created_by)
         VALUES ($1, $2, $3, '2026-10-31', 0, $4)`,
        [uuidv7(), workspaceId, accounts.checking, userId],
      ),
  },
];

describe('ledger constraints', () => {
  const database = useTestDatabase();
  /** Another tenant, never changed: only T2 reads it. */
  let other: Ledger;

  beforeAll(async () => {
    other = await createLedger(database);
  });

  // A loop rather than it.each: Vitest truncates long $placeholders in test names.
  for (const { rule, constraint, change } of rejections) {
    it(`rejects ${rule} (${constraint})`, async () => {
      const ledger = await createLedger(database);

      const attempt = database.asRuntime(ledger.context, (client) => change(client, ledger, other));

      await expect(attempt).rejects.toMatchObject({ constraint });
    });
  }

  it('M1 accepts an opening balance of zero', async () => {
    const ledger = await createLedger(database);

    const saved = database.asRuntime(ledger.context, async (client) => {
      const operationId = await insertOperation(client, ledger, 'OPENING');
      await insertEntry(client, ledger, {
        operationId,
        operationType: 'OPENING',
        account: 'savings',
        date: '2026-09-01',
        amount: '0',
      });
    });

    await expect(saved).resolves.toBeUndefined();
  });

  it('A1 accepts a change of kind while the account has no entries', async () => {
    const ledger = await createLedger(database);

    const { rowCount } = await database.asRuntime(ledger.context, (client) =>
      client.query(`UPDATE account SET kind = 'SAVINGS' WHERE id = $1`, [
        ledger.accounts.investment,
      ]),
    );

    expect(rowCount).toBe(1);
  });

  // A CHECK constraint or a hand-written unique index (expression or partial) added by a future
  // migration fails here until a case above covers it.
  it('has a rejection case for every CHECK constraint and hand-written unique index', async () => {
    const { rows } = await database.asRuntime({}, (client) =>
      client.query<{ name: string }>(
        `SELECT conname AS name FROM pg_constraint
          WHERE contype = 'c' AND connamespace = 'public'::regnamespace
         UNION ALL
         SELECT index.relname FROM pg_index
           JOIN pg_class index ON index.oid = pg_index.indexrelid
          WHERE pg_index.indisunique
            AND (pg_index.indexprs IS NOT NULL OR pg_index.indpred IS NOT NULL)
            AND index.relnamespace = 'public'::regnamespace`,
      ),
    );
    const tested = new Set(rejections.map(({ constraint }) => constraint));

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map(({ name }) => name).filter((name) => !tested.has(name))).toEqual([]);
  });
});

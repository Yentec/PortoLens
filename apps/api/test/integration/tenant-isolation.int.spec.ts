import type { PoolClient } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  countRows,
  createLedger,
  type Ledger,
  WORKSPACE_TABLES,
  type WorkspaceTable,
} from './support/ledger-fixtures.js';
import { useTestDatabase } from './support/test-database.js';

// Row-Level Security on every workspace table (ADR 0009, ADR 0015): connected as app_runtime in
// the context of workspace A, the rows of workspace B can be neither read, changed nor created.
// A and B are full ledgers, created once: every write below is refused or changes no row.
//
// A refusal is SQLSTATE 42501 in both of its forms: the RLS policy (WITH CHECK) or a missing
// privilege (audit_event has no UPDATE nor DELETE, workspace no DELETE).

const TABLES = Object.entries(WORKSPACE_TABLES) as [WorkspaceTable, string][];

describe('T1: tenant isolation', () => {
  const database = useTestDatabase();
  let a: Ledger;
  let b: Ledger;
  let rowsOfB: Record<WorkspaceTable, number>;

  beforeAll(async () => {
    a = await createLedger(database);
    b = await createLedger(database);
    rowsOfB = await countRows(database, b);
  });

  /** Runs SQL as the application in the context of workspace A. */
  function asA<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return database.asRuntime(a.context, work);
  }

  it('covers every table under Row-Level Security', async () => {
    const { rows } = await database.asRuntime({}, (client) =>
      client.query<{ name: string }>(
        `SELECT relname AS name FROM pg_class
          WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p') AND relrowsecurity
          ORDER BY 1`,
      ),
    );

    expect(rows.map(({ name }) => name)).toEqual(Object.keys(WORKSPACE_TABLES).sort());
  });

  describe.each(TABLES)('%s', (table, column) => {
    const identifier = `"${table}"`;
    const tenant = `"${column}"`;

    it('shows the rows of its own workspace only', async () => {
      const { rows } = await asA((client) =>
        client.query(`SELECT DISTINCT ${tenant} AS workspace_id FROM ${identifier}`),
      );

      expect(rows).toEqual([{ workspace_id: a.workspaceId }]);
    });

    it('shows no row without a workspace context', async () => {
      const { rows } = await database.asRuntime({}, (client) =>
        client.query(`SELECT count(*)::int AS count FROM ${identifier}`),
      );

      expect(rows).toEqual([{ count: 0 }]);
    });

    it('changes no row of another workspace', async () => {
      for (const sql of [
        `UPDATE ${identifier} SET ${tenant} = ${tenant} WHERE ${tenant} = $1`,
        `DELETE FROM ${identifier} WHERE ${tenant} = $1`,
      ]) {
        const changed = await asA((client) => client.query(sql, [b.workspaceId])).then(
          ({ rowCount }) => rowCount,
          (error: unknown) => {
            expect(error).toMatchObject({ code: '42501' }); // no privilege
            return 0;
          },
        );
        expect(changed, sql).toBe(0);
      }

      expect((await countRows(database, b))[table]).toBe(rowsOfB[table]);
    });

    it('refuses to move a row to another workspace', async () => {
      const moved = asA((client) =>
        client.query(`UPDATE ${identifier} SET ${tenant} = $1 WHERE ${tenant} = $2`, [
          b.workspaceId,
          a.workspaceId,
        ]),
      );

      await expect(moved).rejects.toMatchObject({
        code: '42501',
        message: expect.stringMatching(
          /^(new row violates row-level security policy|permission denied) for table /,
        ) as unknown,
      });
    });

    it('refuses to create a row in another workspace', async () => {
      // A copy of a row of A with the workspace of B. PostgreSQL checks the policy before the
      // constraints, so the copied keys cannot fail first. The row type is qualified: pg_catalog
      // is searched first, and it has a geometric type named "line".
      const created = asA((client) =>
        client.query(
          `INSERT INTO ${identifier}
           SELECT (jsonb_populate_record(NULL::public.${identifier},
                     to_jsonb(source) || jsonb_build_object($1::text, $2::uuid))).*
             FROM ${identifier} AS source LIMIT 1`,
          [column, b.workspaceId],
        ),
      );

      await expect(created).rejects.toMatchObject({
        code: '42501',
        message: `new row violates row-level security policy for table "${table}"`,
      });
    });
  });
});

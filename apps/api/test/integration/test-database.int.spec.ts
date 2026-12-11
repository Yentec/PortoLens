import { v7 as uuidv7 } from 'uuid';
import { beforeAll, describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/test-database.js';

// Guards the test infrastructure itself: if one of these fails, the other integration tests
// prove nothing (a superuser bypasses RLS, a rollback skips the deferred triggers).
describe('integration test database', () => {
  const database = useTestDatabase();
  const userId = uuidv7();
  const workspaceId = uuidv7();
  const otherWorkspaceId = uuidv7();
  const accountId = uuidv7();

  beforeAll(async () => {
    await database.asOwner({ workspaceId: otherWorkspaceId }, (client) =>
      client.query(`INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Other', now())`, [
        otherWorkspaceId,
      ]),
    );
    await database.asOwner({ workspaceId }, async (client) => {
      await client.query(
        `INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Main', now())`,
        [workspaceId],
      );
      await client.query(
        `INSERT INTO account
           (id, workspace_id, name, kind, currency, tracking_start_date, updated_at)
         VALUES ($1, $2, 'Checking', 'CHECKING', 'EUR', '2026-09-01', now())`,
        [accountId, workspaceId],
      );
    });
  });

  it('runs the tested SQL as app_runtime, which cannot bypass RLS', async () => {
    const { rows } = await database.asRuntime({}, (client) =>
      client.query(
        `SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`,
      ),
    );

    expect(rows).toEqual([{ rolname: 'app_runtime', rolsuper: false, rolbypassrls: false }]);
  });

  it('prepares data as app_migrator, the table owner, also subject to RLS', async () => {
    const { rows } = await database.asOwner({}, (client) =>
      client.query(
        `SELECT current_user::text AS role, tableowner::text AS owner,
                (SELECT count(*)::int FROM account) AS visible
           FROM pg_tables WHERE schemaname = 'public' AND tablename = 'account'`,
      ),
    );

    expect(rows).toEqual([{ role: 'app_migrator', owner: 'app_migrator', visible: 0 }]);
  });

  it.each([
    ['visible from its own workspace', { workspaceId }, 1],
    ['hidden from another workspace', { workspaceId: otherWorkspaceId }, 0],
    ['hidden without a context, on a connection that had one', {}, 0],
  ])('makes a committed row %s', async (_, context, expected) => {
    const { rowCount } = await database.asRuntime(context, (client) =>
      client.query('SELECT id FROM account WHERE id = $1', [accountId]),
    );

    expect(rowCount).toBe(expected);
  });

  it('commits for real: the deferred triggers run', async () => {
    const operationWithoutEntry = database.asRuntime({ workspaceId, userId }, (client) =>
      client.query(
        `INSERT INTO operation (id, workspace_id, type, created_by, updated_by, updated_at)
         VALUES ($1, $2, 'TRANSACTION', $3, $3, now())`,
        [uuidv7(), workspaceId, userId],
      ),
    );

    await expect(operationWithoutEntry).rejects.toMatchObject({
      constraint: 'operation_structure',
    });
  });

  it('fails when a test swallows an SQL error, since nothing was committed', async () => {
    const swallowed = database.asRuntime({ workspaceId }, async (client) => {
      await client.query('SELECT 1 / 0').catch(() => undefined);
    });

    await expect(swallowed).rejects.toThrow('Nothing was committed');
  });
});

import { v7 as uuidv7 } from 'uuid';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/test-database.js';

describe('audit log', () => {
  const database = useTestDatabase();

  async function createAuditedWorkspace(): Promise<string> {
    const workspaceId = uuidv7();
    const userId = uuidv7();
    await database.asRuntime({ workspaceId, userId }, async (client) => {
      await client.query(
        `INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Audited', now())`,
        [workspaceId],
      );
      await client.query(
        `INSERT INTO audit_event (id, workspace_id, actor_user_id, action, entity_type, entity_id)
         VALUES ($1, $2, $3, 'workspace.created', 'workspace', $2)`,
        [uuidv7(), workspaceId, userId],
      );
    });
    return workspaceId;
  }

  // Cascades run with the rights of the table owner: without DELETE on audit_event, the
  // application could still erase the log by deleting the workspace.
  it.each([
    [
      'change an event',
      `UPDATE audit_event SET action = 'x' WHERE workspace_id = $1`,
      'audit_event',
    ],
    ['delete an event', 'DELETE FROM audit_event WHERE workspace_id = $1', 'audit_event'],
    ['delete the workspace, which cascades', 'DELETE FROM workspace WHERE id = $1', 'workspace'],
  ])('does not let the application %s', async (_, sql, table) => {
    const workspaceId = await createAuditedWorkspace();

    const attempt = database.asRuntime({ workspaceId }, (client) =>
      client.query(sql, [workspaceId]),
    );

    await expect(attempt).rejects.toThrow(`permission denied for table ${table}`);
    const { rows } = await database.asRuntime({ workspaceId }, (client) =>
      client.query('SELECT action FROM audit_event'),
    );
    expect(rows).toEqual([{ action: 'workspace.created' }]);
  });

  it('keeps events unchanged even for the table owner', async () => {
    const workspaceId = await createAuditedWorkspace();

    const attempt = database.asOwner({ workspaceId }, (client) =>
      client.query(`UPDATE audit_event SET action = 'x' WHERE workspace_id = $1`, [workspaceId]),
    );

    await expect(attempt).rejects.toMatchObject({ constraint: 'audit_event_append_only' });
  });
});

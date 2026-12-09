import { v7 as uuidv7 } from 'uuid';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/test-database.js';

describe('user deletion', () => {
  const database = useTestDatabase();

  async function createUser(): Promise<string> {
    const userId = uuidv7();
    await database.asRuntime({}, (client) =>
      client.query(`INSERT INTO "user" (id, email, updated_at) VALUES ($1, $2, now())`, [
        userId,
        `${userId}@example.test`,
      ]),
    );
    return userId;
  }

  async function createWorkspaceOwnedBy(userId: string): Promise<string> {
    const workspaceId = uuidv7();
    await database.asRuntime({ workspaceId, userId }, async (client) => {
      await client.query(
        `INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Owned', now())`,
        [workspaceId],
      );
      await client.query(
        `INSERT INTO membership (workspace_id, user_id, role) VALUES ($1, $2, 'OWNER')`,
        [workspaceId, userId],
      );
    });
    return workspaceId;
  }

  // "user" has no RLS and cascades bypass it: one DELETE would remove the memberships of the user
  // in every workspace, whatever the workspace of the request.
  it('is refused to the application, which keeps the memberships in every workspace', async () => {
    const userId = await createUser();
    const workspaceIds = [
      await createWorkspaceOwnedBy(userId),
      await createWorkspaceOwnedBy(userId),
    ];

    const attempt = database.asRuntime({ workspaceId: uuidv7(), userId: uuidv7() }, (client) =>
      client.query('DELETE FROM "user" WHERE id = $1', [userId]),
    );

    await expect(attempt).rejects.toThrow('permission denied for table user');
    const { rows } = await database.asRuntime({ userId }, (client) =>
      client.query('SELECT workspace_id FROM membership ORDER BY workspace_id'),
    );
    expect(rows).toEqual(workspaceIds.map((id) => ({ workspace_id: id })));
  });
});

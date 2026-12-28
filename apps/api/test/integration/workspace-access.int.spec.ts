import type { NestExpressApplication } from '@nestjs/platform-express';
import { meResponseSchema } from '@portolens/contracts';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { RequestContext } from '../../src/modules/platform/application/request-context.js';
import { UnauthenticatedError } from '../../src/modules/platform/application/unauthenticated.error.js';
import { GetMe } from '../../src/modules/workspace/application/get-me.js';
import { expectProblem } from '../support/expect-problem.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { type SignedInUser, signInNewUser } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';

describe('workspaces of the user (ADR 0034)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
    // Nobody belongs to several workspaces yet (ADR 0035), but access must already work for them.
    await database.asOwner({}, (client) =>
      client.query('DROP INDEX membership_one_workspace_per_owner_key'),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string, { cookie }: SignedInUser) =>
    request(app.getHttpServer()).get(path).set('Cookie', cookie);

  const getWorkspace = (workspaceId: string, user: SignedInUser) =>
    get(`/api/probe/workspaces/${workspaceId}`, user);

  /** A workspace and its owner, created that many days ago. */
  async function createWorkspace(owner: SignedInUser, daysAgo = 0): Promise<string> {
    const workspaceId = uuidv7();
    await database.asRuntime({ workspaceId, userId: owner.id }, async (client) => {
      await client.query(
        `INSERT INTO workspace (id, name, updated_at) VALUES ($1, 'Household', now())`,
        [workspaceId],
      );
      await client.query(
        `INSERT INTO membership (workspace_id, user_id, role, created_at)
         VALUES ($1, $2, 'OWNER', now() - make_interval(days => $3))`,
        [workspaceId, owner.id, daysAgo],
      );
    });
    return workspaceId;
  }

  describe('WorkspaceMemberGuard', () => {
    it('lets a member act in the workspace of the path, and see no other one', async () => {
      const user = await signInNewUser(app, database);
      const workspaceId = await createWorkspace(user);
      await createWorkspace(user); // another one of the same user, which must stay invisible

      const response = await getWorkspace(workspaceId, user);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        tenant: { workspaceId, userId: user.id },
        workspaces: [{ id: workspaceId, name: 'Household' }],
      });
    });

    it('answers the workspace of someone else exactly like one that does not exist', async () => {
      const user = await signInNewUser(app, database);
      await createWorkspace(user);
      const other = await signInNewUser(app, database);
      const otherWorkspaceId = await createWorkspace(other);

      const ofSomeoneElse = await getWorkspace(otherWorkspaceId, user);
      const unknown = await getWorkspace(uuidv7(), user);
      const malformed = await getWorkspace('not-a-uuid', user);

      for (const response of [ofSomeoneElse, unknown, malformed]) {
        expectProblem(response, 404, 'NOT_FOUND');
        expect({ ...response.body, requestId: '' }).toEqual({ ...unknown.body, requestId: '' });
      }
      // Guards the test itself: this workspace does exist.
      expect((await getWorkspace(otherWorkspaceId, other)).status).toBe(200);
    });

    it('keeps the identifier of the database, whatever the case of the one received', async () => {
      const user = await signInNewUser(app, database);
      const workspaceId = await createWorkspace(user);

      const response = await getWorkspace(workspaceId.toUpperCase(), user);

      expect(response.body).toMatchObject({ tenant: { workspaceId } });
    });

    it('never mixes the workspaces of requests that arrive together', async () => {
      const members = await Promise.all(
        [1, 2, 3].map(async () => {
          const user = await signInNewUser(app, database);
          return { user, workspaceId: await createWorkspace(user) };
        }),
      );
      const requests = Array.from({ length: 5 }, () => members).flat();

      const responses = await Promise.all(
        requests.map(({ user, workspaceId }) => getWorkspace(workspaceId, user)),
      );

      expect(responses.map(({ body }) => body as unknown)).toEqual(
        requests.map(({ user, workspaceId }) => ({
          tenant: { workspaceId, userId: user.id },
          workspaces: [{ id: workspaceId, name: 'Household' }],
        })),
      );
    });

    it('closes the workspace as soon as the user is no longer a member', async () => {
      const user = await signInNewUser(app, database);
      const workspaceId = await createWorkspace(user);
      expect((await getWorkspace(workspaceId, user)).status).toBe(200);

      await database.asRuntime({ workspaceId }, (client) => client.query('DELETE FROM membership'));

      expectProblem(await getWorkspace(workspaceId, user), 404, 'NOT_FOUND');
    });
  });

  describe('GET /api/v1/me', () => {
    it('tells who is signed in, and their workspaces only, the oldest first', async () => {
      const user = await signInNewUser(app, database);
      const newest = await createWorkspace(user, 1);
      const oldest = await createWorkspace(user, 2);
      await createWorkspace(await signInNewUser(app, database));

      const response = await get('/api/v1/me', user);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        user: { id: user.id, email: user.email },
        workspaces: [
          { id: oldest, role: 'OWNER' },
          { id: newest, role: 'OWNER' },
        ],
      });
      expect(meResponseSchema.parse(response.body)).toEqual(response.body);
    });

    it('answers without any workspace before the user has created one', async () => {
      const user = await signInNewUser(app, database);

      const response = await get('/api/v1/me', user);

      expect(response.body).toEqual({ user: { id: user.id, email: user.email }, workspaces: [] });
    });

    it('is refused when the account was deleted right after the session was read', async () => {
      const reading = app
        .get(RequestContext)
        .run({ requestId: uuidv7(), userId: uuidv7() }, () =>
          app.get(GetMe, { strict: false }).execute(),
        );

      await expect(reading).rejects.toThrow(UnauthenticatedError);
    });
  });
});

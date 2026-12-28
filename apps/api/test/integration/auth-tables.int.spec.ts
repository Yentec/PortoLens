import { createHash, randomBytes } from 'node:crypto';
import { v7 as uuidv7 } from 'uuid';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/test-database.js';

// Authentication tables (ADR 0030). What they refuse is tested with the other constraints
// (ledger-constraints.int.spec.ts), the privileges in the schema lint.

const PASSWORD_HASH = `$argon2id$v=19$m=19456,t=2,p=1$${'c2FsdA'.repeat(3)}$${'dGFn'.repeat(10)}`;

describe('authentication tables', () => {
  const database = useTestDatabase();

  /** A user with a password, a session and a pending password reset, written as app_runtime. */
  async function createSignedInUser(): Promise<string> {
    const userId = uuidv7();
    const sha256 = (text: string) => createHash('sha256').update(text).digest('base64url');
    await database.asRuntime({}, async (client) => {
      await client.query(`INSERT INTO "user" (id, email, updated_at) VALUES ($1, $2, now())`, [
        userId,
        `${userId}@example.test`,
      ]);
      await client.query(
        `INSERT INTO auth_account (id, account_id, provider_id, user_id, password, updated_at)
         VALUES ($1, $2::uuid::text, 'credential', $2::uuid, $3, now())`,
        [uuidv7(), userId, PASSWORD_HASH],
      );
      await client.query(
        `INSERT INTO session (id, token, user_id, expires_at, updated_at)
         VALUES ($1, $2, $3, now() + interval '7 days', now())`,
        [uuidv7(), sha256(randomBytes(24).toString('base64url')), userId],
      );
      await client.query(
        `INSERT INTO verification (id, identifier, value, expires_at, updated_at)
         VALUES ($1, $2, $3, now() + interval '1 hour', now())`,
        [uuidv7(), sha256(`reset-password:${randomBytes(18).toString('base64url')}`), userId],
      );
    });
    return userId;
  }

  it('accept hashed tokens and argon2id passwords, and start a user unverified', async () => {
    // Several tokens: a hash in base64url may hold "-" and "_", which a CHECK could forget.
    const userIds = await Promise.all(Array.from({ length: 10 }, createSignedInUser));

    const { rows } = await database.asRuntime({}, (client) =>
      client.query('SELECT name, email_verified, image FROM "user" WHERE id = $1', [userIds[0]]),
    );
    expect(rows).toEqual([{ name: '', email_verified: false, image: null }]);
  });

  it('lose the sessions and the passwords of a user who is purged, and of no one else', async () => {
    const purged = await createSignedInUser();
    const kept = await createSignedInUser();

    // Purging is the job of app_maintenance (lot 11): the owner stands for it here.
    await database.asOwner({}, (client) =>
      client.query('DELETE FROM "user" WHERE id = $1', [purged]),
    );

    const { rows } = await database.asRuntime({}, (client) =>
      client.query<{ user_id: string }>(
        `SELECT user_id FROM session WHERE user_id = ANY ($1)
         UNION ALL
         SELECT user_id FROM auth_account WHERE user_id = ANY ($1)`,
        [[purged, kept]],
      ),
    );
    expect(rows).toEqual([{ user_id: kept }, { user_id: kept }]);
  });
});

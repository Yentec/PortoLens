import { expect, vi } from 'vitest';

import type { TestDatabase } from './test-database.js';

/**
 * Waits until `count` requests are held by the row that the test keeps locked. Requests sent together
 * do not overlap for sure: without this, a test of a lock passes without the lock.
 */
export async function waitForLocks(database: TestDatabase, count: number): Promise<void> {
  await vi.waitFor(
    async () => {
      const { rows } = await database.asRuntime({}, (client) =>
        client.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        ),
      );
      expect(rows[0]?.count).toBe(count);
    },
    { timeout: 4_000, interval: 20 },
  );
}

import { Injectable } from '@nestjs/common';

import { CurrentTransaction } from '../application/current-transaction.js';
import { RequestContext } from '../application/request-context.js';

export interface StoredResponse {
  readonly requestHash: string;
  readonly status: number;
  readonly body: unknown;
}

/**
 * Responses already given under an idempotency key (ADR 0023), in the transaction of the request:
 * a key is committed with the writes it stands for, or not at all.
 */
@Injectable()
export class IdempotencyStore {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
  ) {}

  /**
   * Reserves the key until the end of the transaction. False when another request holds it.
   * Call it before `find`, in its own statement: once the lock is taken, `find` sees the response
   * committed by the previous holder.
   */
  async lock(key: string): Promise<boolean> {
    const { workspaceId } = this.requestContext.tenant;
    const rows = await this.transaction.client.$queryRaw<{ locked: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(
        hashtextextended(${`idempotency:${workspaceId}:${key}`}, 0)
      ) AS locked`;
    return rows[0]?.locked === true;
  }

  /** The response given under this key, unless it has expired. */
  async find(key: string): Promise<StoredResponse | undefined> {
    const { workspaceId } = this.requestContext.tenant;
    const rows = await this.transaction.client.$queryRaw<StoredResponse[]>`
      SELECT request_hash AS "requestHash", response_status AS status, response_body AS body
        FROM idempotency_key
       WHERE workspace_id = ${workspaceId}::uuid AND key = ${key} AND expires_at > now()`;
    return rows[0];
  }

  /** Replaces an expired response: the lock and `find` exclude any other. */
  async save(key: string, { requestHash, status, body }: StoredResponse): Promise<void> {
    const { workspaceId } = this.requestContext.tenant;
    await this.transaction.client.$executeRaw`
      INSERT INTO idempotency_key
        (workspace_id, key, request_hash, response_status, response_body, expires_at)
      VALUES (${workspaceId}::uuid, ${key}, ${requestHash}, ${status},
              ${JSON.stringify(body ?? null)}::jsonb, now() + interval '24 hours')
      ON CONFLICT (workspace_id, key) DO UPDATE
        SET request_hash = excluded.request_hash, response_status = excluded.response_status,
            response_body = excluded.response_body, created_at = excluded.created_at,
            expires_at = excluded.expires_at`;
  }
}

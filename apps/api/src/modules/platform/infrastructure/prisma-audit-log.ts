import { Injectable } from '@nestjs/common';

import { type AuditEntry, AuditLog, entityTypeOf } from '../application/audit-log.js';
import { CurrentTransaction } from '../application/current-transaction.js';
import { IdGenerator } from '../application/id-generator.js';
import { RequestContext } from '../application/request-context.js';

/** Appends to `audit_event`, which the database keeps append-only (ADR 0010). */
@Injectable()
export class PrismaAuditLog extends AuditLog {
  constructor(
    private readonly transaction: CurrentTransaction,
    private readonly requestContext: RequestContext,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  async record({ action, entityId, before, after }: AuditEntry): Promise<void> {
    const entityType = entityTypeOf(action);
    const { requestId, tenant } = this.requestContext;
    // occurred_at is the start of the transaction, the same for all its events: ids order them.
    await this.transaction.client.$executeRaw`
      INSERT INTO audit_event
        (id, workspace_id, actor_user_id, action, entity_type, entity_id, before, after, request_id)
      VALUES (${this.ids.next()}::uuid, ${tenant.workspaceId}::uuid, ${tenant.userId}::uuid,
              ${action}, ${entityType}, ${entityId}::uuid,
              ${toJson(before)}::jsonb, ${toJson(after)}::jsonb, ${requestId})`;
  }
}

/** SQL NULL when there is no snapshot: JSON `null` would be a value. */
function toJson(snapshot: object | undefined): string | null {
  return snapshot === undefined ? null : JSON.stringify(snapshot);
}

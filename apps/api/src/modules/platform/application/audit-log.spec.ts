import { describe, expect, it } from 'vitest';

import { type AuditAction, entityTypeOf, InvalidAuditActionError } from './audit-log.js';

describe('entityTypeOf', () => {
  it.each<[AuditAction, string]>([
    ['operation.voided', 'operation'],
    ['operation.refund_linked', 'operation'],
    ['fixed_charge.created', 'fixed_charge'],
  ])('reads the entity of %s', (action, entityType) => {
    expect(entityTypeOf(action)).toBe(entityType);
  });

  it.each<[string, AuditAction]>([
    ['no entity', '.created'],
    ['no verb', 'operation.'],
    ['upper case', 'Operation.Created'],
    ['a third part', 'ledger.operation.created'],
    ['spaces', 'operation. created'],
    ['a line break', 'operation.created\n'],
  ])('refuses an action with %s', (_label, action) => {
    expect(() => entityTypeOf(action)).toThrow(InvalidAuditActionError);
  });
});

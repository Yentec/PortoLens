import { describe, expect, it } from 'vitest';

import { DomainError } from './domain-error.js';

class LedgerRuleError extends DomainError<'LEDGER_RULE'> {}

describe('DomainError', () => {
  it('gives its code and params to the subclasses and is a regular Error', () => {
    const error = new LedgerRuleError('LEDGER_RULE', 'A rule is broken.', { limit: 3 });

    expect(error).toBeInstanceOf(DomainError);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('LEDGER_RULE');
    expect(error.params).toEqual({ limit: 3 });
    expect(error.message).toBe('A rule is broken.');
  });

  it('defaults to empty params', () => {
    expect(new LedgerRuleError('LEDGER_RULE', 'A rule is broken.').params).toEqual({});
  });
});

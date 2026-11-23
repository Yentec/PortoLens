import { currencyScale, isCurrency } from '@portolens/primitives';
import { describe, expect, it } from 'vitest';

/**
 * Guards the workspace link: tests read @portolens/primitives from its TypeScript
 * sources through the "@portolens/source" export condition (see vitest.config.ts),
 * so they never depend on a stale or missing dist/ build. If the condition is
 * dropped, this test fails on the import instead of a domain test failing later.
 */
describe('@portolens/primitives link', () => {
  it('resolves the package from its sources', () => {
    expect(isCurrency('EUR')).toBe(true);
    expect(currencyScale('EUR')).toBe(2);
  });
});

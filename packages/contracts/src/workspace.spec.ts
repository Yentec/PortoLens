import { describe, expect, it } from 'vitest';

import { createWorkspaceRequestSchema, workspaceResponseSchema } from './workspace.js';

const REQUEST = { name: 'Household', timezone: 'Europe/Paris', language: 'fr' };

describe('createWorkspaceRequestSchema (ADR 0035)', () => {
  it.each([1, 100])('accepts a name of %i characters', (length) => {
    const request = { ...REQUEST, name: 'x'.repeat(length) };

    expect(createWorkspaceRequestSchema.parse(request)).toEqual(request);
  });

  it('removes the spaces around the name, and does not count them', () => {
    const name = `  ${'x'.repeat(100)} `;

    expect(createWorkspaceRequestSchema.parse({ ...REQUEST, name }).name).toBe('x'.repeat(100));
  });

  it.each([
    ['a name made of spaces', { name: '   ' }, ['name'], 'too_small'],
    ['a name of 101 characters', { name: 'x'.repeat(101) }, ['name'], 'too_big'],
    [
      'a time zone that a browser does not know',
      { timezone: 'Etc/Unknown' },
      ['timezone'],
      'custom',
    ],
    ['an offset instead of a time zone', { timezone: '+01:00' }, ['timezone'], 'custom'],
    ['a language that is not translated', { language: 'de' }, ['language'], 'invalid_value'],
    ['no language', { language: undefined }, ['language'], 'invalid_value'],
    ['a currency, which nobody chooses yet', { baseCurrency: 'USD' }, [], 'unrecognized_keys'],
  ])('refuses %s', (_label, change, path, code) => {
    const { error } = createWorkspaceRequestSchema.safeParse({ ...REQUEST, ...change });

    expect(error?.issues).toMatchObject([{ path, code }]);
  });
});

describe('workspaceResponseSchema (ADR 0035)', () => {
  const WORKSPACE = {
    id: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10',
    name: 'Household',
    baseCurrency: 'EUR',
    timezone: 'Europe/Paris',
  };

  it('accepts a workspace', () => {
    expect(workspaceResponseSchema.parse(WORKSPACE)).toEqual(WORKSPACE);
  });

  it.each([
    ['a currency that the web application cannot format', { baseCurrency: 'USD' }],
    ['a time zone that the web application does not know', { timezone: 'Mars/Olympus' }],
  ])('refuses %s', (_label, change) => {
    expect(workspaceResponseSchema.safeParse({ ...WORKSPACE, ...change }).success).toBe(false);
  });
});

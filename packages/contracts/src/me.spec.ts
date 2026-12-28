import { describe, expect, it } from 'vitest';

import { meResponseSchema } from './me.js';

const ID = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10';
const ME = {
  user: { id: ID, email: 'user@example.test' },
  workspaces: [{ id: ID, role: 'OWNER' }],
};

describe('meResponseSchema (ADR 0034)', () => {
  it.each([
    ['a user with a workspace', ME],
    ['a user who has not created one yet', { ...ME, workspaces: [] }],
  ])('accepts %s', (_label, me) => {
    expect(meResponseSchema.parse(me)).toEqual(me);
  });

  it.each([
    ['no user', { ...ME, user: undefined }],
    ['no list of workspaces', { user: ME.user }],
    [
      'a role that the web application does not know',
      { ...ME, workspaces: [{ id: ID, role: 'GUEST' }] },
    ],
  ])('refuses %s', (_label, me) => {
    expect(meResponseSchema.safeParse(me).success).toBe(false);
  });
});

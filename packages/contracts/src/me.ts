import { z } from 'zod';

import { idSchema } from './id.js';

/** What a member may do in a workspace: everything, in the prototype (ADR 0009). */
export const MEMBER_ROLES = ['OWNER'] as const;

export type MemberRole = (typeof MEMBER_ROLES)[number];

/**
 * `GET /api/v1/me` (ADR 0034): who is signed in, and the workspaces to choose from, the oldest first.
 * None before the user has created one. Their names come with each workspace.
 */
export const meResponseSchema = z.object({
  user: z.object({ id: idSchema, email: z.email() }),
  workspaces: z.array(z.object({ id: idSchema, role: z.enum(MEMBER_ROLES) })),
});

export type MeResponse = z.infer<typeof meResponseSchema>;

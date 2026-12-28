import { CURRENCIES, isTimeZone } from '@portolens/primitives';
import { z } from 'zod';

import { idSchema } from './id.js';
import { languageSchema } from './language.js';

/** Length of the name of a workspace, in characters, without the spaces around it. */
export const WORKSPACE_NAME_LENGTH = { min: 1, max: 100 } as const;

const { min, max } = WORKSPACE_NAME_LENGTH;

/**
 * `POST /api/v1/workspaces` (ADR 0035): 201 and the workspace, whose user is the owner. 409
 * WORKSPACE_ALREADY_EXISTS when they own one already. The language is the one of the default categories,
 * which are ordinary categories afterwards (ADR 0006).
 */
export const createWorkspaceRequestSchema = z.strictObject({
  name: z.string().trim().min(min).max(max),
  /** IANA name, such as `Europe/Paris`: it tells which day is today in this workspace (ADR 0005). */
  timezone: z.string().refine(isTimeZone),
  language: languageSchema,
});

export type CreateWorkspaceRequest = z.infer<typeof createWorkspaceRequestSchema>;

/** `GET /api/v1/workspaces/:workspaceId` (ADR 0035). */
export const workspaceResponseSchema = z.object({
  id: idSchema,
  name: z.string(),
  baseCurrency: z.enum(CURRENCIES),
  timezone: z.string().refine(isTimeZone),
});

export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;

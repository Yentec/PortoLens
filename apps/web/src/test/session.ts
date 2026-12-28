import type { MeResponse, WorkspaceResponse } from '@portolens/contracts';

import { problemResponse } from './problem-response';

const ME: MeResponse = {
  user: { id: '01a28e7a-fabf-772f-92bb-ad9e432302b9', email: 'user@example.test' },
  workspaces: [],
};

export const WORKSPACE: WorkspaceResponse = {
  id: '01a28e7a-fabf-772f-92bb-ad9e432302ba',
  name: 'Household',
  baseCurrency: 'EUR',
  timezone: 'Europe/Paris',
};

/** Answers of `GET /api/v1/me`: a user who has no workspace yet, or one, or nobody. */
export const signedIn = () => Response.json(ME);
export const signedInWithWorkspace = () =>
  Response.json({ ...ME, workspaces: [{ id: WORKSPACE.id, role: 'OWNER' }] } satisfies MeResponse);
export const noSession = () => problemResponse(401, 'UNAUTHENTICATED');

/** Answers of the routes that return no body: the work is done, or an email will follow. */
export const done = () => new Response(null, { status: 204 });
export const accepted = () => new Response(null, { status: 202 });

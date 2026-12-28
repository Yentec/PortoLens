import type { MeResponse } from '@portolens/contracts';

import { problemResponse } from './problem-response';

const ME: MeResponse = {
  user: { id: '01a28e7a-fabf-772f-92bb-ad9e432302b9', email: 'user@example.test' },
  workspaces: [],
};

/** Answers of `GET /api/v1/me`. */
export const signedIn = () => Response.json(ME);
export const noSession = () => problemResponse(401, 'UNAUTHENTICATED');

/** Answers of the routes that return no body: the work is done, or an email will follow. */
export const done = () => new Response(null, { status: 204 });
export const accepted = () => new Response(null, { status: 202 });

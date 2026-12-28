import { ApiError } from '../../api/api-errors';

/** Whether a call failed because there is no session, or no more. An outage is not that. */
export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'UNAUTHENTICATED';
}

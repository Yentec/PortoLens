import { ApiError, ApiUnreachableError } from './api-errors';

/**
 * Whether TanStack Query reads again after a failure: once, and only if the same request may work
 * a moment later. A refused request (4xx) or an answer that breaks its contract would fail again.
 */
export function retryQuery(failureCount: number, error: Error): boolean {
  const mayWorkLater =
    error instanceof ApiUnreachableError || (error instanceof ApiError && error.status >= 500);
  return mayWorkLater && failureCount === 0;
}

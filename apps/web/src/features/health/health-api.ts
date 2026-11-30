import { type HealthResponse, healthResponseSchema } from '@portolens/contracts';

/**
 * Calls `GET /api/health` and validates the response against the shared contract (ADR 0018):
 * the web app never trusts the API blindly, so a body of another shape is an error here
 * instead of `undefined` values further down.
 */
export async function fetchHealth(signal: AbortSignal): Promise<HealthResponse> {
  const response = await fetch('/api/health', { signal });
  if (!response.ok) {
    throw new Error(`Health check failed with HTTP ${response.status}`);
  }
  return healthResponseSchema.parse(await response.json());
}

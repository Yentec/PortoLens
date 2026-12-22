import { type HealthResponse, healthResponseSchema } from '@portolens/contracts';

import { apiFetch } from '../../api/api-fetch';

/** `GET /api/health`: tells whether the API answers. */
export function fetchHealth(signal: AbortSignal): Promise<HealthResponse> {
  return apiFetch(healthResponseSchema, '/api/health', { signal });
}

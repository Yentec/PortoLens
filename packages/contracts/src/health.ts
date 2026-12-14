import { z } from 'zod';

/**
 * `GET /api/health`: liveness of the API process.
 *
 * Response schemas use `z.object`, which drops unknown properties instead of rejecting them:
 * the API may add a field without breaking a web app that does not know it yet, while every
 * field the web app reads is still checked.
 */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/**
 * `GET /api/health/ready`: the API can serve requests, its database answers.
 * Otherwise the response is a Problem Details one, 503 SERVICE_UNAVAILABLE.
 */
export const readinessResponseSchema = z.object({
  status: z.literal('ready'),
});

export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;

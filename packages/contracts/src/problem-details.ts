import { z } from 'zod';

import { ERROR_CODES } from './error-codes.js';

/** Media type of every error response (RFC 9457). */
export const PROBLEM_DETAILS_MEDIA_TYPE = 'application/problem+json';

/**
 * Body of every error response of the API: Problem Details (RFC 9457, ADR 0019).
 *
 * `code` and `params` are extension members: the web app translates `errors.<CODE>` with `params`
 * as interpolation values. There is no `detail`: it would be display text (ADR 0014).
 */
export const problemDetailsSchema = z.object({
  // The problem has no meaning beyond its HTTP status and `code`: RFC 9457 §4.2.1.
  type: z.literal('about:blank'),
  /** Standard phrase of the HTTP status, as `about:blank` requires. Never shown to the user. */
  title: z.string(),
  status: z.int().min(400).max(599),
  code: z.enum(ERROR_CODES),
  /** Always present, empty when the message needs no value (ADR 0012). */
  params: z.record(z.string(), z.union([z.string(), z.number()])),
});

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

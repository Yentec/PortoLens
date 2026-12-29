import { z } from 'zod';

/**
 * Version of an entity, which grows by one with each change (ADR 0038). The API also sends it as the
 * `ETag` of the entity, and a request that changes the entity gives it back: `If-Match: "3"`.
 */
export const versionSchema = z.int().min(1);

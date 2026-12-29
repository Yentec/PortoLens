import { z } from 'zod';

import { idSchema } from './id.js';
import { nameSchema } from './name.js';
import { versionSchema } from './version.js';

/** The kind carries the budget meaning of a category, not the sign of its amounts (ADR 0006). */
export const CATEGORY_KINDS = ['INCOME', 'EXPENSE'] as const;

export type CategoryKind = (typeof CATEGORY_KINDS)[number];

const categoryKindSchema = z.enum(CATEGORY_KINDS);

/**
 * `POST /api/v1/workspaces/:workspaceId/categories` (ADR 0040): 201 and the category. 409
 * CATEGORY_NAME_TAKEN or ARCHIVED_CATEGORY_NAME_TAKEN when another one has this name, whatever its case.
 *
 * `PUT …/categories/:categoryId`, with `If-Match`: 200 and the category. The same 409, and 422
 * CATEGORY_KIND_LOCKED when the kind changes although the category is used.
 */
export const categoryRequestSchema = z.strictObject({
  name: nameSchema,
  kind: categoryKindSchema,
});

export type CategoryRequest = z.infer<typeof categoryRequestSchema>;

export const categoryResponseSchema = z.object({
  id: idSchema,
  name: z.string(),
  kind: categoryKindSchema,
  /** An archived category is no longer offered for new operations. Null when it is not archived. */
  archivedAt: z.iso.datetime().nullable(),
  version: versionSchema,
});

export type CategoryResponse = z.infer<typeof categoryResponseSchema>;

/**
 * `GET /api/v1/workspaces/:workspaceId/categories` (ADR 0040): all of them, archived ones included, in
 * the order of their names.
 */
export const categoriesResponseSchema = z.object({ items: z.array(categoryResponseSchema) });

export type CategoriesResponse = z.infer<typeof categoriesResponseSchema>;

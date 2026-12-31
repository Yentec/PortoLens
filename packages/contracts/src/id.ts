import { z } from 'zod';

/**
 * Identifier of a resource, in a path or a body: a UUID in its hyphenated form. The API generates
 * UUIDv7 (ADR 0005), but any version is accepted: an identifier that names nothing is answered as
 * unknown anyway. In a path, an invalid one answers 404 NOT_FOUND, like an unknown resource
 * (ADR 0028).
 *
 * Always in lower case once read, as the database writes it: the same identifier in capitals would look like
 * another one (ADR 0045).
 */
export const idSchema = z.uuid().toLowerCase();

export type Id = z.infer<typeof idSchema>;

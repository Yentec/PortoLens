/**
 * The request names a resource that does not exist, or that the caller cannot see: the API
 * answers 404 NOT_FOUND (`platform/http/problem.ts`), exactly as for an unknown route, and never
 * says which (ADR 0009). Thrown for a path parameter that fails its schema (ADR 0028), and later by
 * guards and use cases. Not a DomainError: no business rule is involved.
 */
export class NotFoundError extends Error {
  override readonly name = 'NotFoundError';

  constructor() {
    super('The resource does not exist.');
  }
}

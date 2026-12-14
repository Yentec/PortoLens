/**
 * The database cannot be reached or does not answer in time. The API answers 503
 * SERVICE_UNAVAILABLE (`platform/http/problem.ts`): the request is valid and may be sent again.
 * Not a DomainError: no business rule is involved.
 */
export class DatabaseUnavailableError extends Error {
  override readonly name = 'DatabaseUnavailableError';

  constructor() {
    super('The database is unavailable.');
  }
}

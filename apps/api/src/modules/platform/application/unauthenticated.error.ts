/**
 * The request needs a session and has none that is valid: the API answers 401 UNAUTHENTICATED
 * (`platform/http/problem.ts`), and nothing else does (ADR 0033, ADR 0034). The web application can
 * therefore always send the user to the sign-in page. Not a DomainError: no business rule is involved.
 */
export class UnauthenticatedError extends Error {
  override readonly name = 'UnauthenticatedError';

  constructor() {
    super('The request has no valid session.');
  }
}

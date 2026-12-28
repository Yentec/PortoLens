import { DomainError } from '@portolens/primitives';

/**
 * What the request wants to create already exists: the API answers 409 with the code of the error
 * (`platform/http/problem.ts`), and not 422 as for the other business rules (ADR 0011). For a unique
 * constraint that users can run into: any other violation is a bug.
 */
export abstract class ConflictError<Code extends string = string> extends DomainError<Code> {}

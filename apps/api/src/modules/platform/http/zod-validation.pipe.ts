import type { ArgumentMetadata, PipeTransform } from '@nestjs/common';

import { NotFoundError } from '../application/not-found.error.js';
import { findUnsafeText } from './unsafe-text.js';
import { toValidationErrors, ValidationFailedError } from './validation-failed.error.js';
import { isZodDto } from './zod-dto.js';

/** Inputs taken from the request: each one goes through its schema, or the route is a bug. */
const REQUEST_INPUTS: ReadonlySet<ArgumentMetadata['type']> = new Set(['body', 'query', 'param']);

/**
 * A controller parameter reads the body, the query or the path parameters without a Zod DTO:
 * a bug (500), whatever the request. Each route takes them whole, each with its DTO.
 */
export class UnvalidatedInputError extends Error {
  override readonly name = 'UnvalidatedInputError';

  constructor(input: ArgumentMetadata['type']) {
    super(`A ${input} parameter has no Zod DTO: declare its type with createZodDto().`);
  }
}

/**
 * Validates every request input before a controller sees it (ADR 0018, ADR 0022), and hands
 * over the parsed value: converted, and without what the schema does not declare. Text that
 * PostgreSQL cannot store is refused here, whatever the schema says, and an invalid path
 * parameter answers 404 NOT_FOUND instead of 400 (ADR 0028).
 * Registered globally by `configureApp`. Mirrors the pipe of `nestjs-zod` (ADR 0012), except that
 * an input without a DTO fails instead of passing through unchecked.
 */
export class ZodValidationPipe implements PipeTransform {
  transform(value: unknown, { type, metatype }: ArgumentMetadata): unknown {
    if (!REQUEST_INPUTS.has(type)) {
      // Custom decorators (the tenant of the request, lot 4) give values of the server.
      return value;
    }
    if (!isZodDto(metatype)) {
      throw new UnvalidatedInputError(type);
    }
    // On the input received, not on the parsed value: a key that the schema drops or rejects, or
    // a value of a loose object, never reaches PostgreSQL unchecked (ADR 0028).
    const unsafeText = findUnsafeText(value);
    const result = metatype.schema.safeParse(value);
    if (unsafeText.length > 0 || !result.success) {
      if (type === 'param') {
        // A path that names nothing answers like an unknown resource, and says nothing more.
        throw new NotFoundError();
      }
      const issues = result.success ? [] : toValidationErrors(result.error.issues);
      throw new ValidationFailedError([...unsafeText, ...issues]);
    }
    return result.data;
  }
}

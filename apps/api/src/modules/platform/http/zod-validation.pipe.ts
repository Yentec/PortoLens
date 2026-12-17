import type { ArgumentMetadata, PipeTransform } from '@nestjs/common';

import { ValidationFailedError } from './validation-failed.error.js';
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
 * over the parsed value: converted, and without what the schema does not declare.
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
    const result = metatype.schema.safeParse(value);
    if (!result.success) {
      throw new ValidationFailedError(result.error.issues);
    }
    return result.data;
  }
}

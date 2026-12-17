import type { ArgumentMetadata } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ValidationFailedError } from './validation-failed.error.js';
import { createZodDto, isZodDto } from './zod-dto.js';
import { UnvalidatedInputError, ZodValidationPipe } from './zod-validation.pipe.js';

class PageQuery extends createZodDto(
  z.strictObject({ limit: z.coerce.number().int().min(1).max(100) }),
) {}

describe('createZodDto', () => {
  it('makes a class that carries its schema, also through a subclass', () => {
    expect(PageQuery.schema.parse({ limit: '10' })).toEqual({ limit: 10 });
    expect(isZodDto(PageQuery)).toBe(true);
  });

  it.each([
    ['a plain class', class Plain {}],
    ['a built-in type', String],
    ['no type at all', undefined],
  ])('tells a DTO from %s', (_label, metatype) => {
    expect(isZodDto(metatype)).toBe(false);
  });
});

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe();
  const query = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
    type: 'query',
    metatype,
  });

  it('hands over the parsed value, converted by its schema', () => {
    expect(pipe.transform({ limit: '10' }, query(PageQuery))).toEqual({ limit: 10 });
  });

  it('refuses a value that does not match its schema', () => {
    expect(() => pipe.transform({ limit: '0' }, query(PageQuery))).toThrow(ValidationFailedError);
  });

  it.each(['body', 'query', 'param'] as const)(
    'refuses a %s parameter without a Zod DTO, whatever its value',
    (type) => {
      for (const metatype of [Object, String, undefined]) {
        expect(() => pipe.transform('anything', { type, metatype })).toThrow(UnvalidatedInputError);
      }
    },
  );

  it('leaves the values of custom decorators alone: they come from the server', () => {
    const value = { workspaceId: 'workspace-a' };

    expect(pipe.transform(value, { type: 'custom', metatype: Object })).toBe(value);
  });
});

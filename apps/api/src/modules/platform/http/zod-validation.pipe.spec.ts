import type { ArgumentMetadata } from '@nestjs/common';
import { idSchema } from '@portolens/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { NotFoundError } from '../application/not-found.error.js';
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

  describe('path parameters (ADR 0028)', () => {
    class ItemParams extends createZodDto(z.strictObject({ itemId: idSchema })) {}
    const param = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({
      type: 'param',
      metatype,
    });

    it('hands over a valid path parameter', () => {
      const params = { itemId: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10' };

      expect(pipe.transform(params, param(ItemParams))).toEqual(params);
    });

    it.each([
      ['a malformed identifier', { itemId: 'not-a-uuid' }],
      [
        'text that PostgreSQL cannot store',
        { itemId: '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10\u0000' },
      ],
    ])('answers %s as an unknown resource, not as an invalid request', (_label, params) => {
      expect(() => pipe.transform(params, param(ItemParams))).toThrow(NotFoundError);
    });
  });

  it.each(['body', 'query'] as const)(
    'refuses in a %s text that PostgreSQL cannot store, even when its schema accepts it (ADR 0028)',
    (type) => {
      class LooseInput extends createZodDto(z.looseObject({ label: z.string() })) {}

      const failure = () =>
        pipe.transform({ label: 'a\u0000', ['b\uD800']: 1 }, { type, metatype: LooseInput });

      expect(failure).toThrow(ValidationFailedError);
      expect(failure).toThrow(
        expect.objectContaining({
          errors: [
            { path: ['label'], code: 'invalid_format' },
            { path: ['b\uD800'], code: 'invalid_key' },
          ],
        }),
      );
    },
  );

  it('reports unsafe text first, then the issues of the schema', () => {
    expect(() => pipe.transform({ limit: '0', ['x\u0000']: '1' }, query(PageQuery))).toThrow(
      expect.objectContaining({
        errors: [
          { path: ['x\u0000'], code: 'invalid_key' },
          { path: ['limit'], code: 'too_small' },
          { path: ['x\u0000'], code: 'unrecognized_keys' },
        ],
      }),
    );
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

import type { z } from 'zod';

/**
 * A class that carries the Zod schema of a request input: the type of a controller parameter,
 * which `ZodValidationPipe` reads through decorator metadata (ADR 0022).
 */
export interface ZodDto<Schema extends z.ZodType = z.ZodType> {
  /** Never called: instances are the values parsed by the schema. */
  new (): z.output<Schema>;
  readonly schema: Schema;
  readonly isZodDto: true;
}

/**
 * Makes the DTO class of a schema, with the API of `nestjs-zod` (ADR 0012), so that moving to it
 * only changes imports:
 *
 * ```ts
 * class CreateTransferBody extends createZodDto(createTransferSchema) {}
 * create(@Body() body: CreateTransferBody) { … }
 * ```
 *
 * The schema must describe an object: a class cannot extend another type. Request schemas use
 * `z.strictObject` at every level (ADR 0022).
 */
export function createZodDto<Schema extends z.ZodType>(schema: Schema): ZodDto<Schema> {
  class ZodDtoOfSchema {
    static readonly schema = schema;
    static readonly isZodDto = true;
  }
  return ZodDtoOfSchema as unknown as ZodDto<Schema>;
}

export function isZodDto(metatype: unknown): metatype is ZodDto {
  return typeof metatype === 'function' && (metatype as Partial<ZodDto>).isZodDto === true;
}

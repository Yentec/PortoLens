import type { IncomingMessage } from 'node:http';

import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/**
 * The request changes an entity without telling which version of it the client has read: the API
 * answers 428 IF_MATCH_REQUIRED (`platform/http/problem.ts`).
 */
export class IfMatchRequiredError extends Error {
  override readonly name = 'IfMatchRequiredError';

  constructor() {
    super('The request has no If-Match header that holds one version.');
  }
}

/**
 * One strong entity tag that holds a version, as the API sends them. A list, `*` and weak tags
 * (`W/"3"`) are valid in HTTP, but would let a client change what it has not read. Ten digits hold
 * every version that the database can store.
 */
const VERSION_TAG = /^"([1-9][0-9]{0,9})"$/;

/** @throws IfMatchRequiredError when the header is missing or is not one version. */
export function parseIfMatch(header: string | undefined): number {
  const version = VERSION_TAG.exec(header ?? '')?.[1];
  if (version === undefined) {
    throw new IfMatchRequiredError();
  }
  return Number(version);
}

const CHECKS_VERSION = Symbol('route that reads If-Match');

const VersionOfIfMatch = createParamDecorator((_data: undefined, context: ExecutionContext) =>
  parseIfMatch(context.switchToHttp().getRequest<IncomingMessage>().headers['if-match']),
);

/**
 * The version that the client has read, from `If-Match` (ADR 0038):
 *
 * ```ts
 * rename(@Param() { categoryId }: CategoryParams, @Body() body: RenameBody, @IfMatch() version: number)
 * ```
 *
 * The use case compares it with `expectVersion`. It is read once the idempotency key has been looked
 * for: a request sent again gets its first answer, although the version has changed since.
 */
export function IfMatch(): ParameterDecorator {
  return (target, method, index) => {
    VersionOfIfMatch()(target, method, index);
    if (method !== undefined) {
      const handler = (target as Record<string | symbol, () => unknown>)[method];
      SetMetadata(CHECKS_VERSION, true)(handler as () => unknown);
    }
  };
}

const reflector = new Reflector();

/** Whether the route has an `@IfMatch()` parameter. */
export function checksVersion(context: ExecutionContext): boolean {
  return reflector.get<boolean | undefined>(CHECKS_VERSION, context.getHandler()) === true;
}

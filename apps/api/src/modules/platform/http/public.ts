import { type ExecutionContext, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

const PUBLIC = Symbol('route without a session');

/**
 * For a route, or every route of a controller, that works without a session (ADR 0034). Any other
 * route requires one: forgetting this decorator closes a route, never opens it.
 */
export const Public = () => SetMetadata(PUBLIC, true);

const reflector = new Reflector();

export function isPublic(context: ExecutionContext): boolean {
  const targets = [context.getHandler(), context.getClass()];
  return reflector.getAllAndOverride<boolean | undefined>(PUBLIC, targets) === true;
}

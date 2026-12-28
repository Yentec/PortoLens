import { type ExecutionContext, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';

import type { AppConfig } from '../../../config/app-config.js';

const ONE_MINUTE_MS = 60_000;

const AUTHENTICATION_ROUTE = Symbol('rate limit of authentication');

/**
 * For the routes that try a password or an emailed link: they share a second, stricter counter
 * per address, on top of the one of every route (ADR 0033).
 */
export const LimitAuthentication = () => SetMetadata(AUTHENTICATION_ROUTE, true);

const reflector = new Reflector();

function triesToAuthenticate(context: ExecutionContext): boolean {
  return reflector.get<boolean | undefined>(AUTHENTICATION_ROUTE, context.getHandler()) === true;
}

/**
 * Settings of the `RateLimitGuard` (ADR 0026, ADR 0033): an address that sends more requests than
 * allowed in a minute is refused for a minute, with 429 RATE_LIMITED and `Retry-After`.
 *
 * One counter per address. The default is one per address and route, which would multiply the limit
 * by the number of routes. Each limit needs a key of its own.
 */
export function rateLimitOptions({ rateLimit }: AppConfig): ThrottlerModuleOptions {
  const duration = { ttl: ONE_MINUTE_MS, blockDuration: ONE_MINUTE_MS };
  return {
    throttlers: [
      {
        ...duration,
        limit: rateLimit.requestsPerMinute,
        generateKey: (_context, address) => address,
      },
      {
        ...duration,
        name: 'authentication',
        limit: rateLimit.authenticationsPerMinute,
        generateKey: (_context, address) => `authentication ${address}`,
        skipIf: (context) => !triesToAuthenticate(context),
        // It would add its name to each header (`X-RateLimit-Limit-authentication`).
        setHeaders: false,
      },
    ],
  };
}

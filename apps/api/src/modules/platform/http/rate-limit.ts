import type { ThrottlerModuleOptions } from '@nestjs/throttler';

import type { AppConfig } from '../../../config/app-config.js';

const ONE_MINUTE_MS = 60_000;

/**
 * Settings of the `ThrottlerGuard` (ADR 0026): an address that sends more requests than allowed in
 * a minute is refused for a minute, with 429 RATE_LIMITED and `Retry-After`.
 *
 * Keep the rate limit headers on: turning them off also removes `Retry-After`.
 */
export function rateLimitOptions({ rateLimit }: AppConfig): ThrottlerModuleOptions {
  return {
    throttlers: [
      { limit: rateLimit.requestsPerMinute, ttl: ONE_MINUTE_MS, blockDuration: ONE_MINUTE_MS },
    ],
    // One counter per address. The default is one per address and route, which would multiply the
    // limit by the number of routes.
    generateKey: (_context, address) => address,
  };
}

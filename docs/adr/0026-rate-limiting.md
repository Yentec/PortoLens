# 0026. Rate limiting

- Status: Accepted, limit of authentication added by [0033](0033-authentication-routes.md)
- Date: 2026-12-19

## Context

0013 requires a global rate limit and limits of its own for authentication; 0003 accepts
`@nestjs/throttler`. Still open: what is counted, where, and what the client receives.

Checked on `@nestjs/throttler` 6.8.0 with NestJS 12:

- by default it counts per address **and route**: the real limit is multiplied by the number of
  routes;
- `setHeaders: false` removes `Retry-After` together with the `X-RateLimit-*` headers;
- an unknown route or an unreadable body is answered before any guard runs, so it is not counted.

## Decision

- **One counter per IP address, all routes together.** An IPv6 client counts as its /64 network,
  the default of the library.
- **`RATE_LIMIT_PER_MINUTE`**, 300 by default. Over it, the address is refused for a minute.
- The answer is 429 `RATE_LIMITED` (0019) with `Retry-After` in seconds. The `X-RateLimit-*` headers
  stay on.
- `ThrottlerGuard` is the first global guard, before authentication: a refused request costs neither
  a session lookup nor a transaction. Its idempotency key (0023) stays free: the same request can be
  sent again.
- `GET /api/health` and `GET /api/health/ready` are neither limited nor counted: the hosting platform
  would take a 429 for an outage.
- **Counters live in memory.** They restart with the process, and each process has its own.

## Alternatives considered

- **PostgreSQL storage**: one write per request, reads included, on the resource to protect.
- **Redis**: exact across processes, but a service to host for a single process.
- **A middleware of our own**, which would also count unknown routes and unreadable bodies: they
  never reach the database, so they cost little.
- **Counting per user**: there are no users before lot 4, and the requests to stop first are those
  that fail to authenticate.

## Consequences

- **`trust proxy` is mandatory before going online (lot 12).** Behind a proxy, every user would
  otherwise have the address of the proxy and share one counter. It must name the proxies of the
  host only: trusting any `X-Forwarded-For` would let a client choose its address.
- People behind one address (a household, an office) share its limit.
- With several processes, the real limit is multiplied by their number: use a shared storage then.
- Authentication adds its stricter limits in lot 4.

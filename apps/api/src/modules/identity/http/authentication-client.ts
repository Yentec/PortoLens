import type { IncomingMessage, ServerResponse } from 'node:http';

import type { AuthenticationClient, SessionCookies } from '../application/authentication.js';

/** `ip` is the address that the rate limit counts too: Express follows `trust proxy` (ADR 0026). */
export function clientOf(request: IncomingMessage & { ip?: string }): AuthenticationClient {
  return {
    address: request.ip,
    userAgent: request.headers['user-agent'],
    cookie: request.headers.cookie,
  };
}

export function setCookies(response: ServerResponse, cookies: SessionCookies): void {
  if (cookies.length > 0) {
    response.setHeader('Set-Cookie', cookies);
  }
}

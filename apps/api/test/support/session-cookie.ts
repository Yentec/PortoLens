import { createHmac } from 'node:crypto';

export const SESSION_COOKIE = '__Host-portolens.session';

/** The `Cookie` header of a browser that holds this session token, signed as Better Auth does. */
export function sessionCookie(token: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(token).digest('base64');
  return `${SESSION_COOKIE}=${encodeURIComponent(`${token}.${signature}`)}`;
}

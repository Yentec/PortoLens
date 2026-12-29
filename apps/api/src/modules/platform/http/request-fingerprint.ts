import { createHash } from 'node:crypto';

export interface FingerprintedRequest {
  readonly method: string;
  /** The path received, not the route template: it names the resource. */
  readonly url: string;
  /** One member of a workspace never receives the response of another. */
  readonly userId: string;
  /** Parsed JSON, undefined when the request has no body. */
  readonly body: unknown;
  /**
   * The version that the client has read, undefined for a creation. The same command from another
   * version is another request: the entity has changed in between (ADR 0038).
   */
  readonly ifMatch?: string | undefined;
}

/** Tells whether two requests under one idempotency key are the same one (ADR 0023). */
export function fingerprintOf(request: FingerprintedRequest): string {
  const { method, url, userId, body, ifMatch } = request;
  const parts = [method, url, userId, body ?? null];
  return createHash('sha256')
    .update(canonicalJson(ifMatch === undefined ? parts : [...parts, ifMatch]))
    .digest('hex');
}

type Token = { readonly text: string } | { readonly value: unknown };

/**
 * JSON without spaces and with sorted keys: the same data gives the same text.
 *
 * Written without recursion: the body is not validated yet, and one nested thousands of levels
 * deep would overflow the stack, as it does with JSON.stringify.
 */
export function canonicalJson(root: unknown): string {
  const pending: Token[] = [{ value: root }];
  let json = '';
  for (let token = pending.pop(); token !== undefined; token = pending.pop()) {
    if ('text' in token) {
      json += token.text;
      continue;
    }
    for (const next of tokensOf(token.value).reverse()) {
      pending.push(next);
    }
  }
  return json;
}

function tokensOf(value: unknown): Token[] {
  if (Array.isArray(value)) {
    const items = value.flatMap((item: unknown): Token[] => [{ text: ',' }, { value: item }]);
    return [{ text: '[' }, ...items.slice(1), { text: ']' }];
  }
  if (typeof value === 'object' && value !== null) {
    const members = Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flatMap(([key, member]: [string, unknown]): Token[] => [
        { text: `,${JSON.stringify(key)}:` },
        { value: member },
      ]);
    // Every member starts with a comma, so the first one is dropped.
    const [first, ...others] = members;
    const start = first !== undefined && 'text' in first ? first.text.slice(1) : '';
    return [{ text: `{${start}` }, ...others, { text: '}' }];
  }
  return [{ text: JSON.stringify(value) }];
}

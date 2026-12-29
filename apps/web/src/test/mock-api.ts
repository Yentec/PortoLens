import { vi } from 'vitest';

type Endpoint = `${'GET' | 'POST' | 'PUT'} /api/${string}`;

/**
 * Answers the calls of the web app instead of the API, one function per endpoint. The endpoints of
 * `answers` can be replaced during the test. A call to another one fails the request.
 */
export function mockApi(answers: Partial<Record<Endpoint, () => Response | Promise<Response>>>) {
  const bodies = new Map<string, unknown[]>();
  const versions = new Map<string, (string | null)[]>();
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const endpoint = `${init?.method ?? 'GET'} ${input as string}` as Endpoint;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    bodies.set(endpoint, [...(bodies.get(endpoint) ?? []), body]);
    const version = new Headers(init?.headers).get('If-Match');
    versions.set(endpoint, [...(versions.get(endpoint) ?? []), version]);
    const answer = answers[endpoint];
    if (answer === undefined) {
      throw new Error(`This test answers nothing to ${endpoint}.`);
    }
    return answer();
  });
  return {
    answers,
    fetchMock,
    /** What was sent to an endpoint, in order. */
    sentTo: (endpoint: Endpoint): unknown[] => bodies.get(endpoint) ?? [],
    /** The `If-Match` headers that an endpoint received, in order. */
    versionsSentTo: (endpoint: Endpoint) => versions.get(endpoint) ?? [],
  };
}

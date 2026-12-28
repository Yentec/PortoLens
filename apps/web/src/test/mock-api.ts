import { vi } from 'vitest';

type Endpoint = `${'GET' | 'POST'} /api/${string}`;

/**
 * Answers the calls of the web app instead of the API, one function per endpoint. The endpoints of
 * the returned object can be replaced during the test. A call to another one fails the request.
 */
export function mockApi(answers: Partial<Record<Endpoint, () => Response>>) {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const endpoint = `${init?.method ?? 'GET'} ${input as string}` as Endpoint;
    const answer = answers[endpoint];
    return answer
      ? Promise.resolve(answer())
      : Promise.reject(new Error(`This test answers nothing to ${endpoint}.`));
  });
  return { answers, fetchMock };
}

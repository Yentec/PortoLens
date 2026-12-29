import { healthResponseSchema } from '@portolens/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { problemResponse } from '../test/problem-response';
import { ApiError } from './api-errors';
import { useApiPut } from './use-api-put';

const changed = () => Promise.resolve(Response.json({ status: 'ok' }));
const conflict = () => Promise.resolve(problemResponse(412, 'CONCURRENT_MODIFICATION'));
const lost = () => Promise.reject(new TypeError('Failed to fetch'));

function renderPut(...answers: (() => Promise<Response>)[]) {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  for (const answer of answers) {
    fetchMock.mockImplementationOnce(answer);
  }
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useApiPut(healthResponseSchema, '/api/entity', 3), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  return { fetchMock, put: () => result.current.mutateAsync({ name: 'Rent' }) };
}

describe('useApiPut (ADR 0038, ADR 0043)', () => {
  it('sends the content with the quoted version, and returns the checked answer', async () => {
    const { fetchMock, put } = renderPut(changed);

    expect(await put()).toEqual({ status: 'ok' });

    const [path, init] = fetchMock.mock.calls[0] ?? [];
    expect(path).toBe('/api/entity');
    expect(init).toMatchObject({ method: 'PUT', body: '{"name":"Rent"}' });
    expect(Object.fromEntries(new Headers(init?.headers))).toEqual({
      'content-type': 'application/json',
      'if-match': '"3"',
    });
  });

  it('sends a lost request again by itself, once: the API accepts a change already made', async () => {
    const { fetchMock, put } = renderPut(lost, changed);

    expect(await put()).toEqual({ status: 'ok' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not send a refused change again by itself', async () => {
    const { fetchMock, put } = renderPut(conflict);

    await expect(put()).rejects.toThrow(ApiError);

    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

import { healthResponseSchema } from '@portolens/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { problemResponse } from '../test/problem-response';
import { ApiError, ApiUnreachableError } from './api-errors';
import type { ApiPath } from './api-fetch';
import { useApiPost } from './use-api-post';

const COFFEE = { label: 'Coffee', amount: '-2.00' };

const accepted = () => Promise.resolve(Response.json({ status: 'ok' }, { status: 201 }));
const refused = () => Promise.resolve(problemResponse(422, 'MONEY_SCALE_EXCEEDED'));
const lost = () => Promise.reject(new TypeError('Failed to fetch'));

function renderPost() {
  const queryClient = new QueryClient();
  const { result, rerender } = renderHook(
    // The contract of the answer does not matter here: any schema will do.
    ({ path, version }: { path: ApiPath; version?: number }) =>
      useApiPost(healthResponseSchema, path, version),
    {
      initialProps: { path: '/api/first' },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    },
  );
  return { post: (body: object) => result.current.mutateAsync(body), rerender };
}

/** Answers the next calls in this order, and gives the idempotency keys received so far. */
function answerInOrder(...answers: (() => Promise<Response>)[]) {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  for (const answer of answers) {
    fetchMock.mockImplementationOnce(answer);
  }
  return {
    fetchMock,
    keys: () =>
      fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get('Idempotency-Key')),
  };
}

describe('useApiPost (ADR 0023, ADR 0027)', () => {
  it('sends the content and a quoted key, and returns the checked answer', async () => {
    const { fetchMock, keys } = answerInOrder(accepted);

    expect(await renderPost().post(COFFEE)).toEqual({ status: 'ok' });

    const [path, init] = fetchMock.mock.calls[0] ?? [];
    expect(path).toBe('/api/first');
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify(COFFEE) });
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    // The API refuses a key without its quotes.
    expect(keys()[0]).toMatch(/^"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"$/);
  });

  it('sends a lost request again by itself, once, with the same key', async () => {
    const { keys } = answerInOrder(lost, accepted);

    expect(await renderPost().post(COFFEE)).toEqual({ status: 'ok' });

    expect(keys()).toHaveLength(2);
    expect(new Set(keys()).size).toBe(1);
  });

  it('keeps the key when the user tries the same content again', async () => {
    const { keys } = answerInOrder(lost, lost, accepted);
    const { post } = renderPost();

    await expect(post(COFFEE)).rejects.toThrow(ApiUnreachableError);
    await post({ ...COFFEE });

    expect(keys()).toHaveLength(3);
    expect(new Set(keys()).size).toBe(1);
  });

  it('does not send a refused request again by itself', async () => {
    const { keys } = answerInOrder(refused);

    await expect(renderPost().post(COFFEE)).rejects.toThrow(ApiError);

    expect(keys()).toHaveLength(1);
  });

  it('takes a new key once the content is corrected', async () => {
    const { keys } = answerInOrder(refused, accepted);
    const { post } = renderPost();

    await expect(post(COFFEE)).rejects.toThrow(ApiError);
    await post({ ...COFFEE, amount: '-2.50' });

    expect(new Set(keys()).size).toBe(2);
  });

  it('takes a new key for the same content after a success: two coffees are two operations', async () => {
    const { keys } = answerInOrder(accepted, accepted);
    const { post } = renderPost();

    await post(COFFEE);
    await post(COFFEE);

    expect(new Set(keys()).size).toBe(2);
  });

  it('takes a new key for the same content sent elsewhere', async () => {
    const { keys } = answerInOrder(refused, accepted);
    const { post, rerender } = renderPost();

    await expect(post(COFFEE)).rejects.toThrow(ApiError);
    rerender({ path: '/api/second' });
    await post(COFFEE);

    expect(new Set(keys()).size).toBe(2);
  });

  it('sends the version of the entity, and takes a new key with another one (ADR 0038)', async () => {
    const { fetchMock, keys } = answerInOrder(refused, accepted);
    const { post, rerender } = renderPost();

    rerender({ path: '/api/first', version: 3 });
    await expect(post({})).rejects.toThrow(ApiError);
    rerender({ path: '/api/first', version: 4 });
    await post({});

    const versions = fetchMock.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get('If-Match'),
    );
    expect(versions).toEqual(['"3"', '"4"']);
    expect(new Set(keys()).size).toBe(2);
  });

  it('sends a double click only once, and answers both', async () => {
    const { keys } = answerInOrder(accepted);
    const { post } = renderPost();

    const answers = await Promise.all([post(COFFEE), post(COFFEE)]);

    expect(answers).toEqual([{ status: 'ok' }, { status: 'ok' }]);
    expect(keys()).toHaveLength(1);
  });
});

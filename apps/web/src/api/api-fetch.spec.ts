import { emptyResponseSchema, healthResponseSchema } from '@portolens/contracts';
import { describe, expect, it, vi } from 'vitest';

import { problemResponse } from '../test/problem-response';
import { ApiError, ApiUnreachableError, UnexpectedResponseError } from './api-errors';
import { apiFetch } from './api-fetch';

/** The answer of the API to the next call. */
function answerWith(response: Response) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
}

const callHealth = (signal?: AbortSignal) =>
  apiFetch(healthResponseSchema, '/api/health', signal ? { signal } : {});

/** What the call rejects with. */
async function failureOf(call: Promise<unknown>): Promise<unknown> {
  try {
    await call;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the call to fail');
}

describe('apiFetch (ADR 0027)', () => {
  it('returns the answer as its contract describes it, without what it does not know', async () => {
    const fetchMock = answerWith(Response.json({ status: 'ok', addedLater: true }));

    expect(await callHealth()).toEqual({ status: 'ok' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/health');
  });

  it('rejects with everything the API says about an error', async () => {
    const errors = [{ path: ['label'], code: 'too_big' as const }];
    answerWith(problemResponse(400, 'VALIDATION_FAILED', { params: { scale: 2 }, errors }));

    const error = await failureOf(callHealth());

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      params: { scale: 2 },
      requestId: '01a28e7a-fabf-772f-92bb-ad9e432302b9',
      errors,
    });
  });

  it.each([
    ['another shape', () => Response.json({ status: 'degraded' })],
    ['JSON that is not an object', () => Response.json([{ status: 'ok' }])],
    ['a page instead of JSON', () => new Response('<!doctype html>')],
    ['no body', () => new Response(null, { status: 204 })],
    ['a 4xx that the API did not write', () => new Response('Forbidden', { status: 403 })],
    [
      'an error code this version does not know',
      () => Response.json({ type: 'about:blank', code: 'ADDED_LATER' }, { status: 422 }),
    ],
  ])('rejects %s as an unexpected answer', async (_label, response) => {
    const answer = response();
    answerWith(answer);

    const error = await failureOf(callHealth());

    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(error).toHaveProperty('status', answer.status);
  });

  it.each([202, 204])('accepts a %i without a body when its contract has none', async (status) => {
    answerWith(new Response(null, { status }));

    await expect(apiFetch(emptyResponseSchema, '/api/health')).resolves.toBeUndefined();
  });

  it('does not take a page for an answer without a body', async () => {
    // What a server set up wrongly returns for any path: nothing was done.
    answerWith(new Response('<!doctype html>'));

    expect(await failureOf(apiFetch(emptyResponseSchema, '/api/health'))).toBeInstanceOf(
      UnexpectedResponseError,
    );
  });

  it('tells a proxy that cannot reach the API from the API itself', async () => {
    // What Vite answers when the API is stopped.
    answerWith(new Response('', { status: 502, headers: { 'Content-Type': 'text/plain' } }));

    expect(await failureOf(callHealth())).toBeInstanceOf(ApiUnreachableError);
  });

  it('rejects when the network fails before the answer', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await failureOf(callHealth())).toBeInstanceOf(ApiUnreachableError);
  });

  it('rejects when the network fails in the middle of the answer', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new TypeError('network error'));
      },
    });
    answerWith(new Response(body));

    expect(await failureOf(callHealth())).toBeInstanceOf(ApiUnreachableError);
  });

  it('lets a cancelled call reject with the reason of its signal', async () => {
    const reason = new DOMException('Cancelled', 'AbortError');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(reason);
    const signal = AbortSignal.abort(reason);

    expect(await failureOf(callHealth(signal))).toBe(reason);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(signal);
  });

  it('does not compile a POST without its idempotency key', async () => {
    answerWith(Response.json({ status: 'ok' }));

    // @ts-expect-error idempotencyKey is required
    await apiFetch(healthResponseSchema, '/api/health', { method: 'POST', body: {} });
  });

  it.each([200, 403, 502])('never copies the body in an error (HTTP %i)', async (status) => {
    answerWith(new Response('{"amount": "SENTINEL', { status }));

    const error = (await failureOf(callHealth())) as Error;

    expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain('SENTINEL');
    // The error of JSON.parse quotes the text.
    expect(error.cause).toBeUndefined();
  });
});

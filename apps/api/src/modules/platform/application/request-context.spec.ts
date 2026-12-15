import { describe, expect, it } from 'vitest';

import { NoRequestContextError, RequestContext } from './request-context.js';

describe('RequestContext', () => {
  const context = new RequestContext();

  it('gives the identifier of the request to everything the request starts', async () => {
    const seen = await context.run({ requestId: 'request-a' }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return context.requestId;
    });

    expect(seen).toBe('request-a');
  });

  it('never mixes the requests that run at the same time', async () => {
    const requests = Array.from({ length: 50 }, (_, index) => `request-${index}`);

    const seen = await Promise.all(
      requests.map((requestId) =>
        context.run({ requestId }, async () => {
          await new Promise((resolve) => setTimeout(resolve, Math.random() * 10));
          return context.requestId;
        }),
      ),
    );

    expect(seen).toEqual(requests);
  });

  it('fails outside of a request instead of answering with no identifier', () => {
    expect(() => context.requestId).toThrow(NoRequestContextError);
  });

  it('closes the context when the request ends', () => {
    context.run({ requestId: 'request-a' }, () => undefined);

    expect(() => context.requestId).toThrow(NoRequestContextError);
  });
});

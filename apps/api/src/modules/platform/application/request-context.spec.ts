import { describe, expect, it } from 'vitest';

import {
  AlreadyAuthenticatedError,
  AlreadyInWorkspaceError,
  NoRequestContextError,
  NoTenantError,
  NoUserError,
  RequestContext,
} from './request-context.js';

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

  it('gives the user to what follows, once a guard knows it', async () => {
    const seen = await context.run({ requestId: 'request-a' }, async () => {
      // As NestJS does: the guard has returned when the controller runs.
      await (async () => {
        await Promise.resolve();
        context.authenticatedAs('user-a');
      })();
      return context.userId;
    });

    expect(seen).toBe('user-a');
  });

  it('never gives the user of a request to another one, even from the same scope', () => {
    const scope = { requestId: 'request-a' };
    context.run(scope, () => {
      context.authenticatedAs('user-a');
    });

    expect(() => context.run(scope, () => context.userId)).toThrow(NoUserError);
  });

  it('refuses to change the user of a request', () => {
    const changing = () =>
      context.run({ requestId: 'request-a' }, () => {
        context.authenticatedAs('user-a');
        context.authenticatedAs('user-b');
      });

    expect(changing).toThrow(AlreadyAuthenticatedError);
  });

  it('neither reads nor records a user outside of a request', () => {
    expect(() => context.userId).toThrow(NoRequestContextError);
    expect(() => {
      context.authenticatedAs('user-a');
    }).toThrow(NoRequestContextError);
  });

  it('gives the tenant of the request to everything the request starts', async () => {
    const tenant = { workspaceId: 'workspace-a', userId: 'user-a' };

    const seen = await context.run({ requestId: 'request-a', tenant }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return context.tenant;
    });

    expect(seen).toBe(tenant);
  });

  it('acts in the workspace that a guard checked, always for the user of the session', () => {
    const tenant = context.run({ requestId: 'request-a' }, () => {
      context.authenticatedAs('user-a');
      context.actsIn('workspace-a');
      return context.tenant;
    });

    expect(tenant).toEqual({ workspaceId: 'workspace-a', userId: 'user-a' });
  });

  it('refuses to change the workspace of a request', () => {
    const changing = () =>
      context.run({ requestId: 'request-a' }, () => {
        context.authenticatedAs('user-a');
        context.actsIn('workspace-a');
        context.actsIn('workspace-b');
      });

    expect(changing).toThrow(AlreadyInWorkspaceError);
  });

  it('refuses a workspace without a user, or outside of a request', () => {
    const acting = () => {
      context.actsIn('workspace-a');
    };

    expect(() => {
      context.run({ requestId: 'request-a' }, acting);
    }).toThrow(NoUserError);
    expect(acting).toThrow(NoRequestContextError);
  });

  it('fails in a request that acts in no workspace instead of answering with none', () => {
    const reading = () => context.run({ requestId: 'request-a' }, () => context.tenant);

    expect(reading).toThrow(NoTenantError);
  });

  it('fails to give a tenant outside of a request', () => {
    expect(() => context.tenant).toThrow(NoRequestContextError);
  });
});

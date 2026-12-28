import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';

import { HomePage } from './features/home/home-page';
import { isUnauthenticated } from './features/session/is-unauthenticated';
import { meQuery } from './features/session/me-query';
import { SignInPage } from './features/session/sign-in-page';
import { ErrorPage, NotFoundPage, PendingPage } from './layout/fallback-pages';
import { RootLayout } from './layout/root-layout';

interface RouterContext {
  readonly queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: RootLayout });

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: SignInPage,
});

/**
 * Parent of the pages that need a session: they are loaded once the API has said who is signed in,
 * and receive it as `me` in their context. The API protects the data, not this route.
 */
const signedInRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-in',
  beforeLoad: async ({ context }) => {
    try {
      // An answer in the cache is used at once, and read again behind the page when it is old.
      const me = await context.queryClient.ensureQueryData({ ...meQuery, revalidateIfStale: true });
      return { me };
    } catch (error) {
      if (isUnauthenticated(error)) {
        redirect({ to: '/sign-in', replace: true, throw: true });
      }
      throw error;
    }
  },
});

const homeRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/',
  component: HomePage,
});

const routeTree = rootRoute.addChildren([signInRoute, signedInRoute.addChildren([homeRoute])]);

/** The pages of the application (ADR 0036). A link to a page that is not here does not compile. */
export function createAppRouter(queryClient: QueryClient, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
    defaultPendingComponent: PendingPage,
    ...(history && { history }),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}

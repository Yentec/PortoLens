import { EMAIL_LINK_PATHS } from '@portolens/contracts';
import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';

import { ForgotPasswordPage } from './features/account/forgot-password-page';
import { ResetPasswordPage } from './features/account/reset-password-page';
import { SignUpPage } from './features/account/sign-up-page';
import { VerifyEmailPage } from './features/account/verify-email-page';
import { isUnauthenticated } from './features/session/is-unauthenticated';
import { fetchMe, meQuery } from './features/session/me-query';
import { SignInPage } from './features/session/sign-in-page';
import { SignedInLayout } from './features/session/signed-in-layout';
import { loadWorkspace } from './features/workspace/load-workspace';
import { NewWorkspacePage } from './features/workspace/new-workspace-page';
import { WorkspacePage } from './features/workspace/workspace-page';
import { ErrorPage, NotFoundPage, PendingPage } from './layout/fallback-pages';
import { RootLayout } from './layout/root-layout';

interface RouterContext {
  readonly queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: RootLayout });

/** Parent of the pages that are only for visitors without a session: the others go to their home page. */
const signedOutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-out',
  beforeLoad: async ({ abortController }) => {
    // Not through the cache: its 401 would open the sign-in page, which would ask again, endlessly.
    // After any failure the page opens, and says what is wrong once the user sends the form.
    const me = await fetchMe(abortController.signal).catch(() => undefined);
    if (me !== undefined) {
      redirect({ to: '/', replace: true, throw: true });
    }
  },
});

const signInRoute = createRoute({
  getParentRoute: () => signedOutRoute,
  path: EMAIL_LINK_PATHS.signIn,
  component: SignInPage,
});

const signUpRoute = createRoute({
  getParentRoute: () => signedOutRoute,
  path: '/sign-up',
  component: SignUpPage,
});

/** With or without a session: the link may be opened where someone else is signed in. */
const verifyEmailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: EMAIL_LINK_PATHS.verifyEmail,
  component: VerifyEmailPage,
});

const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: EMAIL_LINK_PATHS.resetPassword,
  component: ResetPasswordPage,
});

/** With or without a session: a link that is too old leads here, wherever it was opened. */
const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  component: ForgotPasswordPage,
});

/**
 * Parent of the pages that need a session: they are loaded once the API has said who is signed in,
 * and receive it as `me` in their context. The API protects the data, not this route.
 */
const signedInRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-in',
  component: SignedInLayout,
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

/** Leads to the workspace of the user, or to its creation: there is one at most (ADR 0035). */
const homeRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/',
  beforeLoad: ({ context }) => {
    const workspace = context.me.workspaces[0];
    if (workspace === undefined) {
      redirect({ to: '/workspaces/new', replace: true, throw: true });
    } else {
      redirect({
        to: '/workspaces/$workspaceId',
        params: { workspaceId: workspace.id },
        replace: true,
        throw: true,
      });
    }
  },
});

const newWorkspaceRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/workspaces/new',
  beforeLoad: ({ context }) => {
    if (context.me.workspaces.length > 0) {
      redirect({ to: '/', replace: true, throw: true });
    }
  },
  component: NewWorkspacePage,
});

const workspaceRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/workspaces/$workspaceId',
  loader: ({ context, params }) => loadWorkspace(context.queryClient, params.workspaceId),
  component: WorkspacePage,
});

const routeTree = rootRoute.addChildren([
  signedOutRoute.addChildren([signInRoute, signUpRoute]),
  verifyEmailRoute,
  resetPasswordRoute,
  forgotPasswordRoute,
  signedInRoute.addChildren([homeRoute, newWorkspaceRoute, workspaceRoute]),
]);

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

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
import { fetchMe, meQuery } from './features/session/me-query';
import { AccountPage } from './features/accounts/account-page';
import { AccountsPage } from './features/accounts/accounts-page';
import { accountsQuery } from './features/accounts/accounts-query';
import { loadAccount } from './features/accounts/load-account';
import { CategoriesPage } from './features/categories/categories-page';
import { categoriesQuery } from './features/categories/categories-query';
import { readFilters } from './features/operations/operation-filters';
import { OperationsPage } from './features/operations/operations-page';
import { operationsQuery } from './features/operations/operations-query';
import { pageAfterSignIn } from './features/session/requested-page';
import { SignInPage } from './features/session/sign-in-page';
import { loadWorkspace } from './features/workspace/load-workspace';
import { NewWorkspacePage } from './features/workspace/new-workspace-page';
import { WorkspaceLayout } from './features/workspace/workspace-layout';
import { ErrorPage, NotFoundPage, PendingPage } from './layout/fallback-pages';
import { RootLayout } from './layout/root-layout';

interface RouterContext {
  readonly queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: RootLayout });

/** Parent of the pages that are only for visitors without a session: the others go where signing in leads. */
const signedOutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-out',
  beforeLoad: async ({ abortController, location }) => {
    // Not through the cache: its 401 would open the sign-in page, which would ask again, endlessly.
    // After any failure the page opens, and says what is wrong once the user sends the form.
    const me = await fetchMe(abortController.signal).catch(() => undefined);
    if (me !== undefined) {
      redirect({ href: pageAfterSignIn(location), replace: true, throw: true });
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
  beforeLoad: async ({ context }) => {
    // An answer in the cache is used at once, and read again behind the page when it is old. Without a
    // session, `createApp` has already opened the sign-in page.
    const me = await context.queryClient.ensureQueryData({ ...meQuery, revalidateIfStale: true });
    return { me };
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

/**
 * Parent of the pages of a workspace, which receive it in their context. Not in a loader: those of the
 * pages would not wait for it, and would call the API with an identifier that nobody has checked.
 */
const workspaceRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/workspaces/$workspaceId',
  component: WorkspaceLayout,
  beforeLoad: async ({ context, params }) => ({
    workspace: await loadWorkspace(context.queryClient, params.workspaceId),
  }),
});

/** Leads to the accounts, until there is a dashboard (lot 9). */
const workspaceHomeRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: '/',
  beforeLoad: ({ params }) => {
    redirect({ to: '/workspaces/$workspaceId/accounts', params, replace: true, throw: true });
  },
});

// The loaders below return nothing: the router would keep a copy of the amounts after a sign-out. The
// pages read them in the cache of TanStack Query.

const accountsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: '/accounts',
  loader: async ({ context, params }) => {
    await context.queryClient.ensureQueryData(accountsQuery(params.workspaceId));
  },
  component: AccountsPage,
});

const accountRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: '/accounts/$accountId',
  // Going back from an account to another one: a dialog that was open was about the former one.
  remountDeps: ({ params }) => params.accountId,
  loader: async ({ context: { queryClient }, params: { workspaceId, accountId } }) => {
    await loadAccount(queryClient, workspaceId, accountId);
    await Promise.all([
      queryClient.ensureQueryData(categoriesQuery(workspaceId)),
      queryClient.infiniteQuery({
        ...operationsQuery(workspaceId, { accountId }),
        staleTime: 'static',
      }),
    ]);
  },
  component: AccountPage,
});

/** Its filters are in the address: a reload keeps them, and going back undoes the last one (ADR 0048). */
const operationsRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: '/operations',
  validateSearch: readFilters,
  // Without `loaderDeps`: the page itself reads the list again when a filter changes, and stays where it is.
  loader: async ({ context: { queryClient }, params: { workspaceId }, location }) => {
    const filters = readFilters(location.search);
    await Promise.all([
      queryClient.ensureQueryData(accountsQuery(workspaceId)),
      queryClient.ensureQueryData(categoriesQuery(workspaceId)),
      queryClient.infiniteQuery({
        ...operationsQuery(workspaceId, filters),
        staleTime: 'static',
      }),
    ]);
  },
  component: OperationsPage,
});

const categoriesRoute = createRoute({
  getParentRoute: () => workspaceRoute,
  path: '/categories',
  loader: async ({ context, params }) => {
    await context.queryClient.ensureQueryData(categoriesQuery(params.workspaceId));
  },
  component: CategoriesPage,
});

const routeTree = rootRoute.addChildren([
  signedOutRoute.addChildren([signInRoute, signUpRoute]),
  verifyEmailRoute,
  resetPasswordRoute,
  forgotPasswordRoute,
  signedInRoute.addChildren([
    homeRoute,
    newWorkspaceRoute,
    workspaceRoute.addChildren([
      workspaceHomeRoute,
      accountsRoute,
      accountRoute,
      operationsRoute,
      categoriesRoute,
    ]),
  ]),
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

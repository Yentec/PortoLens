import { getRouteApi, Link, Outlet } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

const route = getRouteApi('/signed-in/workspaces/$workspaceId');

/** The pages of the menu. */
const PAGES = [
  { to: '/workspaces/$workspaceId/accounts', label: 'accounts.title' },
  { to: '/workspaces/$workspaceId/categories', label: 'categories.title' },
] as const;

/** What every page of a workspace has around it: its name and the menu. */
export function WorkspaceLayout() {
  const { t } = useTranslation();
  const { id: workspaceId, name } = route.useRouteContext({ select: ({ workspace }) => workspace });
  const nameId = useId();

  return (
    <>
      <p id={nameId} className="text-sm wrap-anywhere text-muted-foreground">
        {name}
      </p>
      <nav aria-labelledby={nameId} className="mb-6 flex flex-wrap gap-x-6 border-b border-border">
        {PAGES.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            params={{ workspaceId }}
            className="border-b-2 border-transparent py-2 no-underline aria-[current=page]:border-primary aria-[current=page]:font-semibold"
          >
            {t(label)}
          </Link>
        ))}
      </nav>
      <Outlet />
    </>
  );
}

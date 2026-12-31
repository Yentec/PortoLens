import { getRouteApi, Link, Outlet } from '@tanstack/react-router';
import { ChevronDownIcon, LandmarkIcon, ListIcon, TagsIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Logo } from '../../layout/logo';
import { Settings } from '../../layout/settings';
import { Button } from '../../ui/button';

const route = getRouteApi('/signed-in/workspaces/$workspaceId');

/** The pages of the menu. */
const PAGES = [
  { to: '/workspaces/$workspaceId/accounts', label: 'accounts.title', Icon: LandmarkIcon },
  { to: '/workspaces/$workspaceId/operations', label: 'operations.title', Icon: ListIcon },
  { to: '/workspaces/$workspaceId/categories', label: 'categories.title', Icon: TagsIcon },
] as const;

/**
 * What every page of a workspace has around it. On a wide window, a column with everything; on a phone, the
 * name above, the pages in a bar at the bottom, and the settings folded. The same elements in both cases:
 * two versions, one of them hidden, would have to agree.
 */
export function WorkspaceLayout() {
  const { t } = useTranslation();
  const { id: workspaceId, name } = route.useRouteContext({ select: ({ workspace }) => workspace });
  const [areSettingsShown, setAreSettingsShown] = useState(false);
  const id = useId();

  return (
    <div className="md:grid md:grid-cols-[15rem_1fr] md:items-start">
      <header className="border-b border-border sidebar p-4 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:border-e md:border-b-0">
        <div className="flex items-center justify-between gap-4 md:mb-4 md:px-3">
          <div className="min-w-0">
            <Logo />
            <p id={`${id}-name`} className="truncate text-sm text-muted-foreground">
              {name}
            </p>
          </div>
          <div className="shrink-0 md:hidden">
            <Button
              variant="ghost"
              aria-expanded={areSettingsShown}
              aria-controls={`${id}-settings`}
              onClick={() => {
                setAreSettingsShown(!areSettingsShown);
              }}
            >
              {t('workspace.settings')}
              <ChevronDownIcon
                aria-hidden
                className="size-4 transition-transform group-aria-expanded/button:rotate-180"
              />
            </Button>
          </div>
        </div>
        <nav
          aria-labelledby={`${id}-name`}
          // Over the page, whose lines may be positioned: `#root` keeps it under the dialogs.
          className="fixed inset-x-0 bottom-0 z-10 flex border-t border-border sidebar md:static md:grid md:gap-1 md:border-t-0"
        >
          {PAGES.map(({ to, label, Icon }) => (
            <Link
              key={to}
              to={to}
              params={{ workspaceId }}
              onClick={() => {
                setAreSettingsShown(false);
              }}
              className="flex flex-1 flex-col items-center gap-1 border-t-2 border-transparent py-2 text-xs text-muted-foreground no-underline hover:text-foreground aria-[current=page]:font-medium max-md:aria-[current=page]:border-primary max-md:aria-[current=page]:text-foreground md:flex-row md:gap-3 md:rounded-lg md:border-t-0 md:px-3 md:text-sm md:aria-[current=page]:bg-sidebar-current md:aria-[current=page]:text-sidebar-current-foreground"
            >
              <Icon aria-hidden className="size-5 md:size-4" />
              {t(label)}
            </Link>
          ))}
        </nav>
        <div
          id={`${id}-settings`}
          className={`gap-2 pt-4 md:mt-auto md:grid md:px-3 ${areSettingsShown ? 'grid' : 'hidden'}`}
        >
          <Settings />
        </div>
      </header>
      {/* Room for the bar at the bottom of a phone. */}
      <main className="mx-auto w-full max-w-3xl min-w-0 px-4 pt-6 pb-24 md:px-8 md:py-10">
        <Outlet />
      </main>
    </div>
  );
}

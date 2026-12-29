import { Outlet, useMatch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Logo } from './logo';
import { Settings } from './settings';

/**
 * The frame of the pages outside of a workspace: one card, in the middle. Those of a workspace have the one
 * of `WorkspaceLayout`, once the workspace is known.
 */
export function RootLayout() {
  const { t } = useTranslation();
  const isInWorkspace = useMatch({
    from: '/signed-in/workspaces/$workspaceId',
    shouldThrow: false,
    select: ({ status }) => status === 'success',
  });

  if (isInWorkspace) {
    return <Outlet />;
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 py-8">
      <header className="grid justify-items-center gap-1">
        <Logo />
        <p className="text-sm text-muted-foreground">{t('app.tagline')}</p>
      </header>
      <main className="rounded-xl border border-border bg-card p-6 text-sm shadow-xs">
        <Outlet />
      </main>
      <footer className="grid gap-2 px-6">
        <Settings />
      </footer>
    </div>
  );
}

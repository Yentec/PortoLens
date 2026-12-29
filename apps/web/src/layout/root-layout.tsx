import { Outlet, useMatch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { AppearanceSwitcher } from '../appearance/appearance-switcher';
import { SessionBar } from '../features/session/session-bar';
import { LanguageSwitcher } from '../i18n/language-switcher';

/** What every page has around it. */
export function RootLayout() {
  const { t } = useTranslation();
  // Only the pages that need a session know who is signed in, once the API has said it.
  const email = useMatch({
    from: '/signed-in',
    shouldThrow: false,
    select: ({ status, context }) => (status === 'success' ? context.me.user.email : undefined),
  });

  return (
    <>
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <p className="me-auto text-lg font-semibold">{t('app.title')}</p>
          <LanguageSwitcher />
          <AppearanceSwitcher />
          {email !== undefined && <SessionBar email={email} />}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        <Outlet />
      </main>
    </>
  );
}

import { Outlet } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { LanguageSwitcher } from '../i18n/language-switcher';

/** What every page has around it. */
export function RootLayout() {
  const { t } = useTranslation();

  return (
    <>
      <header>
        <p>{t('app.title')}</p>
        <LanguageSwitcher />
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}

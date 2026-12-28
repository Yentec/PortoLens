import { getRouteApi } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';

const signedInRoute = getRouteApi('/signed-in');

export function HomePage() {
  const { t } = useTranslation();
  const { me } = signedInRoute.useRouteContext();

  return (
    <Page title={t('home.title')}>
      <p>{t('home.signedInAs', { email: me.user.email })}</p>
    </Page>
  );
}

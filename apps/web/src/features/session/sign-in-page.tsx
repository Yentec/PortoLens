import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';

export function SignInPage() {
  const { t } = useTranslation();

  return <Page title={t('signIn.title')} />;
}

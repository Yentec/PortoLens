import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';

interface CheckInboxPageProps {
  readonly email: string;
  /** What to do with the email. */
  readonly children: ReactNode;
}

/**
 * After a request that the API answers by email. It says the same whether the address has an account
 * or not: the page does not know, and must not suggest it.
 */
export function CheckInboxPage({ email, children }: CheckInboxPageProps) {
  const { t } = useTranslation();

  return (
    <Page title={t('checkInbox.title')}>
      <p>{t('checkInbox.sent', { email })}</p>
      <p>{children}</p>
      <p>{t('checkInbox.nothing')}</p>
    </Page>
  );
}

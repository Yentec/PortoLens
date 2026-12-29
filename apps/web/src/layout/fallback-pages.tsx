import { type ErrorComponentProps, Link, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../api/error-message';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Page } from './page';

/** Instead of a page that could not be loaded, or that a bug of the web app broke. */
export function ErrorPage({ error }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <Page title={t('page.failed')}>
      <Alert>{errorMessage(error, t)}</Alert>
      <Button variant="primary" onClick={() => void router.invalidate()}>
        {t('page.retry')}
      </Button>
    </Page>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <Page title={t('page.notFound')}>
      <Link to="/">{t('page.home')}</Link>
    </Page>
  );
}

/** Shown by the router when a page takes more than one second to load. */
export function PendingPage() {
  const { t } = useTranslation();

  return (
    <p role="status" className="text-muted-foreground">
      {t('page.loading')}
    </p>
  );
}

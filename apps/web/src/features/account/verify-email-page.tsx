import { emptyResponseSchema, verifyEmailRequestSchema } from '@portolens/contracts';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { PasswordField } from '../../forms/password-field';
import { Page } from '../../layout/page';
import { Alert } from '../../ui/alert';
import { useChangeSession } from '../session/use-change-session';
import { useEmailedToken } from './use-emailed-token';

/**
 * Opened by the link of the email that follows a sign-up. The password is asked again: it proves that
 * whoever reads the email is the one who created the account (ADR 0033).
 */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const token = useEmailedToken();
  const changeSession = useChangeSession();

  return (
    <Page title={t('verifyEmail.title')}>
      {token === null ? (
        <Alert>{t('verifyEmail.noToken')}</Alert>
      ) : (
        <>
          <p>{t('verifyEmail.explanation')}</p>
          <ApiForm
            request={verifyEmailRequestSchema}
            answer={emptyResponseSchema}
            path="/api/v1/auth/verify-email"
            added={{ token }}
            submitLabel={t('verifyEmail.submit')}
            onSuccess={() => {
              changeSession('/');
            }}
          >
            <PasswordField
              autoComplete="current-password"
              label={t('password.label')}
              expected={t('password.missing')}
            />
          </ApiForm>
        </>
      )}
      <p>
        <Link to="/sign-in">{t('verifyEmail.signIn')}</Link>
      </p>
    </Page>
  );
}

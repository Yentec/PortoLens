import { emptyResponseSchema, signInRequestSchema } from '@portolens/contracts';
import { Link, useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { PasswordField } from '../../forms/password-field';
import { TextField } from '../../forms/text-field';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { pageAfterSignIn } from './requested-page';
import { useChangeSession } from './use-change-session';

export function SignInPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const changeSession = useChangeSession();
  const nextPage = useLocation({ select: pageAfterSignIn });

  return (
    <Page title={t('signIn.title')}>
      <ApiForm
        request={signInRequestSchema}
        answer={emptyResponseSchema}
        path="/api/v1/auth/sign-in"
        added={{ language }}
        submitLabel={t('signIn.submit')}
        onSuccess={() => {
          changeSession(nextPage);
        }}
      >
        <TextField
          name="email"
          type="email"
          autoComplete="username"
          label={t('email.label')}
          expected={t('email.expected')}
        />
        <PasswordField
          autoComplete="current-password"
          label={t('password.label')}
          expected={t('password.missing')}
        />
      </ApiForm>
      <p>
        <Link to="/forgot-password">{t('signIn.forgotPassword')}</Link>
      </p>
      <p>
        <Link to="/sign-up">{t('signIn.signUp')}</Link>
      </p>
    </Page>
  );
}

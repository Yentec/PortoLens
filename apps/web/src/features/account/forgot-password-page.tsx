import { emptyResponseSchema, forgotPasswordRequestSchema } from '@portolens/contracts';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { TextField } from '../../forms/text-field';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { CheckInboxPage } from './check-inbox-page';

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const [email, setEmail] = useState<string>();

  if (email !== undefined) {
    return (
      <CheckInboxPage sent={t('forgotPassword.sent', { email })}>
        {t('forgotPassword.next')}
      </CheckInboxPage>
    );
  }
  return (
    <Page title={t('forgotPassword.title')}>
      <p>{t('forgotPassword.explanation')}</p>
      <ApiForm
        request={forgotPasswordRequestSchema}
        answer={emptyResponseSchema}
        path="/api/v1/auth/forgot-password"
        added={{ language }}
        submitLabel={t('forgotPassword.submit')}
        onSuccess={(_answer, sent) => {
          setEmail(sent.email);
        }}
      >
        <TextField
          name="email"
          type="email"
          autoComplete="username"
          label={t('email.label')}
          expected={t('email.expected')}
        />
      </ApiForm>
      <p>
        <Link to="/sign-in">{t('forgotPassword.signIn')}</Link>
      </p>
    </Page>
  );
}

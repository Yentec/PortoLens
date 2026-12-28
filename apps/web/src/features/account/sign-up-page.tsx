import { emptyResponseSchema, PASSWORD_LENGTH, signUpRequestSchema } from '@portolens/contracts';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { PasswordField } from '../../forms/password-field';
import { TextField } from '../../forms/text-field';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { CheckInboxPage } from './check-inbox-page';

export function SignUpPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const [email, setEmail] = useState<string>();

  if (email !== undefined) {
    return <CheckInboxPage sent={t('signUp.sent', { email })}>{t('signUp.next')}</CheckInboxPage>;
  }
  return (
    <Page title={t('signUp.title')}>
      <ApiForm
        request={signUpRequestSchema}
        answer={emptyResponseSchema}
        path="/api/v1/auth/sign-up"
        added={{ language }}
        submitLabel={t('signUp.submit')}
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
        <PasswordField
          autoComplete="new-password"
          label={t('password.label')}
          expected={t('password.rule', PASSWORD_LENGTH)}
        />
      </ApiForm>
      <p>
        <Link to="/sign-in">{t('signUp.signIn')}</Link>
      </p>
    </Page>
  );
}

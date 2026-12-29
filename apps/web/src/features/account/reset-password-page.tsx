import {
  emptyResponseSchema,
  PASSWORD_LENGTH,
  resetPasswordRequestSchema,
} from '@portolens/contracts';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { PasswordField } from '../../forms/password-field';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { Alert } from '../../ui/alert';
import { useChangeSession } from '../session/use-change-session';
import { useEmailedToken } from './use-emailed-token';

/** Opened by the link of the email that follows a forgotten password (ADR 0033). */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const token = useEmailedToken();
  const changeSession = useChangeSession();
  const [usedToken, setUsedToken] = useState<string>();

  // Not a boolean: another link may be opened in this tab, whose password is still to be chosen.
  if (token !== null && token === usedToken) {
    return <PasswordChangedPage />;
  }
  return (
    <Page title={t('resetPassword.title')}>
      {token === null ? (
        <Alert>{t('resetPassword.noToken')}</Alert>
      ) : (
        <ApiForm
          request={resetPasswordRequestSchema}
          answer={emptyResponseSchema}
          path="/api/v1/auth/reset-password"
          added={{ token, language }}
          submitLabel={t('resetPassword.submit')}
          onSuccess={(_answer, sent) => {
            changeSession();
            setUsedToken(sent.token);
          }}
        >
          <PasswordField
            autoComplete="new-password"
            label={t('resetPassword.password')}
            expected={t('password.rule', PASSWORD_LENGTH)}
          />
        </ApiForm>
      )}
      <p>
        <Link to="/forgot-password">{t('resetPassword.askAgain')}</Link>
      </p>
    </Page>
  );
}

/**
 * The API has closed every session of the account and opened none. Said here rather than on the
 * sign-in page, which does not open where someone else is signed in.
 */
function PasswordChangedPage() {
  const { t } = useTranslation();

  return (
    <Page title={t('passwordChanged.title')}>
      <p>{t('passwordChanged.explanation')}</p>
      <p>
        <Link to="/sign-in">{t('passwordChanged.signIn')}</Link>
      </p>
    </Page>
  );
}

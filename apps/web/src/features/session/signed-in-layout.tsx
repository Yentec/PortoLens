import { emptyResponseSchema } from '@portolens/contracts';
import { getRouteApi, Outlet } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { useApiPost } from '../../api/use-api-post';
import { useChangeSession } from './use-change-session';

const signedInRoute = getRouteApi('/signed-in');

/** What every page that needs a session has around it: who is signed in, and the way out. */
export function SignedInLayout() {
  const { t } = useTranslation();
  const { me } = signedInRoute.useRouteContext();
  const changeSession = useChangeSession();
  const signOut = useApiPost(emptyResponseSchema, '/api/v1/auth/sign-out');

  return (
    <>
      <section aria-label={t('session.label')}>
        <span>{t('session.signedInAs', { email: me.user.email })}</span>{' '}
        <button
          type="button"
          aria-disabled={signOut.isPending}
          onClick={() => {
            signOut.mutate(
              {},
              {
                onSuccess: () => {
                  changeSession('/sign-in');
                },
              },
            );
          }}
        >
          {t('session.signOut')}
        </button>
        {signOut.isError && <p role="alert">{errorMessage(signOut.error, t)}</p>}
      </section>
      <Outlet />
    </>
  );
}

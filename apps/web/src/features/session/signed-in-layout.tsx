import { emptyResponseSchema } from '@portolens/contracts';
import { getRouteApi, Outlet } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { useApiPost } from '../../api/use-api-post';
import { Alert } from '../../ui/alert';
import { Button } from '../../ui/button';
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
      <section aria-label={t('session.label')} className="mb-6 space-y-2 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="wrap-anywhere text-muted">
            {t('session.signedInAs', { email: me.user.email })}
          </span>
          <Button
            isPending={signOut.isPending}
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
          </Button>
        </div>
        {signOut.isError && <Alert>{errorMessage(signOut.error, t)}</Alert>}
      </section>
      <Outlet />
    </>
  );
}

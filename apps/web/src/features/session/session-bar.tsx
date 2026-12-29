import { emptyResponseSchema } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { errorMessage } from '../../api/error-message';
import { useApiPost } from '../../api/use-api-post';
import { Alert } from '../../ui/alert';
import { Button } from '../../ui/button';
import { useChangeSession } from './use-change-session';

/** Who is signed in, and the way out. */
export function SessionBar({ email }: { readonly email: string }) {
  const { t } = useTranslation();
  const changeSession = useChangeSession();
  const signOut = useApiPost(emptyResponseSchema, '/api/v1/auth/sign-out');

  return (
    <section aria-label={t('session.label')} className="w-full space-y-2 text-sm sm:w-auto">
      <div className="flex items-center justify-between gap-4">
        <span className="wrap-anywhere text-muted-foreground">
          {t('session.signedInAs', { email })}
        </span>
        <span className="shrink-0">
          <Button
            variant="ghost"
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
        </span>
      </div>
      {signOut.isError && <Alert>{errorMessage(signOut.error, t)}</Alert>}
    </section>
  );
}

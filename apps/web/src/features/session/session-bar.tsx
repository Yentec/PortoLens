import { emptyResponseSchema } from '@portolens/contracts';
import { LogOutIcon } from 'lucide-react';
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
    <section
      aria-label={t('session.label')}
      className="mt-2 grid justify-items-start gap-1 border-t border-border pt-3 text-sm"
    >
      <p className="wrap-anywhere text-muted-foreground">{t('session.signedInAs', { email })}</p>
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
        <LogOutIcon aria-hidden className="size-4" />
        {t('session.signOut')}
      </Button>
      {signOut.isError && <Alert>{errorMessage(signOut.error, t)}</Alert>}
    </section>
  );
}

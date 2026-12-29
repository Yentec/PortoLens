import { useMatch } from '@tanstack/react-router';

import { AppearanceSwitcher } from '../appearance/appearance-switcher';
import { SessionBar } from '../features/session/session-bar';
import { LanguageSwitcher } from '../i18n/language-switcher';

/** What is the same on every page: who is signed in, the language and the look. */
export function Settings() {
  // Only the pages that need a session know who is signed in, once the API has said it.
  const email = useMatch({
    from: '/signed-in',
    shouldThrow: false,
    select: ({ status, context }) => (status === 'success' ? context.me.user.email : undefined),
  });

  return (
    <>
      <LanguageSwitcher />
      <AppearanceSwitcher />
      {email !== undefined && <SessionBar email={email} />}
    </>
  );
}

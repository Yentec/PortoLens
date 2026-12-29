import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TextField } from './text-field';

interface PasswordFieldProps {
  readonly label: string;
  readonly expected: string;
  /** Tells password managers whether to fill the field or to suggest a new password. */
  readonly autoComplete: 'current-password' | 'new-password';
}

/** Typed once, and shown on demand: a second field would only be copied from the first one. */
export function PasswordField(props: PasswordFieldProps) {
  const { t } = useTranslation();
  const [isShown, setIsShown] = useState(false);

  return (
    <>
      <TextField
        {...props}
        name="password"
        isRule={props.autoComplete === 'new-password'}
        type={isShown ? 'text' : 'password'}
      />
      <label className="flex items-center gap-2 text-sm">
        {/* Without a name: it is not part of the request. */}
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={isShown}
          onChange={(event) => {
            setIsShown(event.target.checked);
          }}
        />
        {t('password.show')}
      </label>
    </>
  );
}

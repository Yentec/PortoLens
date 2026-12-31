import { XIcon } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { FIELD_LOOK } from './input';

interface SearchInputProps {
  /** Its name, also shown while it is empty. */
  readonly label: string;
  readonly maxLength: number;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

/** A text to look for, with a cross that erases it. */
export function SearchInput({ label, maxLength, value, onChange }: SearchInputProps) {
  const { t } = useTranslation();
  const field = useRef<HTMLInputElement>(null);

  return (
    <div className="relative w-full min-w-0">
      <input
        ref={field}
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        // Chrome and Edge have a cross of their own, which comes and goes with the mouse. Firefox has none.
        className={`pe-10 [&::-webkit-search-cancel-button]:appearance-none ${FIELD_LOOK}`}
      />
      {value !== '' && (
        <button
          type="button"
          aria-label={t('search.clear')}
          onClick={() => {
            onChange('');
            // The cross leaves the page: the next search is typed at once.
            field.current?.focus();
          }}
          className="absolute inset-y-0 end-0 cursor-pointer rounded-lg px-3 text-muted-foreground -outline-offset-2 hover:text-foreground"
        >
          <XIcon aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}

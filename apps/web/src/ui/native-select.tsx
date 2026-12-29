import { ChevronDownIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

import { FIELD_LOOK } from './input';

/** The list of the browser, which each phone shows in its own way. */
export function NativeSelect(props: Omit<ComponentProps<'select'>, 'className'>) {
  return (
    <span className="relative block min-w-0">
      <select {...props} className={`${FIELD_LOOK} appearance-none pe-9`} />
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}

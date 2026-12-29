import type { ComponentProps } from 'react';

/** What a field looks like, whatever its type. Larger under a finger: a phone zooms in on smaller text. */
export const FIELD_LOOK =
  'min-h-9 w-full min-w-0 rounded-lg border border-input bg-card px-3 py-1.5 text-sm text-foreground aria-invalid:border-destructive pointer-coarse:min-h-11 pointer-coarse:text-base';

export function Input(props: Omit<ComponentProps<'input'>, 'className'>) {
  return <input {...props} className={FIELD_LOOK} />;
}

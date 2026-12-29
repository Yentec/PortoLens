import { CircleAlertIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Says what went wrong. A screen reader reads it as soon as it appears. */
export function Alert({ children }: { readonly children: ReactNode }) {
  return (
    <p
      role="alert"
      className="flex gap-2 rounded-lg border border-destructive bg-card px-3 py-2 text-sm text-destructive"
    >
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

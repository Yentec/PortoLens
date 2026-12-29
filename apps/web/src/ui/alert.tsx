import type { ReactNode } from 'react';

/** Says what went wrong. A screen reader reads it as soon as it appears. */
export function Alert({ children }: { readonly children: ReactNode }) {
  return (
    <p role="alert" className="border-s-4 border-danger ps-3">
      {children}
    </p>
  );
}

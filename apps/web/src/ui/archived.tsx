import type { ReactNode } from 'react';

import { Card } from './card';

interface ArchivedProps {
  /** What is inside, and how much of it. */
  readonly label: string;
  readonly children: ReactNode;
}

/** What is no longer used, folded at the end of a page. */
export function Archived({ label, children }: ArchivedProps) {
  return (
    <details>
      <summary className="cursor-pointer py-2 text-sm text-muted-foreground">{label}</summary>
      <Card>{children}</Card>
    </details>
  );
}

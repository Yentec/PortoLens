import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface CardProps {
  readonly title?: string;
  /** Decorates the title. */
  readonly Icon?: LucideIcon;
  /** What to know about everything that is inside. */
  readonly note?: string | undefined;
  readonly children: ReactNode;
}

/** A part of a page, framed. */
export function Card({ title, Icon, note, children }: CardProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      {title !== undefined && (
        <header className="border-b border-border px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            {Icon && <Icon aria-hidden className="size-4 shrink-0 text-primary" />}
            {title}
          </h2>
          {note !== undefined && (
            <p className="text-sm text-muted-foreground first-letter:uppercase">{note}</p>
          )}
        </header>
      )}
      {children}
    </section>
  );
}

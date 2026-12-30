import { Popover } from '@base-ui/react/popover';

interface InfoBadgeProps {
  /** The text of the badge. */
  readonly text: string;
  /** Its name for a screen reader: several badges of a page have the same text. */
  readonly label: string;
  /** What it shows. */
  readonly info: string;
}

/**
 * A badge that shows a longer text under the mouse. Not a tooltip: a finger has nothing to hover with, so that a
 * press opens it too.
 */
export function InfoBadge({ text, label, info }: InfoBadgeProps) {
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={150}
        aria-label={label}
        // Larger than it looks, for a finger.
        className="relative cursor-pointer rounded-full bg-secondary px-2 text-xs text-secondary-foreground after:absolute after:-inset-x-1 after:-inset-y-2"
      >
        {text}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} collisionPadding={8}>
          <Popover.Popup
            aria-label={label}
            className="max-h-(--available-height) max-w-[min(20rem,var(--available-width))] overflow-y-auto rounded-lg border border-border bg-card px-3 py-2 text-sm wrap-anywhere whitespace-pre-line text-foreground shadow-lg transition-opacity outline-none starting:opacity-0"
          >
            {info}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

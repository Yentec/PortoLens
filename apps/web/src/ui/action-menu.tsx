import { Menu } from '@base-ui/react/menu';
import { ChevronDownIcon, EllipsisIcon, type LucideIcon } from 'lucide-react';

import { Button } from './button';

interface Action {
  readonly label: string;
  readonly Icon: LucideIcon;
  readonly onChoose: () => void;
}

interface ActionMenuProps {
  /** What the actions are for: the text of the button or, in a list, its name for screen readers. */
  readonly label: string;
  /** On each line of a list: three dots instead of the text. */
  readonly isInList?: boolean;
  /** While one of the actions is being done. */
  readonly isPending?: boolean;
  readonly actions: readonly Action[];
}

/**
 * What can be done with something, behind one button. The menu leaves the page when it closes: a request sent
 * by an action belongs to the component around it.
 */
export function ActionMenu({
  label,
  isInList = false,
  isPending = false,
  actions,
}: ActionMenuProps) {
  return (
    // Not modal: the page can still be scrolled.
    <Menu.Root modal={false}>
      <Menu.Trigger
        render={
          isInList ? (
            <Button variant="ghost" aria-label={label} isPending={isPending}>
              <EllipsisIcon aria-hidden className="size-4" />
            </Button>
          ) : (
            <Button isPending={isPending}>
              {label}
              <ChevronDownIcon aria-hidden className="size-4" />
            </Button>
          )
        }
      />
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} collisionPadding={8}>
          <Menu.Popup className="max-h-(--available-height) min-w-40 overflow-y-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-lg transition-opacity outline-none starting:opacity-0">
            {actions.map(({ label: action, Icon, onChoose }) => (
              <Menu.Item
                key={action}
                onClick={() => {
                  // Once: a second choice would share the request, and say twice that it is done.
                  if (!isPending) {
                    onChoose();
                  }
                }}
                className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none data-highlighted:bg-muted pointer-coarse:min-h-11 pointer-coarse:text-base"
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                {action}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

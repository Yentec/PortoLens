import { Select as BaseSelect } from '@base-ui/react/select';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';

import { FIELD_LOOK } from './input';

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  /** The title above it, in a `Combobox`. The options of a group follow each other. */
  readonly group?: string;
}

interface SelectProps {
  readonly id?: string;
  /** Sends the value with the form around it. */
  readonly name?: string;
  readonly options: readonly SelectOption[];
  /** What is chosen, when the caller keeps it. */
  readonly value?: string;
  /** What is chosen from the start, otherwise. */
  readonly defaultValue?: string;
  readonly onChange?: (value: string) => void;
  /** Without a border, for a list inside of something else. */
  readonly isQuiet?: boolean;
  /** For a list that has no visible label. */
  readonly 'aria-label'?: string;
  readonly 'aria-invalid'?: boolean;
  readonly 'aria-describedby'?: string | undefined;
}

/** One of a few values, or of many: typing the first letters goes to the right one. */
export function Select({
  name,
  options,
  value,
  defaultValue,
  onChange,
  isQuiet = false,
  ...trigger
}: SelectProps) {
  // The page may read a newer one while the form is open: what the user sees does not change under them.
  const [initial] = useState(defaultValue);

  return (
    <BaseSelect.Root
      items={options}
      name={name}
      // Not both: `undefined` would still be a value that the caller keeps.
      {...(value === undefined ? { defaultValue: initial } : { value })}
      onValueChange={(chosen) => {
        if (chosen !== null) {
          onChange?.(chosen);
        }
      }}
      // A press outside closes the list only, not the dialog around it.
      modal
    >
      <BaseSelect.Trigger
        {...trigger}
        className={`flex cursor-pointer items-center justify-between gap-2 text-start ${
          isQuiet
            ? 'min-h-9 rounded-lg px-2 text-sm font-medium hover:bg-muted pointer-coarse:min-h-11 pointer-coarse:text-base'
            : FIELD_LOOK
        }`}
      >
        <BaseSelect.Value className="truncate" />
        <ChevronDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner alignItemWithTrigger={false} sideOffset={4} collisionPadding={8}>
          <BaseSelect.Popup className="max-h-[min(20rem,var(--available-height))] min-w-(--anchor-width) overflow-y-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-lg transition-opacity starting:opacity-0">
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  className="flex min-h-9 cursor-pointer items-center justify-between gap-4 rounded-md px-2 text-sm outline-none data-highlighted:bg-muted data-selected:font-medium pointer-coarse:min-h-11 pointer-coarse:text-base"
                >
                  <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator>
                    <CheckIcon aria-hidden className="size-4" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}

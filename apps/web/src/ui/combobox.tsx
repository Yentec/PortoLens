import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import type { BaseUIEvent } from '@base-ui/react/types';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FIELD_LOOK } from './input';
import { matchesSearch } from './matches-search';
import type { SelectOption } from './select';

interface ComboboxProps {
  readonly id: string;
  /** Sends the value with the form around it: nothing is chosen when it is empty. */
  readonly name?: string;
  /** The same array from one render to the next: the list is prepared again for another one. */
  readonly options: readonly SelectOption[];
  /** What is chosen, when the caller keeps it. */
  readonly value?: string;
  /** What is chosen from the start, otherwise. */
  readonly defaultValue?: string | undefined;
  /** Without a value when the text was erased. */
  readonly onChange?: (value: string) => void;
  /** For a list that has no visible label. */
  readonly 'aria-label'?: string;
  readonly 'aria-invalid'?: boolean;
  readonly 'aria-describedby'?: string | undefined;
}

/**
 * One of many values, found by typing the beginning of its words (ADR 0047). For a few values, `Select`.
 *
 * Three keys do not answer as in Base UI: see `answerKey`.
 */
export function Combobox({
  name,
  options,
  value: keptValue,
  defaultValue,
  onChange,
  ...input
}: ComboboxProps) {
  const { t } = useTranslation();
  const [ownValue, setOwnValue] = useState(defaultValue ?? null);
  const value = keptValue ?? ownValue;
  const items = useMemo(
    () =>
      BaseCombobox.createItems<SelectOption, string>(groupsOf(options) ?? options, {
        getValue: (option) => option.value,
        getLabel: (option) => option.label,
      }),
    [options],
  );
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  /** The option that Enter would choose. */
  const reached = useRef<string>(undefined);
  /** Whether the text is a search, and not the name of what is chosen. */
  const isSearching = useRef(false);

  function choose(chosen: string | null): void {
    setOwnValue(chosen);
    onChange?.(chosen ?? '');
  }

  /** The next search replaces the name that is there. */
  function selectName(): void {
    if (!isSearching.current && field.current === document.activeElement) {
      field.current?.select();
    }
  }
  // The name also comes back when a search is given up, a moment after the list has closed.
  useEffect(selectName, [isOpen, text]);

  function answerKey(event: BaseUIEvent<KeyboardEvent>): void {
    // As Enter does: whoever types and goes to the next field would leave an empty one behind, without a word.
    if (event.key === 'Tab' && !event.shiftKey && isSearching.current && reached.current) {
      choose(reached.current);
    }
    // The form would leave with the former value, while the field shows a search that finds nothing.
    if (event.key === 'Enter' && isOpen && !reached.current) {
      event.preventDefault();
    }
    // Once the list is closed, it would erase what is chosen, instead of closing the dialog.
    if (event.key === 'Escape' && !isOpen) {
      event.preventBaseUIHandler();
    }
  }

  return (
    <BaseCombobox.Root
      items={items}
      name={name}
      value={value}
      onValueChange={choose}
      filter={(option, search) => matchesSearch(option.label, search)}
      onInputValueChange={(newText, { reason }) => {
        setText(newText);
        isSearching.current = reason === 'input-change' && newText.trim() !== '';
      }}
      onItemHighlighted={(highlighted) => {
        reached.current = highlighted;
      }}
      onOpenChange={(willBeOpen) => {
        setIsOpen(willBeOpen);
        if (!willBeOpen) {
          isSearching.current = false;
        }
      }}
      autoHighlight
      // A press outside closes the list only, not the dialog around it.
      modal
    >
      <BaseCombobox.InputGroup className="relative">
        <BaseCombobox.Input
          {...input}
          onKeyDown={answerKey}
          ref={field}
          onFocus={selectName}
          onMouseUp={(event) => {
            // The browser would then remove the selection of a field that had the focus already.
            if (!isSearching.current) {
              event.preventDefault();
            }
          }}
          onClick={selectName}
          className={`pe-9 ${FIELD_LOOK}`}
        />
        <BaseCombobox.Trigger
          aria-label={t('combobox.open')}
          // The arrow down opens the list from the field: one stop less for the keyboard.
          tabIndex={-1}
          className="absolute inset-y-0 end-0 cursor-pointer px-3 text-muted-foreground"
        >
          <ChevronDownIcon aria-hidden className="size-4" />
        </BaseCombobox.Trigger>
      </BaseCombobox.InputGroup>
      <BaseCombobox.Portal>
        <BaseCombobox.Positioner sideOffset={4} collisionPadding={8}>
          <BaseCombobox.Popup className="max-h-[min(20rem,var(--available-height))] w-(--anchor-width) overflow-y-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-lg transition-opacity starting:opacity-0">
            {/* Always there: a screen reader says what changes in it. */}
            <BaseCombobox.Empty className="p-2 text-sm text-muted-foreground empty:p-0 pointer-coarse:text-base">
              {t('combobox.empty')}
            </BaseCombobox.Empty>
            <BaseCombobox.List>
              {(entry: SelectOption | OptionGroup) =>
                'items' in entry ? (
                  <BaseCombobox.Group key={entry.title} items={entry.items}>
                    <BaseCombobox.GroupLabel className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                      {entry.title}
                    </BaseCombobox.GroupLabel>
                    <BaseCombobox.Collection>
                      {(option: SelectOption) => <Option key={option.value} {...option} />}
                    </BaseCombobox.Collection>
                  </BaseCombobox.Group>
                ) : (
                  <Option key={entry.value} {...entry} />
                )
              }
            </BaseCombobox.List>
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </BaseCombobox.Root>
  );
}

function Option({ value, label }: SelectOption) {
  return (
    <BaseCombobox.Item
      value={value}
      className="flex min-h-9 cursor-pointer items-center justify-between gap-4 rounded-md px-2 text-sm outline-none data-highlighted:bg-muted data-selected:font-medium pointer-coarse:min-h-11 pointer-coarse:text-base"
    >
      {label}
      <BaseCombobox.ItemIndicator>
        <CheckIcon aria-hidden className="size-4" />
      </BaseCombobox.ItemIndicator>
    </BaseCombobox.Item>
  );
}

interface OptionGroup {
  readonly title: string;
  readonly items: readonly SelectOption[];
}

/** The options under their titles, when they have one. */
function groupsOf(options: readonly SelectOption[]): readonly OptionGroup[] | undefined {
  if (options[0]?.group === undefined) {
    return undefined;
  }
  return [...Map.groupBy(options, ({ group = '' }) => group)].map(([title, items]) => ({
    title,
    items,
  }));
}

import { Popover } from '@base-ui/react/popover';
import { CalendarIcon } from 'lucide-react';
import { type KeyboardEvent, type RefObject, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatDate } from '../i18n/format-date';
import { useLanguage } from '../i18n/use-language';
import { Calendar } from './calendar';
import { FIELD_LOOK } from './input';
import { readDate } from './read-date';

interface DatePickerProps {
  readonly id: string;
  /** Sends the day, as `YYYY-MM-DD`, with the form around it: nothing when what is typed is not one. */
  readonly name?: string;
  /** The day that is chosen from the start. */
  readonly defaultValue?: string;
  /** The day, when the caller keeps it: `undefined` for none. It goes with `onChange`. */
  readonly value?: string | undefined;
  /**
   * Once a day is chosen, or typed and the field left: `1` is a day too, on the way to `12/03`. What cannot be read
   * changes nothing, and the former day comes back.
   */
  readonly onChange?: (day: string | undefined) => void;
  /** Today, which is also the last day that can be typed or chosen. */
  readonly today: string;
  /** The field, for a caller that gives it the focus. */
  readonly inputRef?: RefObject<HTMLInputElement | null> | undefined;
  readonly 'aria-invalid'?: boolean;
  readonly 'aria-describedby'?: string | undefined;
}

/**
 * A day, typed (ADR 0047) or chosen in a calendar: beside the field on a wide window, at the bottom of a phone. The
 * one of the browser cannot take our colours, and does not look the same from one browser to another (ADR 0044).
 */
export function DatePicker({
  name,
  defaultValue,
  value,
  onChange,
  today,
  inputRef,
  ...input
}: DatePickerProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [day, setDay] = useState(value ?? defaultValue);
  const [keptDay, setKeptDay] = useState(value);
  /** What is being typed, or could not be read. Otherwise, the field shows the day itself. */
  const [typed, setTyped] = useState<string>();
  const [isOpen, setIsOpen] = useState(false);
  // The caller has another day: another period was chosen, or the user went back.
  if (value !== keptDay) {
    setKeptDay(value);
    setDay(value);
    setTyped(undefined);
  }
  const ownRef = useRef<HTMLInputElement>(null);
  const field = inputRef ?? ownRef;
  const reachedDay = useRef<HTMLButtonElement>(null);
  /** Whether the press that is in progress is the one that enters the field. */
  const isEntering = useRef(false);
  /** Whether a finger was the last to use the calendar. Base UI does not tell when a day is chosen. */
  const isTouched = useRef(false);

  /** What was typed is over. */
  function settle(): void {
    if (onChange === undefined) {
      // In full: the year that was understood is there to see.
      if (day !== undefined) {
        setTyped(undefined);
      }
      return;
    }
    const isErased = typed?.trim() === '';
    const settled = day ?? (isErased ? undefined : value);
    setDay(settled);
    setTyped(undefined);
    if (settled !== value) {
      onChange(settled);
    }
  }

  function answerKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && onChange !== undefined) {
      settle();
    }
    if (event.key === 'ArrowDown') {
      // The caret would go to the end of the text.
      event.preventDefault();
      setIsOpen(true);
    }
  }

  return (
    // Modal: a press outside closes the calendar only, not the dialog around it.
    <Popover.Root modal open={isOpen} onOpenChange={setIsOpen}>
      <input type="hidden" name={name} value={day ?? ''} />
      <div className="relative">
        <input
          {...input}
          ref={field}
          autoComplete="off"
          inputMode="numeric"
          value={typed ?? (day === undefined ? '' : inDigits(day))}
          onChange={(event) => {
            setTyped(event.target.value);
            setDay(readDate(event.target.value, language, today));
          }}
          onBlur={settle}
          onKeyDown={answerKey}
          // What is typed replaces the day that is there. A second press places the caret, to correct it.
          onFocus={(event) => {
            event.target.select();
          }}
          onMouseDown={() => {
            isEntering.current = document.activeElement !== field.current;
          }}
          onClick={(event) => {
            if (isEntering.current) {
              event.currentTarget.select();
            }
          }}
          className={`pe-10 tabular-nums ${FIELD_LOOK}`}
        />
        <Popover.Trigger
          aria-label={t('calendar.title')}
          // The arrow down opens the calendar from the field: one stop less for the keyboard.
          tabIndex={-1}
          className="absolute inset-y-0 end-0 cursor-pointer px-3 text-muted-foreground"
        >
          <CalendarIcon aria-hidden className="size-4" />
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Backdrop className="fixed inset-0 bg-backdrop transition-opacity md:hidden starting:opacity-0" />
        {/* Base UI writes where it is on the element itself: on a phone, `!` is needed to put it elsewhere. */}
        <Popover.Positioner
          anchor={field}
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="max-md:fixed! max-md:inset-x-0! max-md:top-auto! max-md:bottom-0! max-md:transform-none!"
        >
          <Popover.Popup
            aria-label={t('calendar.title')}
            initialFocus={reachedDay}
            onPointerDown={({ pointerType }) => {
              isTouched.current = pointerType === 'touch';
            }}
            onKeyDown={() => {
              isTouched.current = false;
            }}
            // Under a finger, the field would open the keyboard of the phone: the button takes the focus.
            finalFocus={(closeType) =>
              closeType === 'touch' || (closeType === '' && isTouched.current) || field.current
            }
            className="max-h-dvh overflow-y-auto border-border bg-card p-3 text-foreground shadow-lg transition-opacity max-md:rounded-t-xl max-md:border-t max-md:pb-6 md:w-76 md:rounded-xl md:border starting:opacity-0 md:pointer-coarse:w-88"
          >
            <Calendar
              value={day}
              today={today}
              reachedDay={reachedDay}
              onChoose={(chosen) => {
                setDay(chosen);
                setTyped(undefined);
                setIsOpen(false);
                onChange?.(chosen);
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );

  /** As it is typed: `28/12/2026`, or `12/28/2026` in English. */
  function inDigits(date: string): string {
    return formatDate(date, language, { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
}

import { Popover } from '@base-ui/react/popover';
import { CalendarIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatDate } from '../i18n/format-date';
import { useLanguage } from '../i18n/use-language';
import { Calendar } from './calendar';
import { FIELD_LOOK } from './input';

interface DatePickerProps {
  readonly id: string;
  /** Sends the day, as `YYYY-MM-DD`, with the form around it. */
  readonly name: string;
  readonly defaultValue: string;
  /** Today, which is also the last day that can be chosen. */
  readonly today: string;
  /** Identifier of the label. */
  readonly labelId: string;
  readonly 'aria-invalid'?: boolean;
  readonly 'aria-describedby'?: string | undefined;
}

/**
 * A day, chosen in a calendar: beside the field on a wide window, at the bottom of a phone. The one of the browser
 * cannot take our colours, and does not look the same from one browser to another (ADR 0044).
 */
export function DatePicker({ labelId, name, defaultValue, today, ...trigger }: DatePickerProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [value, setValue] = useState(defaultValue);
  const [isOpen, setIsOpen] = useState(false);
  const reachedDay = useRef<HTMLButtonElement>(null);

  return (
    // Modal: a press outside closes the calendar only, not the dialog around it.
    <Popover.Root modal open={isOpen} onOpenChange={setIsOpen}>
      <input type="hidden" name={name} value={value} />
      <Popover.Trigger
        {...trigger}
        // A button is not a field: the label alone would not say which day it is.
        aria-labelledby={`${labelId} ${trigger.id}-day`}
        className={`flex cursor-pointer items-center justify-between gap-2 text-start ${FIELD_LOOK}`}
      >
        <span id={`${trigger.id}-day`}>{formatDate(value, language)}</span>
        <CalendarIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Backdrop className="fixed inset-0 bg-backdrop transition-opacity md:hidden starting:opacity-0" />
        {/* Base UI writes where it is on the element itself: on a phone, `!` is needed to put it elsewhere. */}
        <Popover.Positioner
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className="max-md:fixed! max-md:inset-x-0! max-md:top-auto! max-md:bottom-0! max-md:transform-none!"
        >
          <Popover.Popup
            aria-label={t('calendar.title')}
            initialFocus={reachedDay}
            className="max-h-dvh overflow-y-auto border-border bg-card p-3 text-foreground shadow-lg transition-opacity max-md:rounded-t-xl max-md:border-t max-md:pb-6 md:w-76 md:rounded-xl md:border starting:opacity-0 md:pointer-coarse:w-88"
          >
            <Calendar
              value={value}
              today={today}
              reachedDay={reachedDay}
              onChoose={(day) => {
                setValue(day);
                setIsOpen(false);
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

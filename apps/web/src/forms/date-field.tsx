import type { RefObject } from 'react';

import { DatePicker } from '../ui/date-picker';
import { Field, type FieldProps } from './field';

interface DateFieldProps extends FieldProps {
  /** The day that is chosen from the start, as `YYYY-MM-DD`. */
  readonly defaultValue: string;
  /** Today in the workspace (`useToday`), which is also the last day that can be typed or chosen. */
  readonly today: string;
  /** To give it the focus. */
  readonly inputRef?: RefObject<HTMLInputElement | null>;
}

/**
 * A business date. The form sends nothing when what is typed is not a day: the contract of the request then refuses
 * the field.
 */
export function DateField({ defaultValue, today, inputRef, ...field }: DateFieldProps) {
  return (
    <Field {...field}>
      {(control) => (
        <DatePicker {...control} defaultValue={defaultValue} today={today} inputRef={inputRef} />
      )}
    </Field>
  );
}

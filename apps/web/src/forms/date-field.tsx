import { DatePicker } from '../ui/date-picker';
import { Field, type FieldProps } from './field';

interface DateFieldProps extends FieldProps {
  /** The day that is chosen from the start, as `YYYY-MM-DD`. */
  readonly defaultValue: string;
  /** Today in the workspace (`useToday`), which is also the last day that can be chosen. */
  readonly today: string;
}

/** A business date. It always has a value: a day is chosen, never typed. */
export function DateField({ defaultValue, today, ...field }: DateFieldProps) {
  return (
    <Field {...field}>
      {(control) => (
        <DatePicker
          {...control}
          labelId={`${control.id}-label`}
          defaultValue={defaultValue}
          today={today}
        />
      )}
    </Field>
  );
}

import { Combobox } from '../ui/combobox';
import type { SelectOption } from '../ui/select';
import { Field, type FieldProps } from './field';

interface ComboboxFieldProps extends FieldProps {
  /** The same array from one render to the next. */
  readonly options: readonly SelectOption[];
  /** Nothing is chosen without it: the contract of the request then refuses the field. */
  readonly defaultValue?: string | undefined;
}

/** One of many values, found by typing. For a few values, `SelectField`. */
export function ComboboxField({ options, defaultValue, ...field }: ComboboxFieldProps) {
  return (
    <Field {...field}>
      {(control) => <Combobox {...control} options={options} defaultValue={defaultValue} />}
    </Field>
  );
}

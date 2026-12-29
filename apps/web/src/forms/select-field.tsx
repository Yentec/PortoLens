import { Select } from '../ui/select';
import { Field, type FieldProps } from './field';

interface SelectFieldProps extends FieldProps {
  readonly options: readonly string[];
  /** The text of an option, when it is not the option itself. */
  readonly labelOf?: (option: string) => string;
  /** The one of `options` that is chosen from the start. */
  readonly defaultValue: string;
}

export function SelectField({ options, labelOf, defaultValue, ...field }: SelectFieldProps) {
  return (
    <Field {...field}>
      {(control) => (
        <Select
          {...control}
          defaultValue={defaultValue}
          options={options.map((option) => ({ value: option, label: labelOf?.(option) ?? option }))}
        />
      )}
    </Field>
  );
}

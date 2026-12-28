import { Field, type FieldProps } from './field';

interface SelectFieldProps extends FieldProps {
  readonly options: readonly string[];
  /** The one of `options` that is chosen from the start. */
  readonly defaultValue: string;
}

export function SelectField({ options, defaultValue, ...field }: SelectFieldProps) {
  return (
    <Field {...field}>
      {(control) => (
        <select {...control} defaultValue={defaultValue}>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

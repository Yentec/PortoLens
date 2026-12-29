import { NativeSelect } from '../ui/native-select';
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
        <NativeSelect {...control} defaultValue={defaultValue}>
          {options.map((option) => (
            <option key={option} value={option}>
              {labelOf?.(option) ?? option}
            </option>
          ))}
        </NativeSelect>
      )}
    </Field>
  );
}

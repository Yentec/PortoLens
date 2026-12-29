import type { ComponentProps } from 'react';

import { Input } from '../ui/input';
import { Field, type FieldProps } from './field';

type TextFieldProps = FieldProps &
  Pick<ComponentProps<'input'>, 'autoComplete' | 'defaultValue' | 'max' | 'type'>;

export function TextField({
  type = 'text',
  autoComplete,
  defaultValue,
  max,
  ...field
}: TextFieldProps) {
  return (
    <Field {...field}>
      {(control) => (
        <Input
          {...control}
          type={type}
          autoComplete={autoComplete}
          defaultValue={defaultValue}
          max={max}
        />
      )}
    </Field>
  );
}

import type { ComponentProps } from 'react';

import { Field, type FieldProps } from './field';

type TextFieldProps = FieldProps & Pick<ComponentProps<'input'>, 'autoComplete' | 'type'>;

export function TextField({ type = 'text', autoComplete, ...field }: TextFieldProps) {
  return (
    <Field {...field}>
      {(control) => <input {...control} type={type} autoComplete={autoComplete} />}
    </Field>
  );
}

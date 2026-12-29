import { useState } from 'react';

import { Input } from '../ui/input';
import { Field, type FieldProps } from './field';
import { readAmount } from './read-amount';

interface AmountFieldProps extends FieldProps {
  readonly defaultValue?: string | undefined;
}

/**
 * An amount, typed the way its user writes it. The form sends what `readAmount` understood, and nothing when
 * it did not: the contract of the request then refuses the field.
 *
 * Without `inputMode="decimal"`: this keyboard has no minus sign on an iPhone.
 */
export function AmountField({ name, defaultValue = '', ...field }: AmountFieldProps) {
  const [text, setText] = useState(defaultValue);

  return (
    <Field name={name} {...field}>
      {(control) => (
        <>
          <Input
            {...control}
            name={undefined}
            autoComplete="off"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
          <input type="hidden" name={name} value={readAmount(text) ?? ''} />
        </>
      )}
    </Field>
  );
}

import { type ComponentProps, useId } from 'react';

import { useIsInvalid } from './invalid-fields';

interface TextFieldProps extends Pick<ComponentProps<'input'>, 'autoComplete' | 'type'> {
  /** Property of the request that this field fills. */
  readonly name: string;
  readonly label: string;
  /** What is expected, shown when the value is refused. */
  readonly expected: string;
}

export function TextField({ name, label, expected, type = 'text', autoComplete }: TextFieldProps) {
  const id = useId();
  const isInvalid = useIsInvalid(name);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? `${id}-expected` : undefined}
      />
      {isInvalid && (
        <p id={`${id}-expected`} className="field-error">
          {expected}
        </p>
      )}
    </div>
  );
}

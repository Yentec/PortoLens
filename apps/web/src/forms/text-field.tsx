import { type ComponentProps, useId } from 'react';

import { useIsInvalid } from './invalid-fields';

interface TextFieldProps extends Pick<ComponentProps<'input'>, 'autoComplete' | 'type'> {
  /** Property of the request that this field fills. */
  readonly name: string;
  readonly label: string;
  /** What is expected, shown when the value is refused. */
  readonly expected: string;
  /** To show it from the start: a rule that nobody can guess. */
  readonly isRule?: boolean;
}

export function TextField({
  name,
  label,
  expected,
  isRule = false,
  type = 'text',
  autoComplete,
}: TextFieldProps) {
  const id = useId();
  const isInvalid = useIsInvalid(name);
  const isExplained = isInvalid || isRule;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        aria-invalid={isInvalid}
        aria-describedby={isExplained ? `${id}-expected` : undefined}
      />
      {isExplained && (
        <p id={`${id}-expected`} className={isInvalid ? 'field-error' : undefined}>
          {expected}
        </p>
      )}
    </div>
  );
}

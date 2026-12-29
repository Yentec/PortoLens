import { CircleAlertIcon } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { useIsInvalid } from './invalid-fields';

export interface FieldProps {
  /** Property of the request that this field fills. `opening.date` for one that is inside of another. */
  readonly name: string;
  readonly label: string;
  /** What is expected, shown when the value is refused. */
  readonly expected: string;
  /** To show it from the start: a rule that nobody can guess. */
  readonly isRule?: boolean;
}

/** What ties an `input`, a list or a calendar to its label and to what is expected. */
interface ControlProps {
  readonly id: string;
  readonly name: string;
  readonly 'aria-invalid': boolean;
  readonly 'aria-describedby': string | undefined;
}

interface FieldLayoutProps extends FieldProps {
  readonly children: (control: ControlProps) => ReactNode;
}

/** What every field of a form has around it. */
export function Field({ name, label, expected, isRule = false, children }: FieldLayoutProps) {
  const id = useId();
  const isInvalid = useIsInvalid(name);
  const isExplained = isInvalid || isRule;

  return (
    <div className="grid gap-1.5">
      <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        name,
        'aria-invalid': isInvalid,
        'aria-describedby': isExplained ? `${id}-expected` : undefined,
      })}
      {isExplained && (
        <p
          id={`${id}-expected`}
          className={`flex gap-2 text-sm ${isInvalid ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {isInvalid && <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />}
          <span>{expected}</span>
        </p>
      )}
    </div>
  );
}

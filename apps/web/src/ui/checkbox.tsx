import type { ReactNode } from 'react';

type CheckboxProps = {
  /** Its label. */
  readonly children: ReactNode;
} & (
  | {
      /** Sends `true` or `false` with the form around it (`readForm`). */
      readonly name: string;
      readonly defaultChecked: boolean;
    }
  | {
      /** Whether it is checked, when the caller keeps it. */
      readonly isChecked: boolean;
      readonly onChange: (isChecked: boolean) => void;
    }
);

/** The one of the browser: it takes our colour, and draws nothing else. */
export function Checkbox({ children, ...props }: CheckboxProps) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11 pointer-coarse:text-base">
      <input
        type="checkbox"
        {...('name' in props
          ? props
          : {
              checked: props.isChecked,
              onChange: (event) => {
                props.onChange(event.target.checked);
              },
            })}
        className="size-4 shrink-0 cursor-pointer accent-primary pointer-coarse:size-5"
      />
      {children}
    </label>
  );
}

import type { ReactNode } from 'react';

interface CheckboxProps {
  readonly isChecked: boolean;
  readonly onChange: (isChecked: boolean) => void;
  /** Its label. */
  readonly children: ReactNode;
}

/** The one of the browser: it takes our colour, and draws nothing else. */
export function Checkbox({ isChecked, onChange, children }: CheckboxProps) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11 pointer-coarse:text-base">
      <input
        type="checkbox"
        checked={isChecked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="size-4 shrink-0 cursor-pointer accent-primary pointer-coarse:size-5"
      />
      {children}
    </label>
  );
}

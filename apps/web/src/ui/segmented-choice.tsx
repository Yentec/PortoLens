interface SegmentedChoiceProps<Value extends string> {
  /** What the options are about, for a screen reader: they say it to the others. */
  readonly label: string;
  /** Of the choice, in the form around it: the keyboard then goes from one option to the other. */
  readonly name: string;
  readonly options: readonly { readonly value: Value; readonly label: string }[];
  readonly value: Value;
  readonly onChange: (value: Value) => void;
}

/** One of two or three values, that are all in sight. */
export function SegmentedChoice<Value extends string>({
  label,
  name,
  options,
  value,
  onChange,
}: SegmentedChoiceProps<Value>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1"
    >
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-8 cursor-pointer items-center justify-center rounded-md border border-transparent text-sm text-muted-foreground has-checked:border-input has-checked:bg-card has-checked:font-semibold has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring pointer-coarse:min-h-10 pointer-coarse:text-base"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => {
              onChange(option.value);
            }}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

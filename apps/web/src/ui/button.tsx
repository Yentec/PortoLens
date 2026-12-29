import type { ComponentProps } from 'react';

interface ButtonProps extends Pick<ComponentProps<'button'>, 'onClick' | 'children'> {
  /** `submit` sends the form around it, and stands out: it is what the page is for. */
  readonly type?: 'button' | 'submit';
  /** Without a border: for the actions that a list repeats on each line. */
  readonly isQuiet?: boolean;
  /** Says what a repeated button acts on. It starts with the text of the button. */
  readonly 'aria-label'?: string;
  /** While its request is pending. Not `disabled`, which would lose the focus. */
  readonly isPending?: boolean;
}

const LOOKS = {
  quiet: 'border-transparent px-2 text-accent hover:bg-line/50',
  button: 'border-muted px-4 hover:bg-line/50',
  submit: 'border-accent px-4 bg-accent font-medium text-on-accent hover:bg-accent/90',
};

export function Button({
  type = 'button',
  isQuiet = false,
  isPending = false,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      aria-disabled={isPending}
      className={`cursor-pointer rounded-md border py-2 aria-disabled:cursor-default aria-disabled:opacity-60 ${LOOKS[isQuiet ? 'quiet' : type]}`}
    />
  );
}

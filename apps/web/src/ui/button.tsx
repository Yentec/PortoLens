import type { ComponentProps } from 'react';

interface ButtonProps extends Pick<ComponentProps<'button'>, 'onClick' | 'children'> {
  /** `submit` sends the form around it, and stands out: it is what the page is for. */
  readonly type?: 'button' | 'submit';
  /** While its request is pending. Not `disabled`, which would lose the focus. */
  readonly isPending?: boolean;
}

const LOOKS = {
  button: 'border-muted hover:bg-line/50',
  submit: 'border-accent bg-accent font-medium text-on-accent hover:bg-accent/90',
};

export function Button({ type = 'button', isPending = false, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      aria-disabled={isPending}
      className={`cursor-pointer rounded-md border px-4 py-2 aria-disabled:cursor-default aria-disabled:opacity-60 ${LOOKS[type]}`}
    />
  );
}

import type { ComponentProps } from 'react';

interface ButtonProps extends Pick<ComponentProps<'button'>, 'onClick' | 'children'> {
  /** `submit` sends the form around it. */
  readonly type?: 'button' | 'submit';
  /**
   * `primary`: what the page is for, once at most, and what sends a form. `secondary`: everything else.
   * `ghost`: the actions that a list repeats on each line.
   */
  readonly variant?: keyof typeof LOOKS;
  /** Says what a repeated button acts on. It starts with the text of the button. */
  readonly 'aria-label'?: string;
  /** For a button that shows something, named by its identifier. */
  readonly 'aria-expanded'?: boolean;
  readonly 'aria-controls'?: string;
  /** When it has nothing to do for now. It keeps the focus, and `onClick` must do nothing. */
  readonly 'aria-disabled'?: boolean;
  /** While its request is pending. Not `disabled`, which would lose the focus. */
  readonly isPending?: boolean;
}

const LOOKS = {
  primary: 'bg-primary px-4 text-primary-foreground hover:bg-primary/90',
  secondary: 'bg-secondary px-4 text-secondary-foreground hover:bg-secondary/80',
  ghost: 'px-2 text-link hover:bg-secondary/60',
};

export function Button({
  type = 'button',
  variant = type === 'submit' ? 'primary' : 'secondary',
  isPending = false,
  'aria-disabled': isDisabled = false,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      aria-disabled={isPending || isDisabled}
      className={`group/button inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-2 rounded-lg py-1.5 text-sm font-medium transition-colors aria-disabled:cursor-default aria-disabled:opacity-60 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:text-base ${LOOKS[variant]}`}
    />
  );
}

import type { ButtonHTMLAttributes } from 'react';
import { AsciiSpinner } from './AsciiSpinner';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border-accent bg-accent text-on-accent hover:bg-transparent hover:text-accent',
  ghost: 'border-border bg-transparent text-fg hover:border-accent hover:text-accent',
  danger: 'border-danger bg-transparent text-danger hover:bg-danger hover:text-bg',
};

export function Button({ variant = 'primary', loading = false, disabled, children, className = '', type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 border px-3 py-1 font-bold disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading ? <AsciiSpinner label="Working" /> : null}
      <span>{children}</span>
    </button>
  );
}

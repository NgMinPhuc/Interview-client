import type { ButtonHTMLAttributes } from 'react';
import { AsciiSpinner } from './AsciiSpinner';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'border-accent bg-accent text-on-accent hover:bg-accent/90 px-btn-press',
  ghost:
    'border-border bg-elevated text-fg hover:border-border-strong hover:bg-surface px-btn-press',
  danger:
    'border-danger/80 bg-danger/10 text-danger hover:bg-danger hover:text-bg px-btn-press',
};

export function Button({
  variant = 'primary',
  loading = false,
  disabled,
  children,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 border-2 px-4 py-2 font-sans text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading ? <AsciiSpinner label="Working" /> : null}
      <span>{children}</span>
    </button>
  );
}

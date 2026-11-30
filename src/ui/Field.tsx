import type { ReactNode } from 'react';
import { errorIdOf, hintIdOf } from './fieldUtils';

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}

export function Field({ id, label, error, hint, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-muted">
        <span aria-hidden="true" className="text-accent">
          {'> '}
        </span>
        {label}
      </label>
      {children}
      {hint ? (
        <p id={hintIdOf(id)} className="m-0 text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorIdOf(id)} className="m-0 text-danger">
          <span aria-hidden="true">! </span>
          {error}
        </p>
      ) : null}
    </div>
  );
}

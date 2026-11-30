import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  hint?: string;
  action?: ReactNode;
}

export function EmptyState({ title, hint, action }: EmptyStateProps) {
  return (
    <div className="border border-dashed border-border p-4 text-center">
      <p className="m-0 text-muted">
        <span aria-hidden="true">{'-- '}</span>
        {title}
        <span aria-hidden="true">{' --'}</span>
      </p>
      {hint ? <p className="m-0 mt-1 text-muted">{hint}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

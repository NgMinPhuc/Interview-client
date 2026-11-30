import { useId, type ReactNode } from 'react';

interface TerminalWindowProps {
  title: string;
  children: ReactNode;
  /** Heading level for the title; pick to keep the page outline in order. */
  as?: 'h1' | 'h2' | 'h3';
  actions?: ReactNode;
  active?: boolean;
  className?: string;
}

/** Crisp pixel-bordered panel with a clean header bar. */
export function TerminalWindow({
  title,
  children,
  as: Heading = 'h2',
  actions,
  active = false,
  className = '',
}: TerminalWindowProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={`px-card overflow-hidden ${active ? 'border-accent' : ''} ${className}`}
    >
      <header className="flex items-center justify-between gap-3 border-b-2 border-border bg-elevated px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 bg-accent" />
          <Heading id={titleId} className="m-0 truncate font-sans text-base font-semibold text-fg">
            {title}
          </Heading>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

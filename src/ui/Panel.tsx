import type { ReactNode } from 'react';

interface PanelProps {
  title: string;
  subtitle?: string;
  as?: 'h1' | 'h2' | 'h3';
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Modern editorial card/panel container for Admin Console (replaces TerminalWindow). */
export function Panel({
  title,
  subtitle,
  as: Heading = 'h2',
  actions,
  children,
  className = '',
}: PanelProps) {
  return (
    <section aria-label={title} className={`adm-panel adm-rise overflow-hidden ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-elevated/60 px-5 py-3.5">
        <div className="min-w-0">
          <Heading className="m-0 font-sans text-sm font-semibold tracking-tight text-fg">
            {title}
          </Heading>
          {subtitle ? (
            <p className="m-0 mt-0.5 font-sans text-xs text-muted">{subtitle}</p>
          ) : null}
        </div>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

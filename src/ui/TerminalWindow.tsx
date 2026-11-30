import { useId, type ReactNode } from 'react';

interface TerminalWindowProps {
  title: string;
  children: ReactNode;
  /** Heading level for the title; pick to keep the page outline in order. */
  as?: 'h1' | 'h2' | 'h3';
  actions?: ReactNode;
  className?: string;
}

const RULE = '─'.repeat(240);

/** Bordered panel with an ASCII title bar: `┌─[ title ]────`. */
export function TerminalWindow({ title, children, as: Heading = 'h2', actions, className = '' }: TerminalWindowProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={`border border-border bg-surface ${className}`}>
      <header className="flex items-center gap-1 overflow-hidden whitespace-nowrap px-2 text-muted">
        <span aria-hidden="true">┌─[</span>
        <Heading id={titleId} className="m-0 text-base font-bold text-accent">
          {title}
        </Heading>
        <span aria-hidden="true">]</span>
        <span aria-hidden="true" className="min-w-0 flex-1 overflow-hidden">
          {RULE}
        </span>
        {actions ? <span className="pl-1">{actions}</span> : null}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

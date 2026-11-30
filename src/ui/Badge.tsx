import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'warn' | 'danger';

const TONES: Record<BadgeTone, string> = {
  neutral: 'border-border bg-elevated text-muted',
  accent: 'border-accent/60 bg-accent/15 text-accent',
  warn: 'border-warn/60 bg-warn/15 text-warn',
  danger: 'border-danger/60 bg-danger/15 text-danger',
};

/** Pixel status chip. The text carries the meaning; color is only reinforcement. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center border-2 px-2 py-0.5 font-pixel text-xs uppercase tracking-wider ${TONES[tone]}`}>
      {children}
    </span>
  );
}

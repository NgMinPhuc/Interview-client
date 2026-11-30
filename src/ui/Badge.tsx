import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'warn' | 'danger';

const TONES: Record<BadgeTone, string> = {
  neutral: 'border-border text-muted',
  accent: 'border-accent text-accent',
  warn: 'border-warn text-warn',
  danger: 'border-danger text-danger',
};

/** Status chip. The text carries the meaning; color is only reinforcement. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`inline-block border px-1 text-sm uppercase ${TONES[tone]}`}>[{children}]</span>;
}

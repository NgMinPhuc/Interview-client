import { useState } from 'react';
import type { NextAction } from '../../api/types';
import { Badge, type BadgeTone } from '../../ui';
import type { ChatTurn } from './chatReducer';
import { cleanSourcePassage } from './cvDisplay';

interface TurnCardProps {
  turn: ChatTurn;
  isStreaming: boolean;
  streamingFeedback: string;
}

const NEXT_TONE: Record<NextAction, BadgeTone> = {
  advance: 'accent',
  probe: 'warn',
  diagnose: 'warn',
  switch: 'neutral',
  stop: 'danger',
};

export function TurnCard({ turn, isStreaming, streamingFeedback }: TurnCardProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const feedback = isStreaming ? streamingFeedback : turn.feedback;
  const turnLabel =
    turn.attempt !== undefined
      ? `Turn ${turn.turnNo}, attempt ${turn.attempt}`
      : `Turn ${turn.turnNo}`;

  return (
    <article className="space-y-4" aria-label={turnLabel}>
      {/* Interviewer question (left-aligned pixel card) */}
      <div className="px-card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center border-2 border-accent bg-accent/15 font-sans text-xs font-bold text-accent"
          >
            AI
          </span>
          <span className="font-sans text-xs font-semibold uppercase tracking-wider text-fg">Interviewer</span>
          <Badge tone="accent">{turn.card.skillId}</Badge>
          <span className="border-2 border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] text-muted">
            Level {turn.card.difficulty}
          </span>
          <span className="ml-auto font-mono text-[11px] text-muted">{turnLabel}</span>
        </div>
        <p className="m-0 font-sans text-sm leading-relaxed text-fg sm:text-[15px]">
          {turn.card.question}
        </p>
      </div>

      {/* User response (right-aligned block) */}
      <div className="ml-auto max-w-[85%] border-2 border-accent/50 bg-elevated p-4 shadow-[3px_3px_0_0_#050507]">
        <p className="m-0 mb-1.5 font-sans text-[11px] font-semibold uppercase tracking-wider text-accent">
          You
        </p>
        <p className="m-0 whitespace-pre-wrap font-sans text-sm leading-relaxed text-fg">
          {turn.answer}
        </p>
      </div>

      {/* Evaluation panel (left-accented block) */}
      <div
        className="space-y-3 border-2 border-border border-l-4 border-l-accent bg-surface/80 p-4"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-sans text-[11px] font-semibold uppercase tracking-wider text-muted">
            Evaluation
          </span>
          {!turn.guardBlocked && turn.score !== undefined ? (
            <Badge tone={turn.score >= 70 ? 'accent' : turn.score >= 40 ? 'warn' : 'danger'}>
              Score {turn.score}%
            </Badge>
          ) : null}
          {turn.status !== 'DONE' ? <Badge tone="warn">{turn.status}</Badge> : null}
          {isStreaming ? (
            <span
              aria-label="Streaming feedback"
              className="inline-block h-2 w-2 animate-pulse bg-accent"
            />
          ) : null}
        </div>

        <p className="m-0 whitespace-pre-wrap font-sans text-sm leading-relaxed text-fg/95">
          {feedback}
        </p>

        {turn.next ? (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
            <Badge tone={NEXT_TONE[turn.next.action]}>{turn.next.action}</Badge>
            <span className="font-sans text-muted">{turn.next.reason}</span>
          </div>
        ) : null}

        {turn.sources.length > 0 ? (
          <div className="pt-1">
            <button
              type="button"
              aria-expanded={sourcesOpen}
              onClick={() => setSourcesOpen((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 border-2 border-border bg-bg px-2.5 py-1 font-sans text-xs font-medium text-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              <span>{sourcesOpen ? 'Hide sources' : `Sources (${turn.sources.length})`}</span>
            </button>

            {sourcesOpen ? (
              <ul className="m-0 mt-2.5 flex list-none flex-col gap-2 p-0">
                {turn.sources.map((src) => (
                  <li
                    key={src.chunkId}
                    className="border-2 border-border bg-bg p-3 text-xs"
                  >
                    <p className="m-0 flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-accent">{src.title}</span>
                      <span aria-hidden="true" className="text-muted">
                        /
                      </span>
                      <span className="font-mono text-[11px] text-muted">{src.headingPath}</span>
                    </p>
                    <p className="m-0 mt-1.5 whitespace-pre-wrap font-sans text-fg/90">
                      {cleanSourcePassage(src.snippet)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

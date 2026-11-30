import { useState } from 'react';
import type { NextAction } from '../../api/types';
import { Badge, type BadgeTone, Button, Cursor, Prompt } from '../../ui';
import type { ChatTurn } from './chatReducer';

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

  return (
    <article className="border border-border bg-bg p-3 space-y-3" aria-label={`Turn ${turn.turnNo}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-accent">TURN {turn.turnNo}</span>
          <Badge tone="accent">{turn.card.skillId}</Badge>
          <Badge tone="neutral">diff {turn.card.difficulty}</Badge>
        </div>
        <Badge tone={turn.status === 'DONE' ? 'neutral' : 'warn'}>{turn.status}</Badge>
      </header>

      <div className="space-y-1">
        <Prompt symbol=">">
          <span className="font-bold text-fg">{turn.card.question}</span>
        </Prompt>
      </div>

      <div className="border-l-2 border-border pl-3">
        <p className="m-0 text-xs uppercase text-muted">your answer</p>
        <p className="m-0 mt-1 whitespace-pre-wrap text-sm text-fg">{turn.answer}</p>
      </div>

      <div className="border-l-2 border-accent pl-3" aria-live={isStreaming ? 'polite' : undefined}>
        <p className="m-0 text-xs uppercase text-muted">feedback</p>
        <p className="m-0 mt-1 whitespace-pre-wrap text-sm text-fg">
          {feedback}
          {isStreaming ? <Cursor className="ml-1" /> : null}
        </p>
      </div>

      {turn.next ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2 text-xs">
          <Badge tone={NEXT_TONE[turn.next.action]}>{turn.next.action}</Badge>
          <span className="text-muted">{turn.next.reason}</span>
        </div>
      ) : null}

      {turn.sources.length > 0 ? (
        <div className="border-t border-border pt-2">
          <Button
            variant="ghost"
            className="px-2 py-0.5 text-xs"
            aria-expanded={sourcesOpen}
            onClick={() => setSourcesOpen((prev) => !prev)}
          >
            {sourcesOpen ? 'Hide sources' : `Sources (${turn.sources.length})`}
          </Button>

          {sourcesOpen ? (
            <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
              {turn.sources.map((src) => (
                <li key={src.chunkId} className="border border-border bg-surface p-2 text-xs">
                  <p className="m-0 font-bold text-accent">{src.title}</p>
                  <p className="m-0 text-muted">{src.headingPath}</p>
                  <p className="m-0 mt-1 text-fg">{src.snippet}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

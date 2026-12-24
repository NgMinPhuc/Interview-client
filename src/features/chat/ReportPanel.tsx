import { useState, type Ref } from 'react';
import type { Report, Source } from '../../api/types';
import { AsciiSpinner, Badge, EmptyState, ErrorBox } from '../../ui';
import { cleanSourcePassage } from './cvDisplay';

interface ReportPanelProps {
  report: Report | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  sessionCompleted?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
}

const PROGRESS_SEGMENTS = 20;
const CITATION_PREVIEW_LIMIT = 400;

function truncateCitation(text: string): string {
  if (text.length <= CITATION_PREVIEW_LIMIT) return text;
  const slice = text.slice(0, CITATION_PREVIEW_LIMIT);
  const lastSpace = slice.lastIndexOf(' ');
  const cutoff = lastSpace >= CITATION_PREVIEW_LIMIT - 60 ? lastSpace : CITATION_PREVIEW_LIMIT;
  return `${slice.slice(0, cutoff).trimEnd()}…`;
}

function CitationItem({ src }: { src: Source }) {
  const [expanded, setExpanded] = useState(false);
  const cleaned = cleanSourcePassage(src.snippet);
  const isLong = cleaned.length > CITATION_PREVIEW_LIMIT;
  const display = isLong && !expanded ? truncateCitation(cleaned) : cleaned;

  return (
    <li className="border-2 border-border bg-bg p-3">
      <p className="m-0 flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-accent">{src.title}</span>
        <span aria-hidden="true" className="text-muted">
          /
        </span>
        <span className="font-mono text-[11px] text-muted">{src.headingPath}</span>
      </p>
      <p className="m-0 mt-1.5 whitespace-pre-wrap font-sans text-fg/90">{display}</p>
      {isLong ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-2 inline-flex cursor-pointer items-center border border-border bg-surface px-2 py-0.5 font-sans text-[11px] font-medium text-accent hover:border-accent"
        >
          {expanded ? 'Thu gọn' : 'Xem thêm'}
        </button>
      ) : null}
    </li>
  );
}

export function ReportPanel({
  report,
  loading,
  error,
  onRetry,
  sessionCompleted = true,
  headingRef,
}: ReportPanelProps) {
  return (
    <section
      aria-label="skill-report"
      className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6"
    >
      <header className="space-y-1 border-b-2 border-border pb-4">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="m-0 font-sans text-2xl font-bold tracking-tight text-fg focus:outline-none"
        >
          Skill Report
        </h2>
        <p className="m-0 font-sans text-sm text-muted">
          Per-skill score breakdown, coverage gaps, review topics, and RAG citations.
        </p>
      </header>

      {loading ? (
        <div className="py-8 text-center">
          <AsciiSpinner label="Loading skill report" />
        </div>
      ) : error ? (
        <ErrorBox message={error} onRetry={onRetry} />
      ) : !sessionCompleted ? (
        <div className="px-card p-6">
          <EmptyState
            title="Report pending"
            hint="Complete or end the current interview session to generate a skill report."
          />
        </div>
      ) : !report || report.skills.length === 0 ? (
        <div className="px-card p-6">
          <EmptyState
            title="No graded skills"
            hint="Answer at least one question to generate a skill report."
          />
        </div>
      ) : (
        <div className="space-y-5">
          {report.skills.map((skill) => {
            const clampedScore = Math.max(0, Math.min(100, skill.score));
            const filledSegments = Math.round((clampedScore / 100) * PROGRESS_SEGMENTS);
            const tone = clampedScore >= 70 ? 'accent' : clampedScore >= 40 ? 'warn' : 'danger';
            const fillColor =
              clampedScore >= 70
                ? 'border-green bg-green'
                : clampedScore >= 40
                  ? 'border-warn bg-warn'
                  : 'border-danger bg-danger';

            return (
              <article key={skill.skillId} className="px-card space-y-4 p-5">
                <div className="space-y-2.5">
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-fg">{skill.skillId}</span>
                    <Badge tone={tone}>score {skill.score}%</Badge>
                  </header>

                  {/* Segmented pixel progress bar */}
                  <div
                    role="progressbar"
                    aria-label={`${skill.skillId} score`}
                    aria-valuenow={clampedScore}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="flex gap-1"
                  >
                    {Array.from({ length: PROGRESS_SEGMENTS }, (_, idx) => (
                      <span
                        key={idx}
                        aria-hidden="true"
                        className={`h-3 flex-1 border ${
                          idx < filledSegments ? fillColor : 'border-border bg-bg'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 text-xs sm:grid-cols-2">
                  <div className="border-2 border-border bg-bg p-3.5">
                    <p className="m-0 font-sans text-[11px] font-semibold uppercase tracking-wider text-green">
                      Covered
                    </p>
                    {skill.covered.length > 0 ? (
                      <ul className="m-0 mt-2.5 list-disc space-y-1 pl-4 font-sans text-fg">
                        {skill.covered.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="m-0 mt-2 font-sans text-muted">None</p>
                    )}
                  </div>

                  <div className="border-2 border-border bg-bg p-3.5">
                    <p className="m-0 font-sans text-[11px] font-semibold uppercase tracking-wider text-warn">
                      Missing
                    </p>
                    {skill.missing.length > 0 ? (
                      <ul className="m-0 mt-2.5 list-disc space-y-1 pl-4 font-sans text-fg">
                        {skill.missing.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="m-0 mt-2 font-sans text-muted">None</p>
                    )}
                  </div>
                </div>

                {skill.toReview.length > 0 ? (
                  <div className="space-y-2 text-xs">
                    <p className="m-0 font-sans text-[11px] font-semibold uppercase tracking-wider text-muted">
                      To Review
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {skill.toReview.map((topic, idx) => (
                        <span
                          key={idx}
                          className="border-2 border-border bg-bg px-2.5 py-1 font-mono text-[11px] text-fg"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                {skill.citations.length > 0 ? (
                  <div className="border-t-2 border-border pt-3.5 text-xs">
                    <p className="m-0 font-sans text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Citations
                    </p>
                    <ul className="m-0 mt-2.5 flex list-none flex-col gap-2 p-0">
                      {skill.citations.map((src, idx) => (
                        <CitationItem key={`${src.chunkId}-${idx}`} src={src} />
                      ))}
                    </ul>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

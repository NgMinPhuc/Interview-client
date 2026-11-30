import type { Report } from '../../api/types';
import { AsciiSpinner, Badge, EmptyState, ErrorBox, TerminalWindow } from '../../ui';

interface ReportPanelProps {
  report: Report | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
}

export function ReportPanel({ report, loading, error, onRetry }: ReportPanelProps) {
  return (
    <TerminalWindow title="skill-report" as="h2">
      {loading ? (
        <div className="py-4 text-center">
          <AsciiSpinner label="Loading skill report" />
        </div>
      ) : error ? (
        <ErrorBox message={error} onRetry={onRetry} />
      ) : !report || report.skills.length === 0 ? (
        <EmptyState title="no graded skills" hint="Answer at least one question to generate a skill report." />
      ) : (
        <div className="space-y-4">
          {report.skills.map((skill) => {
            const tone = skill.score >= 70 ? 'accent' : skill.score >= 40 ? 'warn' : 'danger';
            return (
              <section key={skill.skillId} className="border border-border bg-bg p-3 space-y-2">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                  <span className="font-bold text-fg">{skill.skillId}</span>
                  <Badge tone={tone}>score {skill.score}%</Badge>
                </header>

                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div>
                    <p className="m-0 font-bold uppercase text-accent">covered</p>
                    {skill.covered.length > 0 ? (
                      <ul className="m-0 mt-1 list-disc pl-4 text-fg">
                        {skill.covered.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="m-0 mt-1 text-muted">None</p>
                    )}
                  </div>

                  <div>
                    <p className="m-0 font-bold uppercase text-warn">missing</p>
                    {skill.missing.length > 0 ? (
                      <ul className="m-0 mt-1 list-disc pl-4 text-fg">
                        {skill.missing.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="m-0 mt-1 text-muted">None</p>
                    )}
                  </div>
                </div>

                {skill.toReview.length > 0 ? (
                  <div className="text-xs">
                    <p className="m-0 font-bold uppercase text-muted">to review</p>
                    <p className="m-0 mt-1 text-fg">{skill.toReview.join(', ')}</p>
                  </div>
                ) : null}

                {skill.citations.length > 0 ? (
                  <div className="border-t border-border pt-2 text-xs">
                    <p className="m-0 font-bold uppercase text-muted">citations</p>
                    <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
                      {skill.citations.map((src, idx) => (
                        <li key={`${src.chunkId}-${idx}`} className="border border-border bg-surface p-2">
                          <span className="font-bold text-accent">{src.title}</span>{' '}
                          <span className="text-muted">({src.headingPath})</span>
                          <p className="m-0 mt-1 text-fg">{src.snippet}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </TerminalWindow>
  );
}

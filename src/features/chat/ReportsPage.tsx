import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { SessionMode, SessionStatus } from '../../api/types';
import { useAuth } from '../../auth';
import { AsciiSpinner, Badge, type BadgeTone, EmptyState, ErrorBox } from '../../ui';
import { ReportPanel } from './ReportPanel';
import { CandidateLayout } from './CandidateLayout';

const MODE_TONE: Record<SessionMode, BadgeTone> = {
  TOPIC: 'accent',
  JD: 'warn',
  PERSONALIZED: 'neutral',
};

const STATUS_TONE: Record<SessionStatus, BadgeTone> = {
  PREPARING: 'neutral',
  READY: 'warn',
  IN_PROGRESS: 'accent',
  EVALUATING: 'warn',
  REPORTING: 'warn',
  COMPLETED: 'accent',
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function ReportsPage() {
  const api = useApi();
  const { user, status: authStatus } = useAuth();

  const {
    data: sessionsPage,
    isLoading: sessionsLoading,
    error: sessionsQueryError,
    refetch: refetchSessions,
  } = useQuery({
    queryKey: ['interview', 'sessions', user?.id],
    queryFn: ({ signal }) => api.interview.listSessions(undefined, { signal }),
    enabled: authStatus === 'authenticated' && Boolean(user?.id),
  });

  const sessions = sessionsPage?.items ?? [];
  const [manualSelectedId, setManualSelectedId] = useState<string | null>(null);

  const defaultSelected =
    sessions.find((s) => s.status === 'COMPLETED') ?? sessions[0] ?? null;
  const selectedSession =
    (manualSelectedId ? sessions.find((s) => s.id === manualSelectedId) : null) ??
    defaultSelected;

  const selectedSessionId = selectedSession?.id ?? null;
  const isSelectedCompleted = selectedSession?.status === 'COMPLETED';

  const {
    data: report = null,
    isLoading: reportLoading,
    error: reportQueryError,
    refetch: refetchReport,
  } = useQuery({
    queryKey: ['interview', 'report', user?.id, selectedSessionId],
    queryFn: ({ signal }) => api.interview.getReport(selectedSessionId!, { signal }),
    enabled:
      authStatus === 'authenticated' &&
      Boolean(user?.id) &&
      Boolean(selectedSessionId) &&
      isSelectedCompleted,
  });

  const totalSessions = sessions.length;
  const completedCount = sessions.filter((s) => s.status === 'COMPLETED').length;
  const activeCount = totalSessions - completedCount;
  const latestMode = sessions[0]?.mode ?? '—';

  const sessionsError = sessionsQueryError ? describeError(sessionsQueryError) : null;
  const reportError = reportQueryError ? describeError(reportQueryError) : null;

  return (
    <CandidateLayout>
      <main className="flex-1">
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
          <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-border pb-5">
            <div className="space-y-1">
              <p className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-accent">
                Performance Analytics
              </p>
              <h1 className="m-0 font-sans text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                Reports & Analytics
              </h1>
              <p className="m-0 font-sans text-sm text-muted">
                Track completed interview sessions, review per-skill scores, and inspect RAG citations.
              </p>
            </div>

            <Link
              to="/app"
              className="px-btn-press inline-flex items-center border-2 border-accent bg-accent px-4 py-2 font-sans text-xs font-semibold text-on-accent no-underline transition-colors hover:opacity-90"
            >
              Start New Interview
            </Link>
          </header>

          {/* Top KPI Summary Strip */}
          <section
            aria-label="Session summary metrics"
            className="grid grid-cols-2 gap-4 lg:grid-cols-4"
          >
            <div className="px-card p-4">
              <p className="m-0 font-sans text-xs font-medium text-muted">Total Sessions</p>
              <p className="m-0 mt-2 font-mono text-2xl font-bold text-fg">{totalSessions}</p>
            </div>
            <div className="px-card p-4">
              <p className="m-0 font-sans text-xs font-medium text-muted">Completed Sessions</p>
              <p className="m-0 mt-2 font-mono text-2xl font-bold text-green">{completedCount}</p>
            </div>
            <div className="px-card p-4">
              <p className="m-0 font-sans text-xs font-medium text-muted">Active / In-Progress</p>
              <p className="m-0 mt-2 font-mono text-2xl font-bold text-warn">{activeCount}</p>
            </div>
            <div className="px-card p-4">
              <p className="m-0 font-sans text-xs font-medium text-muted">Latest Mode</p>
              <p className="m-0 mt-2 font-mono text-2xl font-bold text-accent">{latestMode}</p>
            </div>
          </section>

          {/* 2-column Master-Detail Explorer */}
          <section
            aria-label="Reports explorer"
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            {/* Left column: Session list */}
            <div className="px-card p-4 lg:col-span-4">
              <div className="mb-3 flex items-center justify-between border-b-2 border-border pb-3">
                <h2 className="m-0 font-sans text-sm font-semibold text-fg">Interview Sessions</h2>
                <span className="font-mono text-xs text-muted">{sessions.length}</span>
              </div>

              {sessionsLoading ? (
                <div className="py-8 text-center">
                  <AsciiSpinner label="Loading sessions" />
                </div>
              ) : sessionsError ? (
                <ErrorBox message={sessionsError} onRetry={() => void refetchSessions()} />
              ) : sessions.length === 0 ? (
                <EmptyState
                  title="No sessions yet"
                  hint="Complete an interview session to see your performance report here."
                />
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {sessions.map((session) => {
                    const isSelected = session.id === selectedSessionId;
                    return (
                      <li key={session.id}>
                        <button
                          type="button"
                          onClick={() => setManualSelectedId(session.id)}
                          aria-pressed={isSelected}
                          className={`w-full cursor-pointer border-2 p-3 text-left transition-colors ${
                            isSelected
                              ? 'border-accent bg-elevated text-fg'
                              : 'border-border bg-bg text-muted hover:border-border-strong hover:text-fg'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="line-clamp-1 font-sans text-xs font-semibold text-fg">
                              {session.title}
                            </span>
                            <Badge tone={STATUS_TONE[session.status]}>{session.status}</Badge>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            {session.mode ? <Badge tone={MODE_TONE[session.mode]}>{session.mode}</Badge> : <span />}
                            <div className="flex items-center gap-2 font-mono text-[11px] text-muted">
                              <span>
                                {session.maxTurns > 0
                                  ? `${session.turnsAsked}/${session.maxTurns} turns`
                                  : `${session.turnsAsked} lượt`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatDate(session.createdAt)}</span>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Right column: Selected report detail */}
            <div className="lg:col-span-8">
              {selectedSession ? (
                <div className="px-card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-border bg-elevated/50 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="m-0 truncate font-sans text-sm font-semibold text-fg">
                        {selectedSession.title}
                      </p>
                      <p className="m-0 font-mono text-xs text-muted">
                        {selectedSession.mode ? `${selectedSession.mode} · ` : ''}
                        {selectedSession.maxTurns > 0
                          ? `${selectedSession.turnsAsked}/${selectedSession.maxTurns} turns`
                          : `${selectedSession.turnsAsked} lượt`}{' '}
                        · {formatDate(selectedSession.createdAt)}
                      </p>
                    </div>
                    <Badge tone={STATUS_TONE[selectedSession.status]}>
                      {selectedSession.status}
                    </Badge>
                  </div>

                  <ReportPanel
                    report={report}
                    loading={reportLoading}
                    error={reportError}
                    onRetry={() => void refetchReport()}
                    sessionCompleted={isSelectedCompleted}
                  />
                </div>
              ) : (
                <div className="px-card p-8">
                  <EmptyState
                    title="No completed report selected"
                    hint="Start and complete an interview session to inspect your per-skill breakdown."
                    action={
                      <Link
                        to="/app"
                        className="px-btn-press inline-flex items-center border-2 border-accent bg-accent px-4 py-2 font-sans text-xs font-semibold text-on-accent no-underline"
                      >
                        Go to Interview Chat
                      </Link>
                    }
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </CandidateLayout>
  );
}

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { Card, Report, Session } from '../../api/types';
import { useAuth } from '../../auth';
import { AsciiSpinner, Badge, type BadgeTone, Button, EmptyState, ErrorBox } from '../../ui';
import { INITIAL_CHAT_STATE, chatReducer } from './chatReducer';
import { CvStudioPage } from './CvStudioPage';
import { NewSessionForm } from './NewSessionForm';
import { PaymentPage } from './PaymentPage';
import { ProfilePage } from './ProfilePage';
import { ReportPanel } from './ReportPanel';
import { ReportsPage } from './ReportsPage';
import { SessionSidebar } from './SessionSidebar';
import { TurnCard } from './TurnCard';

type ChatViewTab = 'chat' | 'report';

const MODE_TONE: Record<Session['mode'], BadgeTone> = {
  TOPIC: 'accent',
  JD: 'warn',
  PERSONALIZED: 'neutral',
};

function MenuIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="12" height="2" fill="currentColor" />
      <rect x="2" y="7" width="12" height="2" fill="currentColor" />
      <rect x="2" y="11" width="12" height="2" fill="currentColor" />
    </svg>
  );
}

function InterviewWorkspace() {
  const { user, status: authStatus, logout } = useAuth();
  const api = useApi();
  const queryClient = useQueryClient();

  const {
    data: sessionsPage,
    isLoading: sessionsLoading,
    error: sessionsQueryError,
    refetch: fetchSessions,
  } = useQuery({
    queryKey: ['interview', 'sessions', user?.id],
    queryFn: ({ signal }) => api.interview.listSessions(undefined, { signal }),
    enabled: authStatus === 'authenticated' && Boolean(user?.id),
  });

  const sessions = sessionsPage?.items ?? [];
  const sessionsError = sessionsQueryError ? describeError(sessionsQueryError) : null;

  const [state, dispatch] = useReducer(chatReducer, INITIAL_CHAT_STATE);
  const [activeTab, setActiveTab] = useState<ChatViewTab>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);

  const cancelInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  useEffect(() => {
    return () => cancelInFlight();
  }, [cancelInFlight]);

  useEffect(() => {
    if (activeTab === 'chat' && typeof streamEndRef.current?.scrollIntoView === 'function') {
      streamEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeTab, state.turns.length, state.currentCard?.cardId, state.streamingFeedback]);

  const loadReport = useCallback(
    async (sessionId: string, signal?: AbortSignal) => {
      setReportLoading(true);
      setReportError(null);
      try {
        const report = await api.interview.getReport(sessionId, { signal });
        if (!signal?.aborted) {
          dispatch({ type: 'REPORT_LOADED', report });
        }
      } catch (err) {
        if (!signal?.aborted) {
          setReportError(describeError(err));
        }
      } finally {
        if (!signal?.aborted) {
          setReportLoading(false);
        }
      }
    },
    [api],
  );

  const handleSelectSession = async (sessionId: string) => {
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;

    setSidebarOpen(false);
    setActiveTab('chat');
    setAnswer('');
    setReportLoading(false);
    setReportError(null);
    dispatch({ type: 'LOAD_START' });

    try {
      const detail = await api.interview.getSession(sessionId, { signal: controller.signal });
      let report: Report | null = null;
      if (detail.session.status === 'COMPLETED') {
        try {
          report = await api.interview.getReport(sessionId, { signal: controller.signal });
        } catch (err) {
          if (!controller.signal.aborted) {
            setReportError(describeError(err));
          }
        }
      }
      if (!controller.signal.aborted) {
        dispatch({ type: 'LOAD_SUCCESS', detail, report });
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        dispatch({ type: 'ERROR', message: describeError(err) });
      }
    }
  };

  const handleNewSession = () => {
    cancelInFlight();
    setSidebarOpen(false);
    setActiveTab('chat');
    setAnswer('');
    setReportLoading(false);
    setReportError(null);
    dispatch({ type: 'RESET' });
  };

  const handleSessionStarted = (session: Session, firstCard: Card) => {
    cancelInFlight();
    setActiveTab('chat');
    setAnswer('');
    setReportLoading(false);
    setReportError(null);
    dispatch({ type: 'SESSION_STARTED', session, firstCard });
    void fetchSessions();
  };

  const handleStartReadySession = async () => {
    if (!state.session) return;
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    setReportLoading(false);
    dispatch({ type: 'LOAD_START' });
    try {
      const started = await api.interview.startSession(state.session.id, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        dispatch({
          type: 'SESSION_STARTED',
          session: started.session,
          firstCard: started.firstCard,
        });
        void fetchSessions();
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        dispatch({ type: 'ERROR', message: describeError(err) });
      }
    }
  };

  const submitCurrentAnswer = async () => {
    if (!state.session || !state.currentCard || state.phase !== 'idle') return;
    const trimmed = answer.trim();
    if (!trimmed) return;

    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;

    const sessionId = state.session.id;
    dispatch({ type: 'SUBMIT_START' });

    try {
      const { turnNo } = await api.interview.submitAnswer(
        { sessionId, answer: trimmed, stateVersion: state.stateVersion },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;

      setAnswer('');
      dispatch({ type: 'STREAM_START', turnNo, answer: trimmed });

      let receivedNext = false;
      for await (const event of api.interview.streamTurn(
        { sessionId, turnNo },
        { signal: controller.signal },
      )) {
        if (controller.signal.aborted) return;
        if (event.type === 'feedback_delta') {
          dispatch({ type: 'FEEDBACK_DELTA', text: event.text });
        } else if (event.type === 'next') {
          receivedNext = true;
          dispatch({ type: 'TURN_NEXT', event });

          try {
            const detail = await api.interview.getSession(sessionId, { signal: controller.signal });
            if (!controller.signal.aborted) {
              dispatch({ type: 'HYDRATE_SOURCES', detail });
            }
          } catch {
            // Non-fatal: turn feedback and next card are already displayed.
          }

          if (event.action === 'stop') {
            void loadReport(sessionId, controller.signal);
          }
          void fetchSessions();
        }
      }

      if (!receivedNext && !controller.signal.aborted) {
        dispatch({
          type: 'ERROR',
          message: 'Stream ended before the turn completed. Reload the session to continue.',
        });
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        dispatch({ type: 'ERROR', message: describeError(err) });
      }
    }
  };

  const handleAnswerSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitCurrentAnswer();
  };

  const handleAnswerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void submitCurrentAnswer();
    }
  };

  const handleEndSession = async () => {
    if (!state.session) return;
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    const sessionId = state.session.id;
    try {
      const ended = await api.interview.endSession(sessionId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      dispatch({ type: 'SESSION_ENDED', session: ended });
      setActiveTab('report');
      void loadReport(sessionId, controller.signal);
      void fetchSessions();
    } catch (err) {
      if (!controller.signal.aborted) {
        dispatch({ type: 'ERROR', message: describeError(err) });
      }
    }
  };

  const handleRetryReport = () => {
    if (!state.session) return;
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    void loadReport(state.session.id, controller.signal);
  };

  const activeSession = state.session;
  const isBusy = state.phase !== 'idle';
  const hasReportReady = activeSession?.status === 'COMPLETED';

  const tabs: { id: ChatViewTab; label: string; indicator?: boolean }[] = [
    { id: 'chat', label: 'Interview' },
    { id: 'report', label: 'Report', indicator: hasReportReady },
  ];

  const maxBlocks = activeSession ? Math.max(1, Math.min(activeSession.maxTurns, 12)) : 0;

  return (
    <div className="flex h-dvh overflow-hidden bg-bg text-fg">
      <SessionSidebar
        user={user}
        sessions={sessions}
        activeSessionId={activeSession?.id ?? null}
        loading={sessionsLoading}
        error={sessionsError}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onSelectSession={(id) => void handleSelectSession(id)}
        onNewSession={handleNewSession}
        onRetryList={() => void fetchSessions()}
        onLogout={() => void logout()}
      />

      <main className="flex min-w-0 flex-1 flex-col bg-bg">
        {/* Top workspace header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b-2 border-border bg-surface px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Toggle sidebar"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border-2 border-border bg-bg text-fg hover:border-border-strong md:hidden"
            >
              <MenuIcon />
            </button>
            <h1 className="m-0 truncate font-sans text-base font-semibold tracking-tight text-fg sm:text-lg">
              {activeSession ? activeSession.title : 'New Interview'}
            </h1>
            {activeSession ? (
              <Badge tone={MODE_TONE[activeSession.mode]}>{activeSession.mode}</Badge>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div
              role="tablist"
              aria-label="Workspace views"
              className="inline-flex border-2 border-border bg-bg"
            >
              {tabs.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 border-r-2 border-border px-3 py-1.5 font-sans text-xs font-semibold transition-colors last:border-r-0 ${
                      isSelected
                        ? 'border-accent bg-accent text-on-accent'
                        : 'bg-bg text-muted hover:bg-elevated/60 hover:text-fg'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.indicator ? (
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 ${isSelected ? 'bg-on-accent' : 'bg-green'}`}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {activeSession ? (
              <div className="flex items-center gap-2.5">
                <div
                  className="hidden items-center gap-2 lg:flex"
                  aria-label={`Progress: ${activeSession.turnsAsked} of ${activeSession.maxTurns} turns`}
                >
                  <div className="flex items-center gap-0.5" aria-hidden="true">
                    {Array.from({ length: maxBlocks }, (_, idx) => {
                      const filled = idx < activeSession.turnsAsked;
                      return (
                        <span
                          key={idx}
                          className={`h-2.5 w-2 border ${
                            filled ? 'border-accent bg-accent' : 'border-border bg-bg'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="font-mono text-xs text-muted">
                    {activeSession.turnsAsked}/{activeSession.maxTurns}
                  </span>
                </div>

                {activeSession.status !== 'COMPLETED' ? (
                  <Button
                    variant="danger"
                    className="px-2.5 py-1 text-xs"
                    disabled={isBusy}
                    onClick={() => void handleEndSession()}
                  >
                    End session
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </header>

        {/* Main workspace body */}
        <div className="px-grid-bg flex min-h-0 flex-1 flex-col">
          {state.error && activeTab === 'chat' ? (
            <div className="shrink-0 px-4 pt-4">
              <div className="mx-auto max-w-3xl">
                <ErrorBox message={state.error} />
              </div>
            </div>
          ) : null}

          {activeTab === 'chat' ? (
            state.phase === 'loading' ? (
              <div className="flex flex-1 items-center justify-center">
                <AsciiSpinner label="Loading session" />
              </div>
            ) : !activeSession ? (
              <div className="flex flex-1 overflow-y-auto">
                <NewSessionForm
                  onStarted={handleSessionStarted}
                  onCvUploaded={() => {
                    void queryClient.invalidateQueries({ queryKey: ['cv', 'profile', user?.id] });
                  }}
                />
              </div>
            ) : (
              <>
                {/* Scrollable centered conversation */}
                <div className="flex-1 overflow-y-auto px-4 py-6">
                  <div className="mx-auto max-w-3xl space-y-6">
                    {activeSession.status === 'READY' ? (
                      <div className="px-card p-6">
                        <EmptyState
                          title="Session ready"
                          hint="Launch this session to receive the first question."
                          action={
                            <Button onClick={() => void handleStartReadySession()}>
                              Start session
                            </Button>
                          }
                        />
                      </div>
                    ) : null}

                    {state.turns.map((turn) => (
                      <TurnCard
                        key={turn.turnNo}
                        turn={turn}
                        isStreaming={state.streamingTurnNo === turn.turnNo}
                        streamingFeedback={state.streamingFeedback}
                      />
                    ))}

                    {state.currentCard && activeSession.status !== 'COMPLETED' ? (
                      <section aria-label="Current question" className="px-card space-y-3 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center border-2 border-accent bg-accent/15 font-sans text-xs font-bold text-accent"
                          >
                            AI
                          </span>
                          <span className="font-sans text-xs font-semibold uppercase tracking-wider text-fg">
                            Interviewer
                          </span>
                          <Badge tone="accent">{state.currentCard.skillId}</Badge>
                          <span className="border-2 border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] text-muted">
                            Level {state.currentCard.difficulty}
                          </span>
                        </div>
                        <p className="m-0 font-sans text-sm leading-relaxed text-fg sm:text-[15px]">
                          {state.currentCard.question}
                        </p>
                        {state.phase === 'submitting' ? (
                          <div className="pt-1">
                            <AsciiSpinner label="Evaluating answer" />
                          </div>
                        ) : null}
                      </section>
                    ) : null}

                    {activeSession.status === 'COMPLETED' ? (
                      <div className="px-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                        <div className="space-y-0.5">
                          <p className="m-0 font-sans text-sm font-semibold text-fg">
                            Interview session completed
                          </p>
                          <p className="m-0 font-sans text-muted">
                            Inspect your per-skill scores, coverage gaps, and RAG citations.
                          </p>
                        </div>
                        <Button
                          variant="primary"
                          className="text-xs"
                          onClick={() => setActiveTab('report')}
                        >
                          View skill report
                        </Button>
                      </div>
                    ) : null}

                    <div ref={streamEndRef} />
                  </div>
                </div>

                {/* Pinned bottom composer */}
                {state.currentCard && activeSession.status !== 'COMPLETED' ? (
                  <div className="shrink-0 border-t-2 border-border bg-surface/95 px-4 py-3">
                    <form onSubmit={handleAnswerSubmit} className="mx-auto max-w-3xl">
                      <div className="border-2 border-border bg-bg p-3 transition-colors focus-within:border-accent">
                        <textarea
                          aria-label="Your answer"
                          value={answer}
                          onChange={(e) => setAnswer(e.target.value)}
                          onKeyDown={handleAnswerKeyDown}
                          rows={3}
                          disabled={isBusy}
                          placeholder="Type your answer... (Ctrl+Enter to send)"
                          className="w-full resize-none bg-transparent font-sans text-sm text-fg placeholder:text-muted focus:outline-none disabled:opacity-50"
                        />
                        <div className="mt-2 flex items-center justify-between gap-2 border-t-2 border-border/60 pt-2">
                          <span className="font-mono text-[11px] text-muted">
                            Ctrl+Enter to send
                          </span>
                          <Button
                            type="submit"
                            loading={state.phase === 'submitting'}
                            disabled={!answer.trim() || isBusy}
                          >
                            Submit answer
                          </Button>
                        </div>
                      </div>
                    </form>
                  </div>
                ) : null}
              </>
            )
          ) : (
            <div className="flex-1 overflow-y-auto">
              <ReportPanel
                report={state.report}
                loading={reportLoading}
                error={reportError}
                onRetry={handleRetryReport}
                sessionCompleted={activeSession?.status === 'COMPLETED'}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Routes>
      <Route index element={<InterviewWorkspace />} />
      <Route path="cv" element={<CvStudioPage />} />
      <Route path="reports" element={<ReportsPage />} />
      <Route path="profile" element={<ProfilePage />} />
      <Route path="payment" element={<PaymentPage />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}

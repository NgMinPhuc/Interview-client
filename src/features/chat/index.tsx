import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useReducer, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { Card, Report, Session } from '../../api/types';
import { useAuth } from '../../auth';
import { AsciiSpinner, Badge, Button, EmptyState, ErrorBox, Prompt, TerminalWindow, TextArea } from '../../ui';
import { INITIAL_CHAT_STATE, chatReducer } from './chatReducer';
import { CvPanel } from './CvPanel';
import { NewSessionForm } from './NewSessionForm';
import { ReportPanel } from './ReportPanel';
import { SessionSidebar } from './SessionSidebar';
import { TurnCard } from './TurnCard';

export default function ChatPage() {
  const { user, status: authStatus, logout } = useAuth();
  const api = useApi();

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
  const [answer, setAnswer] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const [cvOpen, setCvOpen] = useState(false);
  const [jdId, setJdId] = useState<string | undefined>(undefined);
  const [cvRefreshKey, setCvRefreshKey] = useState(0);

  const abortRef = useRef<AbortController | null>(null);

  const cancelInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  useEffect(() => {
    return () => cancelInFlight();
  }, [cancelInFlight]);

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
    setAnswer('');
    setReportLoading(false);
    setReportError(null);
    dispatch({ type: 'RESET' });
  };

  const handleSessionStarted = (session: Session, firstCard: Card) => {
    cancelInFlight();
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
      const started = await api.interview.startSession(state.session.id, { signal: controller.signal });
      if (!controller.signal.aborted) {
        dispatch({ type: 'SESSION_STARTED', session: started.session, firstCard: started.firstCard });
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
      for await (const event of api.interview.streamTurn({ sessionId, turnNo }, { signal: controller.signal })) {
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
        dispatch({ type: 'ERROR', message: 'Stream ended before the turn completed. Reload the session to continue.' });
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

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2 border border-border bg-surface px-3 py-2">
        <div className="flex items-center gap-3">
          <h1 className="m-0 text-base font-bold text-accent">mockterm://interview</h1>
          {activeSession ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone={activeSession.status === 'COMPLETED' ? 'neutral' : 'accent'}>
                {activeSession.status}
              </Badge>
              <span className="text-muted">
                {activeSession.turnsAsked}/{activeSession.maxTurns} turns
              </span>
            </div>
          ) : null}
        </div>
        <Button
          variant={cvOpen ? 'primary' : 'ghost'}
          className="px-2 py-1 text-xs"
          aria-expanded={cvOpen}
          onClick={() => setCvOpen((prev) => !prev)}
        >
          CV advisor
        </Button>
      </header>

      <div className="flex flex-1 flex-col gap-4 md:flex-row">
        <SessionSidebar
          user={user}
          sessions={sessions}
          activeSessionId={activeSession?.id ?? null}
          loading={sessionsLoading}
          error={sessionsError}
          onSelectSession={(id) => void handleSelectSession(id)}
          onNewSession={handleNewSession}
          onRetryList={() => void fetchSessions()}
          onLogout={() => void logout()}
        />

        <main className="min-w-0 flex-1 space-y-4">
          {state.error ? <ErrorBox message={state.error} /> : null}

          {state.phase === 'loading' ? (
            <TerminalWindow title="loading" as="h2">
              <div className="py-6 text-center">
                <AsciiSpinner label="Loading session" />
              </div>
            </TerminalWindow>
          ) : !activeSession ? (
            <NewSessionForm
              onStarted={handleSessionStarted}
              onJdCreated={(id) => setJdId(id)}
              onCvUploaded={() => setCvRefreshKey((k) => k + 1)}
            />
          ) : (
            <>
              <TerminalWindow
                title={activeSession.title}
                as="h2"
                actions={
                  activeSession.status !== 'COMPLETED' ? (
                    <Button
                      variant="danger"
                      className="px-2 py-0.5 text-xs"
                      disabled={isBusy}
                      onClick={() => void handleEndSession()}
                    >
                      End session
                    </Button>
                  ) : null
                }
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-xs text-muted">
                    <span>
                      mode: <strong className="text-fg">{activeSession.mode}</strong>
                    </span>
                    <span>
                      progress:{' '}
                      <strong className="text-fg">
                        {activeSession.turnsAsked}/{activeSession.maxTurns}
                      </strong>
                    </span>
                  </div>

                  {activeSession.status === 'READY' ? (
                    <EmptyState
                      title="session ready"
                      hint="Launch this session to receive the first question."
                      action={
                        <Button onClick={() => void handleStartReadySession()}>Start session</Button>
                      }
                    />
                  ) : null}

                  {state.turns.length > 0 ? (
                    <div className="space-y-3">
                      {state.turns.map((turn) => (
                        <TurnCard
                          key={turn.turnNo}
                          turn={turn}
                          isStreaming={state.streamingTurnNo === turn.turnNo}
                          streamingFeedback={state.streamingFeedback}
                        />
                      ))}
                    </div>
                  ) : null}

                  {state.currentCard && activeSession.status !== 'COMPLETED' ? (
                    <section
                      aria-label="Current question"
                      className="border border-accent bg-bg p-3 space-y-3"
                    >
                      <header className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge tone="accent">{state.currentCard.skillId}</Badge>
                        <Badge tone="neutral">diff {state.currentCard.difficulty}</Badge>
                      </header>

                      <Prompt symbol=">">
                        <span className="font-bold text-fg">{state.currentCard.question}</span>
                      </Prompt>

                      <form onSubmit={handleAnswerSubmit} className="space-y-2">
                        <TextArea
                          label="your answer"
                          value={answer}
                          onChange={(e) => setAnswer(e.target.value)}
                          onKeyDown={handleAnswerKeyDown}
                          rows={4}
                          disabled={isBusy}
                          placeholder="Type your answer... (Ctrl/Cmd+Enter to submit)"
                          hint="Press Ctrl+Enter or Cmd+Enter to submit."
                        />
                        <div className="flex justify-end">
                          <Button type="submit" loading={state.phase === 'submitting'} disabled={!answer.trim() || isBusy}>
                            Submit answer
                          </Button>
                        </div>
                      </form>
                    </section>
                  ) : null}
                </div>
              </TerminalWindow>

              {activeSession.status === 'COMPLETED' ? (
                <ReportPanel
                  report={state.report}
                  loading={reportLoading}
                  error={reportError}
                  onRetry={handleRetryReport}
                />
              ) : null}
            </>
          )}
        </main>

        {cvOpen ? (
          <CvPanel jdId={jdId} profileRefreshKey={cvRefreshKey} onClose={() => setCvOpen(false)} />
        ) : null}
      </div>
    </div>
  );
}

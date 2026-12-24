import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { Card, Report, Session, SessionDetail, SessionMode } from '../../api/types';
import { useAuth } from '../../auth';
import { clearAnswerDraft, readAnswerDraft, writeAnswerDraft } from '../../auth/draftStorage';
import { AsciiSpinner, Badge, type BadgeTone, Button, EmptyState, ErrorBox } from '../../ui';
import { CandidateLayout } from './CandidateLayout';
import { INITIAL_CHAT_STATE, chatReducer } from './chatReducer';
import { CvStudioPage } from './CvStudioPage';
import { DashboardPage } from './DashboardPage';
import { NewSessionForm } from './NewSessionForm';
import { PaymentPage } from './PaymentPage';
import { ProfilePage } from './ProfilePage';
import { ReportPanel } from './ReportPanel';
import { ReportsPage } from './ReportsPage';
import { TurnCard } from './TurnCard';
import { useAllSessions } from './useAllSessions';

const MAX_ANSWER_BYTES = 32 * 1024;
const ANSWER_TOO_LONG_MESSAGE = 'Câu trả lời quá dài (tối đa 32 KB). Vui lòng rút gọn rồi gửi lại.';
const STALE_SESSION_MESSAGE =
  'Phiên này đã được tiếp tục ở cửa sổ khác. Câu hỏi hiện tại đã được cập nhật, vui lòng kiểm tra lại trước khi gửi.';

type ChatViewTab = 'chat' | 'report';
type HubTab = 'new' | 'history';

const MODE_TONE: Record<SessionMode, BadgeTone> = {
  TOPIC: 'accent',
  JD: 'warn',
  PERSONALIZED: 'neutral',
};

function isFocusLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || active === document.documentElement;
}

function InterviewWorkspace() {
  const { user } = useAuth();
  const api = useApi();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSessionId = searchParams.get('session');

  const {
    data: sessions = [],
    isLoading: sessionsLoading,
    error: sessionsQueryError,
    refetch: fetchSessions,
  } = useAllSessions();
  const sessionsError = sessionsQueryError ? describeError(sessionsQueryError) : null;

  const [state, dispatch] = useReducer(chatReducer, INITIAL_CHAT_STATE);
  const [activeTab, setActiveTab] = useState<ChatViewTab>('chat');
  const [hubTab, setHubTab] = useState<HubTab>('new');
  const [answer, setAnswer] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ending, setEnding] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const submitInFlightRef = useRef<AbortController | null>(null);
  const endInFlightRef = useRef(false);
  const loadedSessionIdRef = useRef<string | null>(null);
  const answerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const completedResultRef = useRef<HTMLHeadingElement | null>(null);
  const reportHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const pendingFocusRef = useRef<'answer' | 'report' | null>(null);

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

  const handleSelectSession = useCallback(
    async (sessionId: string, syncUrl = true) => {
      cancelInFlight();
      submitInFlightRef.current = null;
      setSubmitting(false);
      endInFlightRef.current = false;
      setEnding(false);
      loadedSessionIdRef.current = sessionId;
      if (syncUrl && urlSessionId !== sessionId) {
        setSearchParams({ session: sessionId });
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setActiveTab('chat');
      setAnswer(readAnswerDraft(user?.id, sessionId));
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
    },
    [api, cancelInFlight, setSearchParams, urlSessionId, user?.id],
  );

  const handleNewSession = useCallback(
    (syncUrl = true) => {
      cancelInFlight();
      submitInFlightRef.current = null;
      setSubmitting(false);
      endInFlightRef.current = false;
      setEnding(false);
      loadedSessionIdRef.current = null;
      if (syncUrl && urlSessionId) {
        setSearchParams({});
      }
      setActiveTab('chat');
      setAnswer('');
      setReportLoading(false);
      setReportError(null);
      dispatch({ type: 'RESET' });
    },
    [cancelInFlight, setSearchParams, urlSessionId],
  );

  useEffect(() => {
    if (urlSessionId) {
      if (loadedSessionIdRef.current !== urlSessionId) {
        void handleSelectSession(urlSessionId, false);
      }
    } else if (loadedSessionIdRef.current !== null) {
      handleNewSession(false);
    }
  }, [urlSessionId, handleSelectSession, handleNewSession]);

  const handleSessionStarted = (session: Session, firstCard: Card) => {
    cancelInFlight();
    submitInFlightRef.current = null;
    setSubmitting(false);
    endInFlightRef.current = false;
    setEnding(false);
    loadedSessionIdRef.current = session.id;
    if (urlSessionId !== session.id) {
      setSearchParams({ session: session.id });
    }
    setActiveTab('chat');
    setAnswer(readAnswerDraft(user?.id, session.id));
    setReportLoading(false);
    setReportError(null);
    pendingFocusRef.current = 'answer';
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
        pendingFocusRef.current = 'answer';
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
    if (submitInFlightRef.current) return;
    if (!state.session || !state.currentCard || state.phase !== 'idle') return;
    const trimmed = answer.trim();
    if (!trimmed) return;

    if (new TextEncoder().encode(trimmed).byteLength > MAX_ANSWER_BYTES) {
      dispatch({ type: 'ERROR', message: ANSWER_TOO_LONG_MESSAGE });
      return;
    }

    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    submitInFlightRef.current = controller;
    setSubmitting(true);

    const sessionId = state.session.id;
    const expectedCard = state.currentCard;
    pendingFocusRef.current = 'answer';
    dispatch({ type: 'SUBMIT_START' });

    try {
      const freshDetail = await api.interview.getSession(sessionId, { signal: controller.signal });
      if (controller.signal.aborted) return;

      const isCompleted = freshDetail.session.status === 'COMPLETED';
      const cardChanged =
        !freshDetail.currentCard ||
        freshDetail.currentCard.cardId !== expectedCard.cardId ||
        freshDetail.currentCard.question !== expectedCard.question;

      if (isCompleted || cardChanged) {
        dispatch({
          type: 'LOAD_SUCCESS',
          detail: freshDetail,
          report: isCompleted ? state.report : null,
        });
        if (isCompleted) {
          void loadReport(sessionId, controller.signal);
        }
        dispatch({ type: 'ERROR', message: STALE_SESSION_MESSAGE });
        return;
      }

      const { turnNo } = await api.interview.submitAnswer(
        { sessionId, answer: trimmed, stateVersion: state.stateVersion },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;

      setAnswer('');
      clearAnswerDraft(user?.id, sessionId);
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

          let hydratedDetail: SessionDetail | null = null;
          try {
            hydratedDetail = await api.interview.getSession(sessionId, { signal: controller.signal });
            if (!controller.signal.aborted) {
              dispatch({ type: 'HYDRATE_SOURCES', detail: hydratedDetail });
            }
          } catch {
            // Non-fatal: turn feedback and next card are already displayed.
          }

          const isRepeat = Boolean(
            event.guardBlocked &&
              (event.repeat ?? (event.card && event.card.cardId === expectedCard.cardId)),
          );
          const maxTurns = hydratedDetail?.session.maxTurns || state.session.maxTurns;
          const gradedTurns =
            hydratedDetail && hydratedDetail.turns.length > 0
              ? hydratedDetail.turns.filter((t) => t.status === 'DONE').length
              : hydratedDetail
                ? hydratedDetail.session.turnsAsked
                : state.session.turnsAsked + (isRepeat ? 0 : 1);

          const serverCompleted =
            event.action === 'stop' ||
            !event.card ||
            hydratedDetail?.session.status === 'COMPLETED';

          if (serverCompleted) {
            void loadReport(sessionId, controller.signal);
          } else if (maxTurns > 0 && gradedTurns >= maxTurns) {
            try {
              const ended = await api.interview.endSession(sessionId, { signal: controller.signal });
              if (!controller.signal.aborted) {
                dispatch({ type: 'SESSION_ENDED', session: ended });
                void loadReport(sessionId, controller.signal);
              }
            } catch {
              // Non-fatal: session remains active if endSession fails.
            }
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
    } finally {
      if (submitInFlightRef.current === controller) {
        submitInFlightRef.current = null;
        setSubmitting(false);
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
    if (!state.session || endInFlightRef.current) return;
    endInFlightRef.current = true;
    setEnding(true);
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    const sessionId = state.session.id;
    try {
      const ended = await api.interview.endSession(sessionId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      dispatch({ type: 'SESSION_ENDED', session: ended });
      pendingFocusRef.current = 'report';
      setActiveTab('report');
      void loadReport(sessionId, controller.signal);
      void fetchSessions();
    } catch (err) {
      if (!controller.signal.aborted) {
        dispatch({ type: 'ERROR', message: describeError(err) });
      }
    } finally {
      endInFlightRef.current = false;
      setEnding(false);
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
  const isBusy = state.phase !== 'idle' || submitting;
  const hasReportReady = activeSession?.status === 'COMPLETED';

  useEffect(() => {
    if (pendingFocusRef.current === 'report' && activeTab === 'report') {
      pendingFocusRef.current = null;
      if (isFocusLost()) {
        reportHeadingRef.current?.focus();
      }
      return;
    }
    if (pendingFocusRef.current === 'answer' && !isBusy && activeTab === 'chat') {
      if (activeSession?.status === 'COMPLETED') {
        pendingFocusRef.current = null;
        if (isFocusLost()) {
          completedResultRef.current?.focus();
        }
      } else if (state.currentCard && answerInputRef.current) {
        pendingFocusRef.current = null;
        if (isFocusLost()) {
          answerInputRef.current.focus();
        }
      }
    }
  }, [activeTab, isBusy, activeSession?.status, state.currentCard]);

  const tabs: { id: ChatViewTab; label: string; indicator?: boolean }[] = [
    { id: 'chat', label: 'Interview' },
    { id: 'report', label: 'Report', indicator: hasReportReady },
  ];

  const maxBlocks = activeSession ? Math.max(1, Math.min(activeSession.maxTurns, 12)) : 0;

  return (
    <CandidateLayout>
      <main className="flex min-h-0 flex-1 flex-col bg-bg">
        {/* Top workspace header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {activeSession ? (
              <Button
                type="button"
                variant="ghost"
                className="px-2.5 py-1 text-xs"
                onClick={() => handleNewSession()}
              >
                ← Quay lại
              </Button>
            ) : null}
            <h1
              tabIndex={-1}
              className="m-0 truncate font-sans text-base font-semibold tracking-tight text-fg focus:outline-none sm:text-lg"
            >
              {activeSession ? activeSession.title : 'Phỏng vấn thử'}
            </h1>
            {activeSession?.mode ? (
              <Badge tone={MODE_TONE[activeSession.mode]}>{activeSession.mode}</Badge>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {activeSession ? (
              <div
                role="tablist"
                aria-label="Workspace views"
                className="inline-flex rounded-lg border border-border bg-bg p-0.5"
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
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 font-sans text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'bg-accent text-on-accent'
                          : 'text-muted hover:text-fg'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.indicator ? (
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-on-accent' : 'bg-green'}`}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                role="tablist"
                aria-label="Interview hub tabs"
                className="inline-flex rounded-lg border border-border bg-bg p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={hubTab === 'new'}
                  onClick={() => setHubTab('new')}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                    hubTab === 'new' ? 'bg-accent text-on-accent' : 'text-muted hover:text-fg'
                  }`}
                >
                  Phiên mới
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={hubTab === 'history'}
                  onClick={() => setHubTab('history')}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                    hubTab === 'history' ? 'bg-accent text-on-accent' : 'text-muted hover:text-fg'
                  }`}
                >
                  Lịch sử phỏng vấn ({sessions.length})
                </button>
              </div>
            )}

            {activeSession ? (
              <div className="flex items-center gap-2.5">
                {activeSession.maxTurns > 0 ? (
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
                ) : (
                  <span className="hidden font-mono text-xs text-muted lg:inline">
                    {activeSession.turnsAsked} lượt
                  </span>
                )}

                {activeSession.status !== 'COMPLETED' ? (
                  <Button
                    variant="danger"
                    className="px-2.5 py-1 text-xs"
                    disabled={isBusy || ending}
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
              <div className="flex-1 overflow-y-auto">
                {hubTab === 'new' ? (
                  <NewSessionForm
                    onStarted={handleSessionStarted}
                    onCvUploaded={() => {
                      void queryClient.invalidateQueries({ queryKey: ['cv', 'profile', user?.id] });
                    }}
                  />
                ) : (
                  <section aria-label="Lịch sử phỏng vấn" className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 sm:px-6">
                    {sessionsLoading ? (
                      <AsciiSpinner label="Đang tải lịch sử phiên" />
                    ) : sessionsError ? (
                      <ErrorBox message={sessionsError} onRetry={() => void fetchSessions()} />
                    ) : sessions.length === 0 ? (
                      <EmptyState
                        title="Chưa có phiên phỏng vấn nào"
                        hint="Bắt đầu phiên đầu tiên để luyện tập và nhận báo cáo kỹ năng có trích dẫn nguồn."
                        action={
                          <Button type="button" onClick={() => setHubTab('new')}>
                            Tạo phiên mới
                          </Button>
                        }
                      />
                    ) : (
                      <div className="space-y-2.5">
                        {sessions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => void handleSelectSession(s.id)}
                            className="cand-card flex w-full cursor-pointer items-center justify-between gap-4 p-4 text-left transition-colors hover:border-border-strong"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-semibold text-fg">{s.title}</span>
                                {s.mode ? <Badge tone={MODE_TONE[s.mode]}>{s.mode}</Badge> : null}
                                <Badge tone={s.status === 'COMPLETED' ? 'accent' : 'neutral'}>
                                  {s.status}
                                </Badge>
                              </div>
                              <p className="m-0 text-xs text-muted">
                                {s.maxTurns > 0 ? `${s.turnsAsked}/${s.maxTurns} lượt` : `${s.turnsAsked} lượt`} ·{' '}
                                {new Date(s.createdAt).toLocaleDateString('vi-VN')}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-semibold text-accent">Mở →</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}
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

                    {activeSession.turnsAsked > 0 &&
                    state.turns.length === 0 &&
                    activeSession.status !== 'READY' ? (
                      <p
                        role="status"
                        className="m-0 border-2 border-border bg-surface px-4 py-3 font-sans text-xs text-muted"
                      >
                        Đã trả lời {activeSession.turnsAsked} lượt trước đó. Nội dung các lượt cũ xem trong báo cáo sau khi kết thúc phiên.
                      </p>
                    ) : null}

                    {state.turns.map((turn) => (
                      <TurnCard
                        key={
                          turn.attempt !== undefined
                            ? `${turn.turnNo}-attempt-${turn.attempt}`
                            : `turn-${turn.turnNo}`
                        }
                        turn={turn}
                        isStreaming={state.phase === 'streaming' && turn.status === 'EVALUATING'}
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
                          <h2
                            ref={completedResultRef}
                            tabIndex={-1}
                            className="m-0 font-sans text-sm font-semibold text-fg focus:outline-none"
                          >
                            Interview session completed
                          </h2>
                          {state.endedNaturally &&
                          activeSession.maxTurns > 0 &&
                          activeSession.turnsAsked < activeSession.maxTurns ? (
                            <p className="m-0 font-sans text-muted">
                              Phiên kết thúc sớm ({activeSession.turnsAsked}/{activeSession.maxTurns} câu) vì đã hỏi hết câu hỏi phù hợp cho chủ đề này.
                            </p>
                          ) : null}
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
                          ref={answerInputRef}
                          aria-label="Your answer"
                          value={answer}
                          onChange={(e) => {
                            const next = e.target.value;
                            setAnswer(next);
                            writeAnswerDraft(user?.id, activeSession.id, next);
                          }}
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
                headingRef={reportHeadingRef}
              />
            </div>
          )}
        </div>
      </main>
    </CandidateLayout>
  );
}

export default function ChatPage() {
  const location = useLocation();
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    if (prevPathRef.current === location.pathname) return;
    prevPathRef.current = location.pathname;
    if (!isFocusLost()) return;
    const heading = document.querySelector<HTMLElement>('main h1, h1');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) {
        heading.setAttribute('tabindex', '-1');
      }
      heading.focus();
    }
  }, [location.pathname]);

  return (
    <Routes>
      <Route index element={<DashboardPage />} />
      <Route path="interview" element={<InterviewWorkspace />} />
      <Route path="cv" element={<CvStudioPage />} />
      <Route path="reports" element={<ReportsPage />} />
      <Route path="profile" element={<ProfilePage />} />
      <Route path="payment" element={<PaymentPage />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}

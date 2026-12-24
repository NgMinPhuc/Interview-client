import { Code, ConnectError, createClient, type Client, type Transport } from '@connectrpc/connect';
import { GuardVerdict, NuggetLabel, PolicyAction, type NuggetEvidence } from '../../gen/common/common_pb';
import { CvFileFormat, CvService } from '../../gen/cv/cv_service_pb';
import {
  InterviewService,
  SessionStatus as PbSessionStatus,
  type SubmitAnswerResponse,
} from '../../gen/interview/interview_pb';
import { ApiError } from '../errors';
import type { AdminApi, InterviewApi } from '../ports';
import type { Card, CreateSessionInput, Session, SessionDetail, TurnEvent } from '../types';
import { AUTO_PROFILE_LABEL, TOPIC_JD_PREFIX } from './cv';
import { call } from './errors';
import {
  ADMIN_STATUS_TO_PROTO,
  REPORT_VIEW_TO_PROTO,
  extractJdTitle,
  fallbackSessionTitle,
  readSessionMaxTurns,
  readSessionMeta,
  sessionMetaFromJdTitle,
  toAdminReport,
  toAdminSessionSummary,
  toCard,
  toNextAction,
  toReport,
  toScorePercent,
  toSession,
  toSource,
  writeSessionMaxTurns,
  writeSessionMeta,
} from './interviewMappers';
import { nextPageToken, pageRequest, timestampToIso } from './mappers';

const DEFAULT_PAGE_SIZE = 20;

const NUGGET_TAG: Partial<Record<NuggetLabel, string>> = {
  [NuggetLabel.COVERED]: 'COVERED',
  [NuggetLabel.PARTIAL]: 'PARTIAL',
  [NuggetLabel.MISSING]: 'MISSING',
  [NuggetLabel.CONTRADICTED]: 'CONTRADICTED',
  [NuggetLabel.OUT_OF_EVIDENCE]: 'NOT IN SOURCES',
};

const GUARD_NOTICE: Partial<Record<GuardVerdict, string>> = {
  [GuardVerdict.TOO_SHORT]: 'Câu trả lời quá ngắn để đánh giá đầy đủ. Vui lòng trình bày chi tiết hơn.',
  [GuardVerdict.TOO_LONG]: 'Câu trả lời quá dài (giới hạn tối đa 800 từ). Vui lòng rút gọn rồi gửi lại.',
  [GuardVerdict.OFF_TOPIC]: 'Answer was off-topic for the current question.',
  [GuardVerdict.INJECTION]: 'Answer was flagged by the input safety guard.',
};

const TOO_SHORT_UNBROKEN_NOTICE =
  'Không thể đọc câu trả lời vì có đoạn dài hơn 200 ký tự liền nhau không có dấu cách. Vui lòng tách từ bằng dấu cách và gửi lại.';

const UNBROKEN_RUN_RE = /\S{201,}/;

function isGuardBlocked(res: SubmitAnswerResponse): boolean {
  const verdict =
    res.guardVerdict !== GuardVerdict.UNSPECIFIED
      ? res.guardVerdict
      : (res.grading?.guardVerdict ?? GuardVerdict.UNSPECIFIED);
  return verdict !== GuardVerdict.UNSPECIFIED && verdict !== GuardVerdict.PASS;
}

function formatTurnFeedback(res: SubmitAnswerResponse, submittedAnswer = ''): string {
  const lines: string[] = [];
  const verdict =
    res.guardVerdict !== GuardVerdict.UNSPECIFIED
      ? res.guardVerdict
      : (res.grading?.guardVerdict ?? GuardVerdict.UNSPECIFIED);
  const guardMsg =
    verdict === GuardVerdict.TOO_SHORT && UNBROKEN_RUN_RE.test(submittedAnswer)
      ? TOO_SHORT_UNBROKEN_NOTICE
      : GUARD_NOTICE[verdict];
  if (guardMsg) lines.push(guardMsg);
  const nuggets: NuggetEvidence[] = res.grading?.nuggets ?? [];
  for (const n of nuggets) {
    if (!n.nuggetText) continue;
    const tag = NUGGET_TAG[n.label];
    const prefix = tag ? `[${tag}] ` : '';
    const quote = n.quote ? ` — "${n.quote}"` : '';
    lines.push(`${prefix}${n.nuggetText}${quote}`);
  }
  return lines.join('\n');
}

/** Adaptive interview sessions: `interview.InterviewService` over gRPC-web. */
export function createGrpcInterview(transport: Transport): InterviewApi {
  const client: Client<typeof InterviewService> = createClient(InterviewService, transport);
  const cvClient: Client<typeof CvService> = createClient(CvService, transport);

  const openingCards = new Map<string, Card>();
  const pendingTurnEvents = new Map<string, { res: SubmitAnswerResponse; turnNo: number; answer: string }>();
  const sendCounters = new Map<string, number>();
  const countedTurns = new Map<string, number>();
  const serverMaxTurns = new Map<string, number>();

  async function lookupMaxTurnsFromList(sessionId: string, signal?: AbortSignal): Promise<number> {
    if (serverMaxTurns.has(sessionId)) return serverMaxTurns.get(sessionId) ?? 0;
    try {
      let cursor = '';
      for (let page = 0; page < 5; page += 1) {
        const res = await client.listSessions(
          { page: pageRequest(DEFAULT_PAGE_SIZE, cursor) },
          { signal },
        );
        for (const s of res.sessions) {
          serverMaxTurns.set(s.sessionId, typeof s.maxTurns === 'number' && s.maxTurns > 0 ? s.maxTurns : 0);
        }
        if (serverMaxTurns.has(sessionId)) {
          return serverMaxTurns.get(sessionId) ?? 0;
        }
        const next = nextPageToken(res.page);
        if (!next) break;
        cursor = next;
      }
    } catch {
      // Tolerate list lookup failure.
    }
    serverMaxTurns.set(sessionId, 0);
    return 0;
  }

  async function fetchAllJdTitles(signal?: AbortSignal): Promise<Map<string, string>> {
    const titles = new Map<string, string>();
    try {
      let cursor = '';
      for (;;) {
        const res = await cvClient.listJds({ page: pageRequest(DEFAULT_PAGE_SIZE, cursor) }, { signal });
        for (const jd of res.jds) {
          if (jd.jdId && jd.title) {
            titles.set(jd.jdId, jd.title);
          }
        }
        const next = nextPageToken(res.page);
        if (!next) break;
        cursor = next;
      }
    } catch {
      // Tolerate JD lookup failures; callers fall back to stored meta or local date title.
    }
    return titles;
  }

  async function resolveJdTitle(jdId: string | undefined, signal?: AbortSignal): Promise<string | undefined> {
    if (!jdId) return undefined;
    const titles = await fetchAllJdTitles(signal);
    return titles.get(jdId);
  }

  async function findLatestRealCvId(signal?: AbortSignal): Promise<string> {
    let cursor = '';
    for (;;) {
      const res = await cvClient.listCvs({ page: pageRequest(DEFAULT_PAGE_SIZE, cursor) }, { signal });
      const match = res.cvs.find((cv) => cv.label !== AUTO_PROFILE_LABEL);
      if (match) return match.cvId;
      const next = nextPageToken(res.page);
      if (!next) return '';
      cursor = next;
    }
  }

  async function ensureCvId(input: CreateSessionInput, signal?: AbortSignal): Promise<string> {
    if (input.cvId) return input.cvId;
    if (input.cvText?.trim()) {
      const up = await cvClient.uploadCv(
        { format: CvFileFormat.TEXT, rawText: input.cvText.trim(), label: 'session-cv' },
        { signal },
      );
      return up.cvId;
    }
    const existingCvId = await findLatestRealCvId(signal);
    if (existingCvId) return existingCvId;
    if (input.mode === 'PERSONALIZED') {
      throw new ApiError('INVALID_ARGUMENT', 'Chế độ PERSONALIZED cần có CV.');
    }
    const up = await cvClient.uploadCv(
      { format: CvFileFormat.TEXT, rawText: 'No CV provided', label: AUTO_PROFILE_LABEL },
      { signal },
    );
    return up.cvId;
  }

  async function ensureJdId(input: CreateSessionInput, signal?: AbortSignal): Promise<string> {
    if (input.mode === 'TOPIC') {
      const topicText = input.topic?.trim() || 'Technical Interview';
      const jd = await cvClient.createJd(
        { title: `${TOPIC_JD_PREFIX}${topicText.slice(0, 72)}`, rawText: topicText },
        { signal },
      );
      return jd.jdId;
    }
    const rawText = input.jobDescription?.trim() || '';
    const title = extractJdTitle(rawText) || 'Job Description';
    const jd = await cvClient.createJd({ title, rawText }, { signal });
    return jd.jdId;
  }

  return {
    createSession: (input, opts) =>
      call(async () => {
        const signal = opts?.signal;
        const [cvId, jdId] = await Promise.all([ensureCvId(input, signal), ensureJdId(input, signal)]);
        const maxTurns = input.maxTurns && input.maxTurns > 0 ? input.maxTurns : 0;
        let res;
        try {
          res = await client.startSession({ cvId, jdId, turnLimit: maxTurns }, { signal });
        } catch (err) {
          const connectErr = ConnectError.from(err);
          if (connectErr.code === Code.FailedPrecondition) {
            const message =
              input.mode === 'JD' || input.mode === 'PERSONALIZED'
                ? 'Không tìm thấy kỹ năng nào trong mô tả công việc khớp với ngân hàng câu hỏi. Hãy dán mô tả công việc nêu rõ các công nghệ cụ thể hoặc chuyển sang chế độ TOPIC.'
                : 'Chủ đề này chưa có câu hỏi trong ngân hàng. Hãy chọn chủ đề khác.';
            throw new ApiError('INVALID_ARGUMENT', message);
          }
          throw err;
        }
        const firstCard = res.firstQuestion ? toCard(res.firstQuestion) : undefined;
        if (firstCard) openingCards.set(res.sessionId, firstCard);
        sendCounters.set(res.sessionId, 0);
        countedTurns.set(res.sessionId, 0);
        const now = new Date().toISOString();
        const title =
          input.mode === 'TOPIC'
            ? input.topic?.trim() || fallbackSessionTitle(now)
            : extractJdTitle(input.jobDescription) || fallbackSessionTitle(now);
        writeSessionMeta(res.sessionId, { mode: input.mode, title });
        if (maxTurns > 0) writeSessionMaxTurns(res.sessionId, maxTurns);
        return {
          id: res.sessionId,
          mode: input.mode,
          status: 'IN_PROGRESS',
          title,
          maxTurns,
          turnsAsked: 0,
          stateVersion: 1,
          createdAt: now,
        } satisfies Session;
      }),

    startSession: (sessionId, opts) =>
      call(async () => {
        const cached = openingCards.get(sessionId);
        const res = await client.getSession({ sessionId }, { signal: opts?.signal });
        const id = res.sessionId || sessionId;
        const startedAt = timestampToIso(res.startedAt);
        const jdTitle = await resolveJdTitle(res.jdId, opts?.signal);
        const serverMeta = sessionMetaFromJdTitle(jdTitle);
        const meta = readSessionMeta(id);
        sendCounters.set(id, Math.max(sendCounters.get(id) ?? 0, res.turnCount));
        countedTurns.set(id, res.turnCount);
        const maxTurns = serverMaxTurns.get(id) || readSessionMaxTurns(id);
        const session: Session = {
          id,
          mode: serverMeta?.mode ?? meta?.mode,
          status: res.status === PbSessionStatus.COMPLETED ? 'COMPLETED' : 'IN_PROGRESS',
          title: serverMeta?.title || meta?.title || fallbackSessionTitle(startedAt),
          maxTurns,
          turnsAsked: res.turnCount,
          stateVersion: res.turnCount + 1,
          createdAt: startedAt,
        };
        const firstCard = cached ?? (res.currentQuestion ? toCard(res.currentQuestion) : undefined);
        if (!firstCard) throw new ApiError('NOT_FOUND', 'No opening question available for this session.');
        openingCards.delete(sessionId);
        return { session, firstCard };
      }),

    submitAnswer: (input, opts) =>
      call(async () => {
        const requestId =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${input.sessionId}-${input.stateVersion}-${Date.now()}`;
        const res = await client.submitAnswer(
          { sessionId: input.sessionId, answerText: input.answer, requestId },
          { signal: opts?.signal },
        );
        const turnNo = (sendCounters.get(input.sessionId) ?? 0) + 1;
        sendCounters.set(input.sessionId, turnNo);
        const repeat = res.nextQuestion?.policyAction === PolicyAction.REPEAT;
        if (!repeat) {
          countedTurns.set(input.sessionId, (countedTurns.get(input.sessionId) ?? 0) + 1);
        }
        pendingTurnEvents.set(`${input.sessionId}:${turnNo}`, { res, turnNo, answer: input.answer });
        return { turnNo };
      }),

    async *streamTurn(input): AsyncIterable<TurnEvent> {
      const key = `${input.sessionId}:${input.turnNo}`;
      const entry = pendingTurnEvents.get(key);
      pendingTurnEvents.delete(key);
      if (!entry) return;
      const { res, turnNo, answer } = entry;
      const feedback = formatTurnFeedback(res, answer);
      if (feedback) {
        yield { type: 'feedback_delta', text: feedback };
      }
      const guardBlocked = isGuardBlocked(res);
      const repeat = res.nextQuestion?.policyAction === PolicyAction.REPEAT;
      const action = res.isCompleted
        ? 'stop'
        : res.nextQuestion
          ? toNextAction(res.nextQuestion.policyAction)
          : 'advance';
      const score =
        !guardBlocked && res.grading?.updatedScore
          ? toScorePercent(res.grading.updatedScore.mean)
          : undefined;
      const sources = (res.grading?.retrievedSources ?? []).map(toSource);
      yield {
        type: 'next',
        action,
        reason: res.isCompleted ? 'Session completed.' : `Next action: ${action}`,
        card: res.nextQuestion ? toCard(res.nextQuestion) : undefined,
        stateVersion: turnNo + 1,
        score,
        sources,
        guardBlocked,
        repeat,
      };
    },

    endSession: (sessionId, opts) =>
      call(async () => {
        await client.endSession({ sessionId, reason: 'ended by candidate' }, { signal: opts?.signal });
        const meta = readSessionMeta(sessionId);
        const now = new Date().toISOString();
        return {
          id: sessionId,
          mode: meta?.mode,
          status: 'COMPLETED',
          title: meta?.title || fallbackSessionTitle(now),
          maxTurns: serverMaxTurns.get(sessionId) || readSessionMaxTurns(sessionId),
          turnsAsked: countedTurns.get(sessionId) ?? 0,
          stateVersion: 0,
          createdAt: now,
        };
      }),

    getSession: (sessionId, opts) =>
      call(async () => {
        const res = await client.getSession({ sessionId }, { signal: opts?.signal });
        const id = res.sessionId || sessionId;
        const startedAt = timestampToIso(res.startedAt);
        const jdTitle = await resolveJdTitle(res.jdId, opts?.signal);
        const serverMeta = sessionMetaFromJdTitle(jdTitle);
        const meta = readSessionMeta(id);
        sendCounters.set(id, Math.max(sendCounters.get(id) ?? 0, res.turnCount));
        countedTurns.set(id, res.turnCount);
        const storedMaxTurns = readSessionMaxTurns(id);
        const maxTurns = serverMaxTurns.has(id)
          ? (serverMaxTurns.get(id) || storedMaxTurns)
          : storedMaxTurns > 0
            ? storedMaxTurns
            : await lookupMaxTurnsFromList(id, opts?.signal);
        const session: Session = {
          id,
          mode: serverMeta?.mode ?? meta?.mode,
          status: res.status === PbSessionStatus.COMPLETED ? 'COMPLETED' : 'IN_PROGRESS',
          title: serverMeta?.title || meta?.title || fallbackSessionTitle(startedAt),
          maxTurns,
          turnsAsked: res.turnCount,
          stateVersion: res.turnCount + 1,
          createdAt: startedAt,
        };
        return {
          session,
          turns: [],
          currentCard: res.currentQuestion ? toCard(res.currentQuestion) : undefined,
        } satisfies SessionDetail;
      }),

    listSessions: (input, opts) =>
      call(async () => {
        const res = await client.listSessions(
          { page: pageRequest(input?.pageSize ?? DEFAULT_PAGE_SIZE, input?.cursor ?? '') },
          { signal: opts?.signal },
        );
        const jdTitles = res.sessions.some((s) => Boolean(s.jdId))
          ? await fetchAllJdTitles(opts?.signal)
          : new Map<string, string>();
        for (const s of res.sessions) {
          serverMaxTurns.set(s.sessionId, typeof s.maxTurns === 'number' && s.maxTurns > 0 ? s.maxTurns : 0);
        }
        return {
          items: res.sessions.map((s) => toSession(s, s.jdId ? jdTitles.get(s.jdId) : undefined)),
          nextCursor: nextPageToken(res.page),
        };
      }),

    getReport: (sessionId, opts) =>
      call(async () => {
        const res = await client.getReport({ sessionId }, { signal: opts?.signal });
        if (!res.report) throw new ApiError('NOT_FOUND', 'Report not available for this session.');
        return toReport(res.report);
      }),
  };
}

export type AdminSessionsApi = Pick<AdminApi, 'listUserSessions' | 'getAdminReport'>;

/** Admin session & role-scoped report inspection: `interview.InterviewService` over gRPC-web. */
export function createGrpcAdminSessions(transport: Transport): AdminSessionsApi {
  const client: Client<typeof InterviewService> = createClient(InterviewService, transport);

  return {
    listUserSessions: (input, opts) =>
      call(async () => {
        const res = await client.adminListSessions(
          {
            userId: input.userId,
            page: pageRequest(input.pageSize ?? DEFAULT_PAGE_SIZE, input.cursor ?? ''),
            statusFilter: input.status ? ADMIN_STATUS_TO_PROTO[input.status] : undefined,
          },
          { signal: opts?.signal },
        );
        return {
          items: res.sessions.map((s) => toAdminSessionSummary(s, input.userId)),
          nextCursor: nextPageToken(res.page),
        };
      }),

    getAdminReport: (input, opts) =>
      call(async () => {
        const res = await client.adminGetReport(
          { sessionId: input.sessionId, view: REPORT_VIEW_TO_PROTO[input.view] },
          { signal: opts?.signal },
        );
        if (!res.report) throw new ApiError('NOT_FOUND', 'Report not available for this session.');
        return toAdminReport(res.report, res.view, input.view);
      }),
  };
}

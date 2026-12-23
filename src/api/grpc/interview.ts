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
  fallbackSessionTitle,
  readSessionMaxTurns,
  readSessionMeta,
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
  [NuggetLabel.OUT_OF_EVIDENCE]: 'OUT_OF_EVIDENCE',
};

const GUARD_NOTICE: Partial<Record<GuardVerdict, string>> = {
  [GuardVerdict.TOO_SHORT]: 'Answer was too short to evaluate thoroughly.',
  [GuardVerdict.TOO_LONG]: 'Answer exceeded the maximum length.',
  [GuardVerdict.OFF_TOPIC]: 'Answer was off-topic for the current question.',
  [GuardVerdict.INJECTION]: 'Answer was flagged by the input safety guard.',
};

function isGuardBlocked(res: SubmitAnswerResponse): boolean {
  const verdict =
    res.guardVerdict !== GuardVerdict.UNSPECIFIED
      ? res.guardVerdict
      : (res.grading?.guardVerdict ?? GuardVerdict.UNSPECIFIED);
  return verdict !== GuardVerdict.UNSPECIFIED && verdict !== GuardVerdict.PASS;
}

function formatTurnFeedback(res: SubmitAnswerResponse): string {
  const lines: string[] = [];
  const guardMsg = GUARD_NOTICE[res.guardVerdict] ?? GUARD_NOTICE[res.grading?.guardVerdict ?? GuardVerdict.UNSPECIFIED];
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
  const pendingTurnEvents = new Map<string, { res: SubmitAnswerResponse; turnNo: number }>();
  const sendCounters = new Map<string, number>();
  const countedTurns = new Map<string, number>();

  function firstLineOf(text: string | undefined): string {
    return (
      text
        ?.split('\n')
        .map((line) => line.trim())
        .find(Boolean)
        ?.slice(0, 80) ?? ''
    );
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
    const fallbackText =
      input.mode === 'TOPIC' && input.topic?.trim() ? input.topic.trim() : 'No CV provided';
    const up = await cvClient.uploadCv(
      { format: CvFileFormat.TEXT, rawText: fallbackText, label: AUTO_PROFILE_LABEL },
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
    const title = firstLineOf(rawText) || 'Job Description';
    const jd = await cvClient.createJd({ title, rawText }, { signal });
    return jd.jdId;
  }

  return {
    createSession: (input, opts) =>
      call(async () => {
        const signal = opts?.signal;
        const [cvId, jdId] = await Promise.all([ensureCvId(input, signal), ensureJdId(input, signal)]);
        let res;
        try {
          res = await client.startSession({ cvId, jdId }, { signal });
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
            : firstLineOf(input.jobDescription) || fallbackSessionTitle(now);
        const maxTurns = input.maxTurns && input.maxTurns > 0 ? input.maxTurns : 0;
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
        const meta = readSessionMeta(id);
        sendCounters.set(id, Math.max(sendCounters.get(id) ?? 0, res.turnCount));
        countedTurns.set(id, res.turnCount);
        const session: Session = {
          id,
          mode: meta?.mode,
          status: res.status === PbSessionStatus.COMPLETED ? 'COMPLETED' : 'IN_PROGRESS',
          title: meta?.title || fallbackSessionTitle(startedAt),
          maxTurns: readSessionMaxTurns(id),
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
        pendingTurnEvents.set(`${input.sessionId}:${turnNo}`, { res, turnNo });
        return { turnNo };
      }),

    async *streamTurn(input): AsyncIterable<TurnEvent> {
      const key = `${input.sessionId}:${input.turnNo}`;
      const entry = pendingTurnEvents.get(key);
      pendingTurnEvents.delete(key);
      if (!entry) return;
      const { res, turnNo } = entry;
      const feedback = formatTurnFeedback(res);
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
          maxTurns: readSessionMaxTurns(sessionId),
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
        const meta = readSessionMeta(id);
        sendCounters.set(id, Math.max(sendCounters.get(id) ?? 0, res.turnCount));
        countedTurns.set(id, res.turnCount);
        const session: Session = {
          id,
          mode: meta?.mode,
          status: res.status === PbSessionStatus.COMPLETED ? 'COMPLETED' : 'IN_PROGRESS',
          title: meta?.title || fallbackSessionTitle(startedAt),
          maxTurns: readSessionMaxTurns(id),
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
        return {
          items: res.sessions.map(toSession),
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

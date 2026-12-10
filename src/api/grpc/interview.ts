import { Code, ConnectError, createClient, type Client, type Transport } from '@connectrpc/connect';
import { GuardVerdict, NuggetLabel, type NuggetEvidence } from '../../gen/common/common_pb';
import { CvFileFormat, CvService } from '../../gen/cv/cv_service_pb';
import {
  InterviewService,
  SessionStatus as PbSessionStatus,
  type SubmitAnswerResponse,
} from '../../gen/interview/interview_pb';
import { ApiError } from '../errors';
import type { AdminApi, InterviewApi } from '../ports';
import type { Card, Session, SessionDetail, TurnEvent } from '../types';
import { call } from './errors';
import {
  ADMIN_STATUS_TO_PROTO,
  REPORT_VIEW_TO_PROTO,
  toAdminReport,
  toAdminSessionSummary,
  toCard,
  toNextAction,
  toReport,
  toScorePercent,
  toSession,
  toSource,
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
  const turnCounters = new Map<string, number>();

  async function ensureCvId(cvText: string | undefined, topic: string | undefined, signal?: AbortSignal): Promise<string> {
    if (cvText?.trim()) {
      const up = await cvClient.uploadCv(
        { format: CvFileFormat.TEXT, rawText: cvText.trim(), label: 'session-cv' },
        { signal },
      );
      return up.cvId;
    }
    const existing = await cvClient.listCvs({ page: pageRequest(1, '') }, { signal });
    if (existing.cvs[0]?.cvId) return existing.cvs[0].cvId;
    const fallbackText = `Candidate Profile\nSkills: ${topic?.trim() || 'Go, PostgreSQL, Docker, System Design'}`;
    const up = await cvClient.uploadCv(
      { format: CvFileFormat.TEXT, rawText: fallbackText, label: 'auto-profile' },
      { signal },
    );
    return up.cvId;
  }

  async function ensureJdId(
    jobDescription: string | undefined,
    topic: string | undefined,
    signal?: AbortSignal,
  ): Promise<string> {
    const rawText = jobDescription?.trim() || `Technical interview focused on: ${topic?.trim() || 'Backend Engineering'}`;
    const title = topic?.trim() || rawText.split('\n')[0]?.trim().slice(0, 80) || 'Technical Interview';
    const jd = await cvClient.createJd({ title, rawText }, { signal });
    return jd.jdId;
  }

  return {
    createSession: (input, opts) =>
      call(async () => {
        const signal = opts?.signal;
        const [cvId, jdId] = await Promise.all([
          ensureCvId(input.cvText, input.topic, signal),
          ensureJdId(input.jobDescription, input.topic, signal),
        ]);
        let res;
        try {
          res = await client.startSession({ cvId, jdId }, { signal });
        } catch (err) {
          const connectErr = ConnectError.from(err);
          if (connectErr.code === Code.FailedPrecondition) {
            const detail = connectErr.rawMessage.trim();
            const message = detail
              ? `Chủ đề này chưa có câu hỏi trong ngân hàng: ${detail}. Hãy chọn chủ đề khác.`
              : 'Chủ đề này chưa có câu hỏi trong ngân hàng. Hãy chọn chủ đề khác.';
            throw new ApiError('INVALID_ARGUMENT', message);
          }
          throw err;
        }
        const firstCard = res.firstQuestion ? toCard(res.firstQuestion) : undefined;
        if (firstCard) openingCards.set(res.sessionId, firstCard);
        turnCounters.set(res.sessionId, 0);
        const now = new Date().toISOString();
        return {
          id: res.sessionId,
          mode: input.mode,
          status: 'IN_PROGRESS',
          title: input.topic || `${input.mode.toLowerCase()} session`,
          maxTurns: input.maxTurns ?? 0,
          turnsAsked: 0,
          stateVersion: 1,
          createdAt: now,
        } satisfies Session;
      }),

    startSession: (sessionId, opts) =>
      call(async () => {
        const cached = openingCards.get(sessionId);
        const res = await client.getSession({ sessionId }, { signal: opts?.signal });
        const mode = res.jdId ? 'JD' : res.cvId ? 'PERSONALIZED' : 'TOPIC';
        const session: Session = {
          id: res.sessionId || sessionId,
          mode,
          status: res.status === PbSessionStatus.COMPLETED ? 'COMPLETED' : 'IN_PROGRESS',
          title: `${mode.toLowerCase()} session`,
          maxTurns: 0,
          turnsAsked: res.turnCount,
          stateVersion: res.turnCount + 1,
          createdAt: timestampToIso(res.startedAt),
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
        const turnNo = (turnCounters.get(input.sessionId) ?? 0) + 1;
        turnCounters.set(input.sessionId, turnNo);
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
      const action = res.isCompleted
        ? 'stop'
        : res.nextQuestion
          ? toNextAction(res.nextQuestion.policyAction)
          : 'advance';
      const score = res.grading?.updatedScore ? toScorePercent(res.grading.updatedScore.mean) : undefined;
      const sources = (res.grading?.retrievedSources ?? []).map(toSource);
      yield {
        type: 'next',
        action,
        reason: res.isCompleted ? 'Session completed.' : `Next action: ${action}`,
        card: res.nextQuestion ? toCard(res.nextQuestion) : undefined,
        stateVersion: turnNo + 1,
        score,
        sources,
      };
    },

    endSession: (sessionId, opts) =>
      call(async () => {
        await client.endSession({ sessionId, reason: 'ended by candidate' }, { signal: opts?.signal });
        return {
          id: sessionId,
          mode: 'TOPIC',
          status: 'COMPLETED',
          title: 'Interview session',
          maxTurns: 0,
          turnsAsked: turnCounters.get(sessionId) ?? 0,
          stateVersion: 0,
          createdAt: new Date().toISOString(),
        };
      }),

    getSession: (sessionId, opts) =>
      call(async () => {
        const res = await client.getSession({ sessionId }, { signal: opts?.signal });
        const mode = res.jdId ? 'JD' : res.cvId ? 'PERSONALIZED' : 'TOPIC';
        const session: Session = {
          id: res.sessionId || sessionId,
          mode,
          status: res.status === PbSessionStatus.COMPLETED ? 'COMPLETED' : 'IN_PROGRESS',
          title: `${mode.toLowerCase()} session`,
          maxTurns: 0,
          turnsAsked: res.turnCount,
          stateVersion: res.turnCount + 1,
          createdAt: timestampToIso(res.startedAt),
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

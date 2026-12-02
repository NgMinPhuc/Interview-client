import { createClient, type Client, type Transport } from '@connectrpc/connect';
import {
  InterviewService,
  SessionStatus as PbSessionStatus,
  type SubmitAnswerResponse,
} from '../../gen/interview/interview_pb';
import { ApiError } from '../errors';
import type { InterviewApi } from '../ports';
import type { Card, Session, SessionDetail, TurnEvent } from '../types';
import { call } from './errors';
import { toCard, toReport, toSession } from './interviewMappers';
import { nextPageToken, pageRequest, timestampToIso } from './mappers';

const DEFAULT_PAGE_SIZE = 20;

/** Adaptive interview sessions: `interview.InterviewService` over gRPC-web. */
export function createGrpcInterview(transport: Transport): InterviewApi {
  const client: Client<typeof InterviewService> = createClient(InterviewService, transport);

  const openingCards = new Map<string, Card>();
  const pendingTurnEvents = new Map<string, { res: SubmitAnswerResponse; turnNo: number }>();
  const turnCounters = new Map<string, number>();

  return {
    createSession: (input, opts) =>
      call(async () => {
        const res = await client.startSession({ cvId: '', jdId: '' }, { signal: opts?.signal });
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
      const nuggets = res.grading?.nuggets ?? [];
      const summary = nuggets.map((n) => n.nuggetText).filter(Boolean).join('; ');
      if (summary) {
        yield { type: 'feedback_delta', text: summary };
      }
      yield {
        type: 'next',
        action: res.isCompleted ? 'stop' : 'advance',
        reason: summary,
        card: res.nextQuestion ? toCard(res.nextQuestion) : undefined,
        stateVersion: turnNo + 1,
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

import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { InterviewService } from '../../gen/mydream/interview/v1/interview_pb';
import type { InterviewApi } from '../ports';
import type { TurnEvent } from '../types';
import { call, callStream } from './errors';
import { MODE_TO_PROTO, toCard, toReport, toSession, toTurn, toTurnEvent } from './mappers';

const EMPTY_CARD_ERROR = 'Server returned an empty question.';

export function createGrpcInterview(transport: Transport): InterviewApi {
  const client: Client<typeof InterviewService> = createClient(InterviewService, transport);

  return {
    createSession: (input, opts) =>
      call(async () => {
        const res = await client.createSession(
          {
            mode: MODE_TO_PROTO[input.mode],
            jobDescription: input.jobDescription ?? '',
            topic: input.topic ?? '',
            cvText: input.cvText ?? '',
            maxTurns: input.maxTurns ?? 0,
          },
          { signal: opts?.signal },
        );
        if (!res.session) throw new Error(EMPTY_CARD_ERROR);
        return toSession(res.session);
      }),

    startSession: (sessionId, opts) =>
      call(async () => {
        const res = await client.startSession({ sessionId }, { signal: opts?.signal });
        if (!res.session || !res.firstCard) throw new Error(EMPTY_CARD_ERROR);
        return { session: toSession(res.session), firstCard: toCard(res.firstCard) };
      }),

    submitAnswer: (input, opts) =>
      call(async () => {
        const res = await client.submitAnswer(
          { sessionId: input.sessionId, answer: input.answer, stateVersion: BigInt(input.stateVersion) },
          { signal: opts?.signal },
        );
        return { turnNo: res.turnNo };
      }),

    streamTurn: (input, opts) =>
      callStream(async function* (): AsyncIterable<TurnEvent> {
        for await (const e of client.streamTurn(input, { signal: opts?.signal })) {
          const event = toTurnEvent(e);
          if (event) yield event;
        }
      }),

    endSession: (sessionId, opts) =>
      call(async () => {
        const res = await client.endSession({ sessionId }, { signal: opts?.signal });
        if (!res.session) throw new Error(EMPTY_CARD_ERROR);
        return toSession(res.session);
      }),

    getSession: (sessionId, opts) =>
      call(async () => {
        const res = await client.getSession({ sessionId }, { signal: opts?.signal });
        if (!res.session) throw new Error(EMPTY_CARD_ERROR);
        return {
          session: toSession(res.session),
          turns: res.turns.map(toTurn),
          currentCard: res.currentCard ? toCard(res.currentCard) : undefined,
        };
      }),

    listSessions: (input, opts) =>
      call(async () => {
        const res = await client.listSessions(
          { pageSize: input?.pageSize ?? 0, cursor: input?.cursor ?? '' },
          { signal: opts?.signal },
        );
        return { items: res.sessions.map(toSession), nextCursor: res.nextCursor || undefined };
      }),

    getReport: (sessionId, opts) =>
      call(async () => {
        const res = await client.getReport({ sessionId }, { signal: opts?.signal });
        if (!res.report) throw new Error(EMPTY_CARD_ERROR);
        return toReport(res.report);
      }),
  };
}

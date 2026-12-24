import { describe, expect, it } from 'vitest';
import type { Card, Report, Session, SessionDetail } from '../../api/types';
import { INITIAL_CHAT_STATE, chatReducer } from './chatReducer';

const card1: Card = {
  cardId: 'card_1',
  skillId: 'go.concurrency',
  difficulty: 2,
  question: 'How do you stop a goroutine leak?',
};

const card2: Card = {
  cardId: 'card_2',
  skillId: 'postgres.indexing',
  difficulty: 3,
  question: 'When does Postgres ignore an index?',
};

const baseSession: Session = {
  id: 'ses_1',
  mode: 'TOPIC',
  status: 'IN_PROGRESS',
  title: 'topic: go',
  maxTurns: 3,
  turnsAsked: 1,
  stateVersion: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('chatReducer', () => {
  it('starts a session and sets firstCard and stateVersion', () => {
    const state = chatReducer(INITIAL_CHAT_STATE, {
      type: 'SESSION_STARTED',
      session: baseSession,
      firstCard: card1,
    });

    expect(state.session).toEqual(baseSession);
    expect(state.currentCard).toEqual(card1);
    expect(state.stateVersion).toBe(2);
    expect(state.turns).toEqual([]);
    expect(state.phase).toBe('idle');
  });

  it('handles full turn lifecycle: submit -> stream -> feedback_delta -> next(advance)', () => {
    let state = chatReducer(INITIAL_CHAT_STATE, {
      type: 'SESSION_STARTED',
      session: baseSession,
      firstCard: card1,
    });

    state = chatReducer(state, { type: 'SUBMIT_START' });
    expect(state.phase).toBe('submitting');

    state = chatReducer(state, { type: 'STREAM_START', turnNo: 1, answer: 'Use context' });
    expect(state.phase).toBe('streaming');
    expect(state.currentCard).toBeNull();
    expect(state.streamingTurnNo).toBe(1);
    expect(state.turns).toHaveLength(1);
    expect(state.turns[0]?.status).toBe('EVALUATING');

    state = chatReducer(state, { type: 'FEEDBACK_DELTA', text: 'Covered: ' });
    state = chatReducer(state, { type: 'FEEDBACK_DELTA', text: 'context.' });
    expect(state.streamingFeedback).toBe('Covered: context.');

    state = chatReducer(state, {
      type: 'TURN_NEXT',
      event: {
        type: 'next',
        action: 'advance',
        reason: 'Moving to the next skill.',
        card: card2,
        stateVersion: 4,
      },
    });

    expect(state.phase).toBe('idle');
    expect(state.streamingTurnNo).toBeNull();
    expect(state.streamingFeedback).toBe('');
    expect(state.currentCard).toEqual(card2);
    expect(state.stateVersion).toBe(4);
    expect(state.session?.status).toBe('IN_PROGRESS');
    expect(state.session?.turnsAsked).toBe(2);
    expect(state.turns[0]?.status).toBe('DONE');
    expect(state.turns[0]?.feedback).toBe('Covered: context.');
    expect(state.turns[0]?.next).toEqual({ action: 'advance', reason: 'Moving to the next skill.' });
  });

  it('completes session on next(stop)', () => {
    let state = chatReducer(INITIAL_CHAT_STATE, {
      type: 'SESSION_STARTED',
      session: baseSession,
      firstCard: card1,
    });
    state = chatReducer(state, { type: 'STREAM_START', turnNo: 1, answer: 'Use context' });
    state = chatReducer(state, { type: 'FEEDBACK_DELTA', text: 'Good.' });
    state = chatReducer(state, {
      type: 'TURN_NEXT',
      event: {
        type: 'next',
        action: 'stop',
        reason: 'Turn limit reached.',
        stateVersion: 4,
      },
    });

    expect(state.session?.status).toBe('COMPLETED');
    expect(state.currentCard).toBeNull();
    expect(state.turns[0]?.next?.action).toBe('stop');
  });

  it('loads session detail and filters out ASKED turn from completed turns list', () => {
    const detail: SessionDetail = {
      session: { ...baseSession, turnsAsked: 2, stateVersion: 4 },
      turns: [
        {
          turnNo: 1,
          card: card1,
          answer: 'Use context',
          feedback: 'Covered: context.',
          status: 'DONE',
          sources: [{ chunkId: 'c1', title: 'Go Docs', headingPath: 'Context', snippet: 'ctx.Done()' }],
        },
        {
          turnNo: 2,
          card: card2,
          answer: '',
          feedback: '',
          status: 'ASKED',
          sources: [],
        },
      ],
      currentCard: card2,
    };

    const state = chatReducer(INITIAL_CHAT_STATE, { type: 'LOAD_SUCCESS', detail });
    expect(state.turns).toHaveLength(1);
    expect(state.turns[0]?.turnNo).toBe(1);
    expect(state.currentCard).toEqual(card2);
    expect(state.stateVersion).toBe(4);
  });

  it('hydrates sources while preserving next metadata', () => {
    let state = chatReducer(INITIAL_CHAT_STATE, {
      type: 'SESSION_STARTED',
      session: baseSession,
      firstCard: card1,
    });
    state = chatReducer(state, { type: 'STREAM_START', turnNo: 1, answer: 'Use context' });
    state = chatReducer(state, { type: 'FEEDBACK_DELTA', text: 'Good.' });
    state = chatReducer(state, {
      type: 'TURN_NEXT',
      event: { type: 'next', action: 'probe', reason: 'Probing', card: card1, stateVersion: 4 },
    });

    const detail: SessionDetail = {
      session: { ...baseSession, turnsAsked: 2, stateVersion: 4 },
      turns: [
        {
          turnNo: 1,
          card: card1,
          answer: 'Use context',
          feedback: 'Good.',
          status: 'DONE',
          sources: [{ chunkId: 'c1', title: 'Go Docs', headingPath: 'Context', snippet: 'ctx.Done()' }],
        },
      ],
      currentCard: card1,
    };

    state = chatReducer(state, { type: 'HYDRATE_SOURCES', detail });
    expect(state.turns[0]?.sources).toHaveLength(1);
    expect(state.turns[0]?.next).toEqual({ action: 'probe', reason: 'Probing' });
  });

  it('handles SESSION_ENDED, REPORT_LOADED, ERROR, and RESET', () => {
    const report: Report = { sessionId: 'ses_1', skills: [] };
    let state = chatReducer(INITIAL_CHAT_STATE, {
      type: 'SESSION_STARTED',
      session: baseSession,
      firstCard: card1,
    });

    state = chatReducer(state, { type: 'ERROR', message: 'Network error' });
    expect(state.phase).toBe('idle');
    expect(state.error).toBe('Network error');

    state = chatReducer(state, {
      type: 'SESSION_ENDED',
      session: { ...baseSession, status: 'COMPLETED', stateVersion: 3 },
    });
    expect(state.session?.status).toBe('COMPLETED');
    expect(state.currentCard).toBeNull();

    state = chatReducer(state, { type: 'REPORT_LOADED', report });
    expect(state.report).toEqual(report);

    state = chatReducer(state, { type: 'RESET' });
    expect(state).toEqual(INITIAL_CHAT_STATE);
  });

  it('ignores HYDRATE_SOURCES for a different session and clears streamingFeedback on ERROR', () => {
    let state = chatReducer(INITIAL_CHAT_STATE, {
      type: 'SESSION_STARTED',
      session: baseSession,
      firstCard: card1,
    });
    state = chatReducer(state, { type: 'STREAM_START', turnNo: 1, answer: 'Use context' });
    state = chatReducer(state, { type: 'FEEDBACK_DELTA', text: 'Partial feedback' });

    const staleDetail: SessionDetail = {
      session: { ...baseSession, id: 'ses_other', stateVersion: 9 },
      turns: [],
    };
    const unchanged = chatReducer(state, { type: 'HYDRATE_SOURCES', detail: staleDetail });
    expect(unchanged).toBe(state);

    const errored = chatReducer(state, { type: 'ERROR', message: 'Stream interrupted' });
    expect(errored.phase).toBe('idle');
    expect(errored.streamingTurnNo).toBeNull();
    expect(errored.streamingFeedback).toBe('');
    expect(errored.error).toBe('Stream interrupted');
  });

  it('J6b: REPEAT-blocked turn keeps turnNo and turnsAsked unchanged, while second block counts as a turn without score', () => {
    let state = chatReducer(INITIAL_CHAT_STATE, {
      type: 'SESSION_STARTED',
      session: { ...baseSession, turnsAsked: 0 },
      firstCard: card1,
    });

    // First block (REPEAT): does not advance turnNo or turnsAsked, marks attempt 1
    state = chatReducer(state, { type: 'STREAM_START', turnNo: 1, answer: 'off-topic 1' });
    state = chatReducer(state, { type: 'FEEDBACK_DELTA', text: 'Answer was off-topic for the current question.' });
    state = chatReducer(state, {
      type: 'TURN_NEXT',
      event: {
        type: 'next',
        action: 'probe',
        reason: 'Next action: probe',
        card: card1,
        stateVersion: 2,
        score: 67,
        guardBlocked: true,
        repeat: true,
      },
    });

    expect(state.session?.turnsAsked).toBe(0);
    expect(state.turns).toHaveLength(1);
    expect(state.turns[0]?.turnNo).toBe(1);
    expect(state.turns[0]?.attempt).toBe(1);
    expect(state.turns[0]?.guardBlocked).toBe(true);
    expect(state.turns[0]?.score).toBeUndefined();
    expect(state.turns[0]?.next?.reason).toBe('Vui lòng trả lời lại câu hỏi hiện tại.');

    // Second block (counted, moves on to card2): keeps turnNo=1, increments turnsAsked=1, no score, plain skip reason
    state = chatReducer(state, { type: 'STREAM_START', turnNo: 2, answer: 'off-topic 2' });
    expect(state.turns).toHaveLength(2);
    expect(state.turns[1]?.turnNo).toBe(1);
    expect(state.streamingTurnNo).toBe(1);

    state = chatReducer(state, { type: 'FEEDBACK_DELTA', text: 'Answer was off-topic for the current question.' });
    state = chatReducer(state, {
      type: 'TURN_NEXT',
      event: {
        type: 'next',
        action: 'advance',
        reason: 'Next action: advance',
        card: card2,
        stateVersion: 3,
        score: 67,
        guardBlocked: true,
        repeat: false,
      },
    });

    expect(state.session?.turnsAsked).toBe(1);
    expect(state.turns[1]?.turnNo).toBe(1);
    expect(state.turns[1]?.attempt).toBeUndefined();
    expect(state.turns[1]?.guardBlocked).toBe(true);
    expect(state.turns[1]?.score).toBeUndefined();
    expect(state.turns[1]?.next?.reason).toBe('Câu hỏi được bỏ qua và vẫn tính là một lượt.');

    // Next answer advances to Turn 2
    state = chatReducer(state, { type: 'STREAM_START', turnNo: 3, answer: 'Use B-tree index' });
    expect(state.turns[2]?.turnNo).toBe(2);
    expect(state.streamingTurnNo).toBe(2);
  });
});

import { ApiError } from '../errors';
import type { InterviewApi } from '../ports';
import type { Report, Session, SessionMode, Turn, TurnEvent } from '../types';
import { currentUser, type MockDb } from './db';
import { throwIfAborted, wait } from './runtime';
import { MOCK_CARDS, toCard, type MockCard, type SeededSession } from './seed';

const DEFAULT_MAX_TURNS = 3;
const MAX_TURNS_LIMIT = 10;
const DEFAULT_PAGE_SIZE = 20;
/** Streaming deltas arrive faster than request round-trips. */
const DELTA_LATENCY_DIVISOR = 10;

const titleFor = (mode: SessionMode, text: string): string => {
  const label = mode.toLowerCase();
  const summary = text.trim().split('\n')[0]?.slice(0, 40) ?? '';
  return summary ? `${label}: ${summary.toLowerCase()}` : `${label} session`;
};

function cardById(cardId: string): MockCard {
  const card = MOCK_CARDS.find((c) => c.cardId === cardId);
  if (!card) throw new ApiError('INTERNAL', 'Unknown card.');
  return card;
}

/** Deterministic grading: a nugget is covered when its keyword appears in the answer. */
function grade(card: MockCard, answer: string) {
  const lower = answer.toLowerCase();
  const covered = card.nuggets.filter((n) => lower.includes(n.keyword));
  const missing = card.nuggets.filter((n) => !lower.includes(n.keyword));
  return { covered, missing, score: card.nuggets.length ? covered.length / card.nuggets.length : 0 };
}

function feedbackText(card: MockCard, answer: string): string {
  const { covered, missing } = grade(card, answer);
  const got = covered.length ? covered.map((n) => n.text).join('; ') : 'none of the key points';
  const gaps = missing.length ? ` Missing: ${missing.map((n) => n.text).join('; ')}.` : ' Nothing missing.';
  return `Covered: ${got}.${gaps}`;
}

export function createMockInterview(db: MockDb): InterviewApi {
  const { runtime } = db;

  function ownedSession(sessionId: string): SeededSession {
    const owner = currentUser(db);
    const found = db.sessions.get(sessionId);
    // Not found and not owned look identical on purpose (no object-level info leak).
    if (!found || found.ownerId !== owner.id) throw new ApiError('NOT_FOUND', 'Session not found.');
    return found;
  }

  const lastTurn = (s: SeededSession): Turn | undefined => s.turns[s.turns.length - 1];

  function pickCard(s: SeededSession, index: number): MockCard {
    const asked = new Set(s.turns.map((t) => t.card.cardId));
    const fresh = MOCK_CARDS.filter((c) => !asked.has(c.cardId));
    const pool = fresh.length ? fresh : MOCK_CARDS;
    return pool[index % pool.length]!;
  }

  function askCard(s: SeededSession, card: MockCard): void {
    s.turns.push({ turnNo: s.turns.length + 1, card: toCard(card), answer: '', feedback: '', status: 'ASKED', sources: card.sources });
    s.session.turnsAsked = s.turns.length;
    s.session.stateVersion += 1;
  }

  return {
    async createSession(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const owner = currentUser(db);
      const maxTurns = input.maxTurns || DEFAULT_MAX_TURNS;
      if (maxTurns < 1 || maxTurns > MAX_TURNS_LIMIT) {
        throw new ApiError('INVALID_ARGUMENT', `Turns must be between 1 and ${MAX_TURNS_LIMIT}.`);
      }
      if (input.mode === 'TOPIC' && !input.topic?.trim()) throw new ApiError('INVALID_ARGUMENT', 'Pick a topic.');
      if (input.mode !== 'TOPIC' && !input.jobDescription?.trim()) {
        throw new ApiError('INVALID_ARGUMENT', 'Paste a job description.');
      }
      const session: Session = {
        id: runtime.newId('ses'),
        mode: input.mode,
        status: 'READY',
        title: titleFor(input.mode, input.topic ?? input.jobDescription ?? ''),
        maxTurns,
        turnsAsked: 0,
        stateVersion: 1,
        createdAt: runtime.now().toISOString(),
      };
      db.sessions.set(session.id, { ownerId: owner.id, session, turns: [] });
      return { ...session };
    },

    async startSession(sessionId, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const s = ownedSession(sessionId);
      if (s.session.status !== 'READY') throw new ApiError('INVALID_ARGUMENT', 'Session already started.');
      const card = pickCard(s, 0);
      askCard(s, card);
      s.session.status = 'IN_PROGRESS';
      return { session: { ...s.session }, firstCard: toCard(card) };
    },

    async submitAnswer(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const s = ownedSession(input.sessionId);
      const turn = lastTurn(s);
      if (s.session.status !== 'IN_PROGRESS' || turn?.status !== 'ASKED') {
        throw new ApiError('INVALID_ARGUMENT', 'No question is waiting for an answer.');
      }
      if (input.stateVersion !== s.session.stateVersion) {
        throw new ApiError('INVALID_ARGUMENT', 'Out of date. Reload the session and answer again.');
      }
      if (!input.answer.trim()) throw new ApiError('INVALID_ARGUMENT', 'Type an answer first.');
      turn.answer = input.answer;
      turn.status = 'EVALUATING';
      s.session.status = 'EVALUATING';
      s.session.stateVersion += 1;
      return { turnNo: turn.turnNo };
    },

    async *streamTurn(input, opts) {
      const signal = opts?.signal;
      await wait(runtime.latencyMs, signal);
      const s = ownedSession(input.sessionId);
      const turn = s.turns.find((t) => t.turnNo === input.turnNo);
      if (!turn || turn.status === 'ASKED') throw new ApiError('NOT_FOUND', 'Turn has no answer yet.');
      const card = cardById(turn.card.cardId);
      const text = turn.status === 'DONE' ? turn.feedback : feedbackText(card, turn.answer);
      const words = text.split(' ');
      for (const [i, word] of words.entries()) {
        await wait(Math.floor(runtime.latencyMs / DELTA_LATENCY_DIVISOR), signal);
        yield { type: 'feedback_delta', text: i === 0 ? word : ` ${word}` } satisfies TurnEvent;
      }
      throwIfAborted(signal);
      const key = `${s.session.id}:${turn.turnNo}`;
      if (turn.status !== 'DONE') {
        turn.feedback = text;
        turn.status = 'DONE';
        db.nextEvents.set(key, finishTurn(s, turn));
      }
      yield db.nextEvents.get(key)!;
    },

    async endSession(sessionId, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const s = ownedSession(sessionId);
      s.session.status = 'COMPLETED';
      s.session.stateVersion += 1;
      return { ...s.session };
    },

    async getSession(sessionId, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const s = ownedSession(sessionId);
      const turn = lastTurn(s);
      const waiting = turn?.status === 'ASKED' && s.session.status === 'IN_PROGRESS';
      return {
        session: { ...s.session },
        turns: s.turns.map((t) => ({ ...t })),
        currentCard: waiting ? turn.card : undefined,
      };
    },

    async listSessions(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const owner = currentUser(db);
      const size = Math.min(input?.pageSize || DEFAULT_PAGE_SIZE, 100);
      const offset = Number(input?.cursor ?? 0) || 0;
      const mine = [...db.sessions.values()]
        .filter((s) => s.ownerId === owner.id)
        .map((s) => ({ ...s.session }))
        .reverse();
      const items = mine.slice(offset, offset + size);
      const next = offset + size;
      return { items, nextCursor: next < mine.length ? String(next) : undefined };
    },

    async getReport(sessionId, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const s = ownedSession(sessionId);
      if (s.session.status !== 'COMPLETED') throw new ApiError('NOT_FOUND', 'The report is not ready yet.');
      return buildReport(s);
    },
  };

  function finishTurn(s: SeededSession, turn: Turn): TurnEvent {
    const done = s.turns.length >= s.session.maxTurns;
    if (done) {
      s.session.status = 'COMPLETED';
      s.session.stateVersion += 1;
      return { type: 'next', action: 'stop', reason: 'Đã đạt giới hạn số lượt.', stateVersion: s.session.stateVersion };
    }
    const grading = grade(cardById(turn.card.cardId), turn.answer);
    const probe = grading.missing.length > 0 && grading.score < 0.5;
    const card = probe ? cardById(turn.card.cardId) : pickCard(s, s.turns.length);
    s.session.status = 'IN_PROGRESS';
    askCard(s, card);
    const reason = probe ? 'Còn thiếu ý chính; hỏi sâu hơn cùng kỹ năng.' : 'Chuyển sang kỹ năng tiếp theo.';
    return { type: 'next', action: probe ? 'probe' : 'advance', reason, card: toCard(card), stateVersion: s.session.stateVersion };
  }

  function buildReport(s: SeededSession): Report {
    const bySkill = new Map<string, Turn[]>();
    for (const t of s.turns.filter((x) => x.status === 'DONE')) {
      bySkill.set(t.card.skillId, [...(bySkill.get(t.card.skillId) ?? []), t]);
    }
    return {
      sessionId: s.session.id,
      skills: [...bySkill.entries()].map(([skillId, turns]) => {
        const grades = turns.map((t) => grade(cardById(t.card.cardId), t.answer));
        const covered = grades.flatMap((g) => g.covered.map((n) => n.text));
        const missing = grades.flatMap((g) => g.missing.map((n) => n.text));
        const total = covered.length + missing.length;
        return {
          skillId,
          score: total ? Math.round((covered.length / total) * 100) : 0,
          covered,
          missing,
          citations: turns.flatMap((t) => t.sources),
          toReview: missing.length ? turns.flatMap((t) => t.sources.map((src) => src.title)) : [],
        };
      }),
    };
  }
}


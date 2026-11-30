import { timestampDate, type Timestamp } from '@bufbuild/protobuf/wkt';
import { ApiError } from '../errors';
import * as pb from '../../gen/mydream/interview/v1/interview_pb';
import { UserStatus as PbUserStatus } from '../../gen/identity/common_pb';
import type {
  Card,
  NextAction,
  Report,
  Session,
  SessionMode,
  SessionStatus,
  SkillReport,
  Source,
  Turn,
  TurnEvent,
  TurnStatus,
  User,
} from '../types';

const MODE_TO_DOMAIN: Partial<Record<pb.SessionMode, SessionMode>> = {
  [pb.SessionMode.PERSONALIZED]: 'PERSONALIZED',
  [pb.SessionMode.TOPIC]: 'TOPIC',
  [pb.SessionMode.JD]: 'JD',
};

export const MODE_TO_PROTO: Record<SessionMode, pb.SessionMode> = {
  PERSONALIZED: pb.SessionMode.PERSONALIZED,
  TOPIC: pb.SessionMode.TOPIC,
  JD: pb.SessionMode.JD,
};

const STATUS_TO_DOMAIN: Partial<Record<pb.SessionStatus, SessionStatus>> = {
  [pb.SessionStatus.PREPARING]: 'PREPARING',
  [pb.SessionStatus.READY]: 'READY',
  [pb.SessionStatus.IN_PROGRESS]: 'IN_PROGRESS',
  [pb.SessionStatus.EVALUATING]: 'EVALUATING',
  [pb.SessionStatus.REPORTING]: 'REPORTING',
  [pb.SessionStatus.COMPLETED]: 'COMPLETED',
};

const TURN_STATUS_TO_DOMAIN: Partial<Record<pb.TurnStatus, TurnStatus>> = {
  [pb.TurnStatus.ASKED]: 'ASKED',
  [pb.TurnStatus.EVALUATING]: 'EVALUATING',
  [pb.TurnStatus.DONE]: 'DONE',
  [pb.TurnStatus.RETRY]: 'RETRY',
};

const NEXT_ACTIONS: readonly NextAction[] = ['advance', 'probe', 'diagnose', 'switch', 'stop'];

const iso = (ts: Timestamp | undefined): string => (ts ? timestampDate(ts).toISOString() : '');

export function toCard(c: pb.Card): Card {
  return { cardId: c.cardId, skillId: c.skillId, difficulty: c.difficulty, question: c.question };
}

export function toSession(s: pb.Session): Session {
  const mode = MODE_TO_DOMAIN[s.mode] ?? 'TOPIC';
  return {
    id: s.id,
    mode,
    status: STATUS_TO_DOMAIN[s.status] ?? 'PREPARING',
    // The proto carries no title; derive a stable label from mode and creation date.
    title: `${mode.toLowerCase()} session ${iso(s.createdAt).slice(0, 10)}`.trim(),
    maxTurns: s.maxTurns,
    turnsAsked: s.progress?.turnsAsked ?? 0,
    stateVersion: Number(s.stateVersion),
    createdAt: iso(s.createdAt),
    failureCode: s.failureCode || undefined,
  };
}

export function toTurn(t: pb.Turn): Turn {
  return {
    turnNo: t.turnNo,
    card: t.card ? toCard(t.card) : { cardId: '', skillId: '', difficulty: 0, question: '' },
    answer: t.answer,
    feedback: t.feedback,
    status: TURN_STATUS_TO_DOMAIN[t.status] ?? 'ASKED',
    // Sources are not in interview.proto v1 yet; they will arrive via the report payload.
    sources: [],
  };
}

/** Returns null for heartbeats and unknown payloads so callers can skip them. */
export function toTurnEvent(e: pb.TurnEvent): TurnEvent | null {
  const p = e.payload;
  if (p.case === 'feedbackDelta') return { type: 'feedback_delta', text: p.value };
  if (p.case !== 'next') return null;
  const action = NEXT_ACTIONS.find((a) => a === p.value.action);
  if (!action) throw new ApiError('INTERNAL', 'Server error. Try again in a moment.');
  return {
    type: 'next',
    action,
    reason: p.value.reason,
    card: p.value.card ? toCard(p.value.card) : undefined,
    stateVersion: Number(p.value.stateVersion),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function toSource(v: unknown): Source[] {
  if (!isRecord(v)) return [];
  const str = (k: string) => (typeof v[k] === 'string' ? v[k] : '');
  return [{ chunkId: str('chunkId'), title: str('title'), headingPath: str('headingPath'), snippet: str('snippet') }];
}

/** The AI-generated report arrives as JSON text: validate shape at the boundary. */
export function toReport(r: pb.Report): Report {
  let raw: unknown;
  try {
    raw = JSON.parse(r.payloadJson);
  } catch {
    throw new ApiError('INTERNAL', 'The report could not be read. Try again later.');
  }
  const list = isRecord(raw) && Array.isArray(raw.skills) ? raw.skills : [];
  const skills: SkillReport[] = list.filter(isRecord).map((s) => ({
    skillId: typeof s.skillId === 'string' ? s.skillId : '',
    score: typeof s.score === 'number' ? s.score : 0,
    covered: strings(s.covered),
    missing: strings(s.missing),
    citations: Array.isArray(s.citations) ? s.citations.flatMap(toSource) : [],
    toReview: strings(s.toReview),
  }));
  return { sessionId: r.sessionId, skills };
}

export function userFromProfile(p: {
  userId: string;
  email: string;
  fullName: string;
  username: string;
  status: PbUserStatus;
  roles: string[];
  createdAt: string;
}): User {
  return {
    id: p.userId,
    email: p.email,
    fullName: p.fullName || p.username,
    role: p.roles.some((r) => r.toUpperCase().includes('ADMIN')) ? 'ADMIN' : 'CANDIDATE',
    status: p.status === PbUserStatus.ACTIVE ? 'ACTIVE' : 'DISABLED',
    createdAt: p.createdAt,
  };
}

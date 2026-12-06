/**
 * Pure mappers from the shared Interview / CV / ai.AdminService protos to domain types.
 */
import {
  CvPassageType,
  NuggetLabel,
  PolicyAction,
  type ChunkRef,
  type NuggetEvidence,
  type SkillReport as PbSkillReport,
} from '../../gen/common/common_pb';
import { SuggestionGuardStatus, type CvSuggestion as PbCvSuggestion } from '../../gen/cv/cv_service_pb';
import {
  SessionStatus as PbSessionStatus,
  type QuestionPrompt,
  type SessionReport,
  type SessionSummary,
} from '../../gen/interview/interview_pb';
import { BuildJobStatus, type AdminCard, type GetBuildJobResponse } from '../../gen/ai/admin_service_pb';
import type {
  BuildJob,
  Card,
  CvSuggestion,
  KbCard,
  NextAction,
  Report,
  Session,
  SessionMode,
  SessionStatus,
  SkillReport,
  Source,
} from '../types';
import { timestampToIso } from './mappers';

const ACTIONS: Partial<Record<PolicyAction, NextAction>> = {
  [PolicyAction.ADVANCE]: 'advance',
  [PolicyAction.PROBE]: 'probe',
  [PolicyAction.DIAGNOSE]: 'diagnose',
  [PolicyAction.SWITCH_SKILL]: 'switch',
  [PolicyAction.END_SESSION]: 'stop',
};

/** `repeat` has no UI equivalent; it is shown as another probe on the same card. */
export function toNextAction(a: PolicyAction): NextAction {
  return ACTIONS[a] ?? 'probe';
}

export function toSource(c: ChunkRef): Source {
  return { chunkId: c.chunkId, title: c.documentTitle, headingPath: c.headingPath, snippet: c.text };
}

/** The contract carries no difficulty, so it is 0. */
export function toCard(q: QuestionPrompt): Card {
  return { cardId: q.cardId, skillId: q.skillId, difficulty: 0, question: q.questionText };
}

const SESSION_STATUS: Partial<Record<PbSessionStatus, SessionStatus>> = {
  [PbSessionStatus.ACTIVE]: 'IN_PROGRESS',
  [PbSessionStatus.COMPLETED]: 'COMPLETED',
};

function modeOf(cvId: string, jdId: string): SessionMode {
  if (jdId) return 'JD';
  return cvId ? 'PERSONALIZED' : 'TOPIC';
}

/** Title, max turns and state version do not exist in the contract. */
export function toSession(s: SessionSummary): Session {
  const mode = modeOf(s.cvId, s.jdId);
  const startedAt = timestampToIso(s.startedAt);
  return {
    id: s.sessionId,
    mode,
    status: SESSION_STATUS[s.status] ?? 'PREPARING',
    title: `${mode.toLowerCase()} session ${startedAt.slice(0, 10)}`.trim(),
    maxTurns: 0,
    turnsAsked: s.turnCount,
    stateVersion: 0,
    createdAt: startedAt,
  };
}

const textsOf = (nuggets: NuggetEvidence[], ...labels: NuggetLabel[]): string[] =>
  nuggets.filter((n) => labels.includes(n.label)).map((n) => n.nuggetText);

/** Convert a Beta-distribution mean in [0, 1] (or already 0..100) to an integer percentage 0..100. */
export function toScorePercent(mean: number | undefined): number {
  if (mean === undefined || !Number.isFinite(mean)) return 0;
  const pct = mean <= 1 ? mean * 100 : mean;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function toSkillReport(s: PbSkillReport): SkillReport {
  return {
    skillId: s.skillId,
    score: toScorePercent(s.score?.mean),
    covered: textsOf(s.nuggets, NuggetLabel.COVERED),
    missing: textsOf(s.nuggets, NuggetLabel.MISSING, NuggetLabel.CONTRADICTED),
    citations: s.studyMaterials.map(toSource),
    toReview: textsOf(s.nuggets, NuggetLabel.PARTIAL),
  };
}

export function toReport(r: SessionReport): Report {
  return { sessionId: r.sessionId, skills: r.skills.map(toSkillReport) };
}

export function toCvSuggestion(s: PbCvSuggestion): CvSuggestion {
  return {
    section: CvPassageType[s.section]?.toLowerCase() ?? 'other',
    original: s.originalText,
    rewritten: s.suggestedText,
    sources: s.studyMaterials.map(toSource),
    verdict: s.guardStatus === SuggestionGuardStatus.PASSED ? 'PASS' : 'DOWNGRADED',
  };
}

export function toKbCard(c: AdminCard): KbCard {
  return {
    id: c.cardId,
    skillId: c.skillIds[0] ?? '',
    question: c.questionText,
    nuggets: c.nuggets.map((n) => n.text),
    status: c.rejected ? 'REJECTED' : 'ACTIVE',
    verified: c.nuggets.length > 0 && c.nuggets.every((n) => n.verified),
  };
}

const JOB_STATUS: Partial<Record<BuildJobStatus, BuildJob['status']>> = {
  [BuildJobStatus.QUEUED]: 'QUEUED',
  [BuildJobStatus.RUNNING]: 'RUNNING',
  [BuildJobStatus.COMPLETED]: 'DONE',
  [BuildJobStatus.FAILED]: 'FAILED',
};

export function toBuildJobStatus(s: BuildJobStatus): BuildJob['status'] {
  return JOB_STATUS[s] ?? 'QUEUED';
}

/** The job response has no skill list, so `skillIds` is empty. */
export function toBuildJob(j: GetBuildJobResponse): BuildJob {
  return {
    id: j.jobId,
    skillIds: [],
    status: toBuildJobStatus(j.status),
    progress: j.totalItems > 0 ? Math.min(j.processedItems / j.totalItems, 1) : 0,
    createdAt: timestampToIso(j.startedAt),
  };
}

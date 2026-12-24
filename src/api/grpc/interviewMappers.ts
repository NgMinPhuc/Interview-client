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
import {
  SuggestionGuardStatus,
  SuggestionKind,
  type CvSuggestion as PbCvSuggestion,
} from '../../gen/cv/cv_service_pb';
import {
  ReportView as PbReportView,
  SessionStatus as PbSessionStatus,
  type QuestionPrompt,
  type SessionReport,
  type SessionSummary,
} from '../../gen/interview/interview_pb';
import { BuildJobStatus, type AdminCard, type GetBuildJobResponse } from '../../gen/ai/admin_service_pb';
import type {
  AdminReport,
  AdminSessionStatus,
  AdminSessionSummary,
  BuildJob,
  Card,
  CvSuggestion,
  CvSuggestionKind,
  KbCard,
  NextAction,
  Report,
  ReportView,
  Session,
  SessionMode,
  SessionStatus,
  SkillReport,
  Source,
} from '../types';
import { TOPIC_JD_PREFIX } from './cv';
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

export const SESSION_META_STORAGE_KEY = 'mockterm.session.meta';
export const SESSION_MAX_TURNS_STORAGE_KEY = 'mockterm.session.maxTurns';

export interface StoredSessionMeta {
  mode: SessionMode;
  title: string;
}

export function readSessionMeta(sessionId: string): StoredSessionMeta | undefined {
  try {
    const raw = localStorage.getItem(SESSION_META_STORAGE_KEY);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, StoredSessionMeta>;
    return map[sessionId];
  } catch {
    return undefined;
  }
}

export function writeSessionMeta(sessionId: string, meta: StoredSessionMeta): void {
  try {
    const raw = localStorage.getItem(SESSION_META_STORAGE_KEY);
    const map: Record<string, StoredSessionMeta> = raw ? (JSON.parse(raw) as Record<string, StoredSessionMeta>) : {};
    map[sessionId] = meta;
    localStorage.setItem(SESSION_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage blocked: metadata will just not survive a reload.
  }
}

export function readSessionMaxTurns(sessionId: string): number {
  try {
    const raw = sessionStorage.getItem(SESSION_MAX_TURNS_STORAGE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    const val = map[sessionId];
    return typeof val === 'number' && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function writeSessionMaxTurns(sessionId: string, maxTurns: number): void {
  if (!maxTurns || maxTurns <= 0) return;
  try {
    const raw = sessionStorage.getItem(SESSION_MAX_TURNS_STORAGE_KEY);
    const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[sessionId] = maxTurns;
    sessionStorage.setItem(SESSION_MAX_TURNS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage blocked.
  }
}

export function fallbackSessionTitle(startedAt: string): string {
  if (!startedAt) return 'Phiên phỏng vấn';
  const d = new Date(startedAt);
  if (!Number.isNaN(d.getTime())) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `Phiên phỏng vấn ${year}-${month}-${day}`;
  }
  const datePart = startedAt.slice(0, 10);
  return datePart ? `Phiên phỏng vấn ${datePart}` : 'Phiên phỏng vấn';
}

export function sessionMetaFromJdTitle(
  jdTitle: string | undefined,
): { mode?: SessionMode; title: string } | undefined {
  const trimmed = jdTitle?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith(TOPIC_JD_PREFIX)) {
    const topic = trimmed.slice(TOPIC_JD_PREFIX.length).trim();
    return topic ? { mode: 'TOPIC', title: topic } : undefined;
  }
  // Server cannot distinguish JD from PERSONALIZED by JD title alone; leave mode unset.
  return { title: trimmed };
}

const JD_TITLE_LABEL_RE =
  /^(?:position|job\s+title|role|title|vị\s+trí(?:\s+tuyển\s+dụng)?|chức\s+danh)\s*[:：\-–—]\s*(.+)$/i;

const JD_SECTION_HEADING_RE =
  /^(?:who\s+we\s+are|about\s+(?:us|the\s+(?:company|role|team|opportunity)|our\s+(?:company|team)|\S+(?:\s+\S+)?)|an\s+overview\b|company\s+overview|our\s+(?:mission|team|company|values|culture)|overview|summary|introduction|job\s+description|what\s+(?:is\s+the\s+role|you(?:'ll|\s+will)\b|we(?:'re|\s+are)\s+looking\s+for|we\s+offer)|why\s+you(?:'ll|\s+will)\b|(?:key\s+|core\s+)?responsibilities|roles?\s*(?:&|and)\s*responsibilit(?:y|ies)|(?:minimum\s+|basic\s+|key\s+|core\s+|required\s+)?(?:requirements?|qualifications?|skills?)|nice\s+to\s+haves?|preferred(?:\s+(?:qualifications?|skills?))?|benefits(?:\s+and\s+perks)?|perks|the\s+(?:role|team|opportunity|community\s+you\s+will\s+join|difference\s+you\b|impact\s+you\b)|why\s+join\s+us|you\s+(?:should|may|might)\b|hiring\s+and\b|available\s+locations?\b|mô\s+tả\s+công\s+việc|giới\s+thiệu\b|yêu\s+cầu\b|trình\s+độ\b|quyền\s+lợi\b|phúc\s+lợi\b|nhiệm\s+vụ\b|trách\s+nhiệm\b|ứng\s+tuyển\b|thông\s+tin\s+chung|tổng\s+quan)\b/i;

const JD_METADATA_LINE_RE =
  /^(?:https?:\/\/|location|available\s+location|salary|compensation|department|company|workplace|employment\s+type|địa\s+điểm|mức\s+lương|công\s+ty|hình\s+thức|kinh\s+nghiệm)\s*[:：]/i;

const JD_SENTENCE_START_RE =
  /^(?:we\s+(?:are|'re|build|enable|help)|as\s+(?:a|an|the)\s+|you\s+will\s+|at\s+[A-Z]|our\s+\w+\s+(?:is|are)\s+|in\s+this\s+role\b|join\s+us\b|ready\s+to\b|chúng\s+tôi\b|bạn\s+sẽ\b)/i;

const JD_TRAILING_SALARY_RE =
  /\s+[-–—|]\s*(?:offer\b|up\s+to\b|upto\b|lương\b|mức\s+lương\b|thu\s+nhập\b|salary\b|income\b).*$/i;

const JD_HIRING_PHRASE_RE =
  /\b(?:tìm\s+kiếm|tuyển\s+dụng|cần\s+tuyển|tuyển|is\s+hiring|hiring(?!\s+manager))\b\s*[:：\-–—]?\s*/i;

const RECRUITER_TITLE_RE = /^(?:chuyên\s+viên|nhân\s+viên|trưởng\s+phòng)\s+tuyển\s+dụng\b/i;

function stripLeadingTags(line: string): string {
  let cur = line.trim();
  while (cur.startsWith('[') || cur.startsWith('(')) {
    const close = cur[0] === '[' ? ']' : ')';
    const idx = cur.indexOf(close);
    if (idx === -1 || idx > 60) break;
    const rest = cur.slice(idx + 1).trim();
    if (!rest) return cur.slice(1, idx).trim();
    cur = rest;
  }
  return cur;
}

function normalizeJdTitleCandidate(line: string): string {
  let cur = stripLeadingTags(line);
  cur = cur.replace(JD_TRAILING_SALARY_RE, '').trim();
  if (!JD_SECTION_HEADING_RE.test(cur) && !RECRUITER_TITLE_RE.test(cur)) {
    const m = JD_HIRING_PHRASE_RE.exec(cur);
    if (m && m.index <= 60) {
      const after = cur.slice(m.index + m[0].length).trim();
      if (after.length > 0) {
        cur = after;
      }
    }
  }
  return cur;
}

function cleanJdLine(raw: string): string {
  return raw
    .trim()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^#+\s*/, '')
    .replace(/^[*_•▪◦–—-]+\s*/, '')
    .replace(/[*_]+$/, '')
    .trim();
}

function looksLikeJobTitle(line: string): boolean {
  if (line.length < 3 || line.length > 80) return false;
  const words = line.split(/\s+/);
  if (words.length > 8) return false;
  if (/[.!?;:…]$/.test(line) || /\.\s+/.test(line)) return false;
  if (/@/.test(line) || JD_METADATA_LINE_RE.test(line)) return false;
  if (JD_SECTION_HEADING_RE.test(line)) return false;
  if (JD_SENTENCE_START_RE.test(line)) return false;
  if (/^[\d\s/.-]+$/.test(line)) return false;
  return true;
}

/**
 * Extract a concise job title from raw JD text (English or Vietnamese).
 * Prefers explicitly labelled lines ("Position:", "Job title:", "Vị trí:"),
 * otherwise picks the first short, non-sentence, non-heading line near the top.
 * Returns empty string when no suitable title line is found.
 */
export function extractJdTitle(rawText: string | undefined): string {
  if (!rawText) return '';
  const lines = rawText
    .split('\n')
    .map(cleanJdLine)
    .filter(Boolean);

  for (const line of lines.slice(0, 30)) {
    const m = JD_TITLE_LABEL_RE.exec(line);
    if (!m) continue;
    const value = cleanJdLine(m[1] ?? '');
    if (value.length >= 2 && value.length <= 80 && !/\.\s+/.test(value)) {
      return value;
    }
  }

  for (const line of lines.slice(0, 5)) {
    const candidate = normalizeJdTitleCandidate(line);
    if (looksLikeJobTitle(candidate)) {
      return candidate;
    }
  }

  return '';
}

export function toSession(s: SessionSummary, jdTitle?: string): Session {
  const startedAt = timestampToIso(s.startedAt);
  const serverMeta = sessionMetaFromJdTitle(jdTitle);
  const storedMeta = readSessionMeta(s.sessionId);
  const serverMaxTurns = typeof s.maxTurns === 'number' && s.maxTurns > 0 ? s.maxTurns : 0;
  return {
    id: s.sessionId,
    mode: serverMeta?.mode ?? storedMeta?.mode,
    status: SESSION_STATUS[s.status] ?? 'PREPARING',
    title: serverMeta?.title || storedMeta?.title || fallbackSessionTitle(startedAt),
    maxTurns: serverMaxTurns > 0 ? serverMaxTurns : readSessionMaxTurns(s.sessionId),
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

export const REPORT_VIEW_TO_PROTO: Record<ReportView, PbReportView> = {
  USER: PbReportView.USER,
  ADMIN: PbReportView.ADMIN,
  RECRUITER: PbReportView.RECRUITER,
};

const PROTO_TO_REPORT_VIEW: Partial<Record<PbReportView, ReportView>> = {
  [PbReportView.USER]: 'USER',
  [PbReportView.ADMIN]: 'ADMIN',
  [PbReportView.RECRUITER]: 'RECRUITER',
};

export function toReportView(v: PbReportView, fallback: ReportView = 'USER'): ReportView {
  return PROTO_TO_REPORT_VIEW[v] ?? fallback;
}

export const ADMIN_STATUS_TO_PROTO: Record<AdminSessionStatus, PbSessionStatus> = {
  ACTIVE: PbSessionStatus.ACTIVE,
  COMPLETED: PbSessionStatus.COMPLETED,
};

function toAdminStatus(s: PbSessionStatus): AdminSessionStatus {
  return s === PbSessionStatus.COMPLETED ? 'COMPLETED' : 'ACTIVE';
}

export function toAdminSessionSummary(s: SessionSummary, userId: string): AdminSessionSummary {
  return {
    sessionId: s.sessionId,
    userId,
    cvId: s.cvId,
    jdId: s.jdId,
    status: toAdminStatus(s.status),
    turnCount: s.turnCount,
    overallScore: toScorePercent(s.overallScore),
    startedAt: timestampToIso(s.startedAt),
    completedAt: s.completedAt ? timestampToIso(s.completedAt) : undefined,
    userAdvice: s.userAdvice,
    recruiterSummary: s.recruiterSummary,
    adminNotes: s.adminNotes,
    disclaimer: s.disclaimer,
  };
}

export function toAdminReport(r: SessionReport, view: PbReportView, fallbackView: ReportView): AdminReport {
  return {
    sessionId: r.sessionId,
    view: toReportView(view, fallbackView),
    status: toAdminStatus(r.status),
    overallScore: toScorePercent(r.overallScore),
    skills: r.skills.map(toSkillReport),
    outOfKbSkills: r.outOfKbSkills.map((sk) => ({ skillId: sk.skillId, name: sk.name })),
    startedAt: timestampToIso(r.startedAt),
    completedAt: r.completedAt ? timestampToIso(r.completedAt) : undefined,
    userAdvice: r.userAdvice,
    recruiterSummary: r.recruiterSummary,
    adminNotes: r.adminNotes,
    disclaimer: r.disclaimer,
  };
}

const SUGGESTION_KIND: Partial<Record<SuggestionKind, CvSuggestionKind>> = {
  [SuggestionKind.REWRITE]: 'REWRITE',
  [SuggestionKind.ADD_FROM_EVIDENCE]: 'ADD_FROM_EVIDENCE',
  [SuggestionKind.STUDY_RECOMMENDATION]: 'STUDY_RECOMMENDATION',
};

export function toCvSuggestion(s: PbCvSuggestion): CvSuggestion {
  return {
    skillId: s.skillId || undefined,
    kind: SUGGESTION_KIND[s.kind],
    section: CvPassageType[s.section]?.toLowerCase() ?? 'other',
    original: s.originalText,
    rewritten: s.suggestedText,
    rationale: s.rationale || undefined,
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
  const status = toBuildJobStatus(j.status);
  // Items skipped because a skill already has enough cards are not counted as processed.
  const counted = j.totalItems > 0 ? Math.min(j.processedItems / j.totalItems, 1) : 0;
  return {
    id: j.jobId,
    skillIds: [],
    status,
    progress: status === 'DONE' ? 1 : counted,
    createdAt: timestampToIso(j.startedAt),
  };
}

/** Domain types, decoupled from protobuf. Mapped at the adapter boundary. */

export type Role = 'CANDIDATE' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'DISABLED';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds when the access token expires. */
  expiresAt: number;
}

export type SessionMode = 'PERSONALIZED' | 'TOPIC' | 'JD';

export type SessionStatus =
  | 'PREPARING'
  | 'READY'
  | 'IN_PROGRESS'
  | 'EVALUATING'
  | 'REPORTING'
  | 'COMPLETED';

export type TurnStatus = 'ASKED' | 'EVALUATING' | 'DONE' | 'RETRY';

export interface Session {
  id: string;
  mode?: SessionMode;
  status: SessionStatus;
  title: string;
  maxTurns: number;
  turnsAsked: number;
  stateVersion: number;
  createdAt: string;
  failureCode?: string;
}

export interface Card {
  cardId: string;
  skillId: string;
  difficulty: number;
  question: string;
}

export interface Source {
  chunkId: string;
  title: string;
  headingPath: string;
  snippet: string;
}

export interface Turn {
  turnNo: number;
  card: Card;
  answer: string;
  feedback: string;
  score?: number;
  status: TurnStatus;
  sources: Source[];
}

export type NextAction = 'advance' | 'probe' | 'diagnose' | 'switch' | 'stop';

export type TurnEvent =
  | { type: 'feedback_delta'; text: string }
  | {
      type: 'next';
      action: NextAction;
      reason: string;
      card?: Card;
      stateVersion: number;
      score?: number;
      sources?: Source[];
      guardBlocked?: boolean;
      repeat?: boolean;
    };

export interface SkillReport {
  skillId: string;
  score: number;
  covered: string[];
  missing: string[];
  citations: Source[];
  toReview: string[];
}

export interface Report {
  sessionId: string;
  skills: SkillReport[];
}

export type ReportView = 'USER' | 'ADMIN' | 'RECRUITER';

export type AdminSessionStatus = 'ACTIVE' | 'COMPLETED';

export interface AdminSessionSummary {
  sessionId: string;
  userId: string;
  cvId: string;
  jdId: string;
  status: AdminSessionStatus;
  turnCount: number;
  overallScore: number;
  startedAt: string;
  completedAt?: string;
  userAdvice: string;
  recruiterSummary: string;
  adminNotes: string;
  disclaimer: string;
}

export interface AdminReport {
  sessionId: string;
  view: ReportView;
  status: AdminSessionStatus;
  overallScore: number;
  skills: SkillReport[];
  outOfKbSkills: { skillId: string; name: string }[];
  startedAt: string;
  completedAt?: string;
  userAdvice: string;
  recruiterSummary: string;
  adminNotes: string;
  disclaimer: string;
}

export interface CvProfile {
  id: string;
  skills: { skillId: string; level: 'STRONG' | 'PARTIAL' | 'GAP' }[];
  gaps: string[];
  updatedAt: string;
  activeJd?: { id: string; title: string };
}

export interface DeleteAllCvsResult {
  deletedCount: number;
  failedIds: string[];
  errorMessage?: string;
}

export type CvSuggestionKind = 'REWRITE' | 'ADD_FROM_EVIDENCE' | 'STUDY_RECOMMENDATION';

export interface CvSuggestion {
  skillId?: string;
  kind?: CvSuggestionKind;
  section: string;
  original: string;
  rewritten: string;
  rationale?: string;
  sources: Source[];
  verdict: 'PASS' | 'DOWNGRADED';
}

export interface KbCard {
  id: string;
  skillId: string;
  question: string;
  nuggets: string[];
  status: 'ACTIVE' | 'REJECTED';
  verified: boolean;
}

export interface BuildJob {
  id: string;
  skillIds: string[];
  status: 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED';
  /** 0..1 */
  progress: number;
  createdAt: string;
}

export interface DocumentInput {
  title: string;
  contentMarkdown: string;
  sourceUrl?: string;
  license: string;
  attribution: string;
  hintSkillIds?: string[];
}

export interface IngestDocumentsResult {
  jobId: string;
  status: BuildJob['status'];
  documentsAccepted: number;
}

export interface AdminStats {
  users: number;
  sessions?: number;
  activeCards: number;
  rejectedCards: number;
  runningJobs: number;
}

export interface CreateSessionInput {
  mode: SessionMode;
  jobDescription?: string;
  topic?: string;
  cvText?: string;
  cvId?: string;
  maxTurns?: number;
}

export interface SessionDetail {
  session: Session;
  turns: Turn[];
  currentCard?: Card;
}

export interface Page<T> {
  items: T[];
  nextCursor?: string;
  totalSize?: number;
  partial?: boolean;
}

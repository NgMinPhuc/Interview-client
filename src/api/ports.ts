import type {
  AdminReport,
  AdminSessionStatus,
  AdminSessionSummary,
  AdminStats,
  AuthTokens,
  BuildJob,
  Card,
  CreateSessionInput,
  CvProfile,
  CvSuggestion,
  DeleteAllCvsResult,
  DocumentInput,
  IngestDocumentsResult,
  KbCard,
  Page,
  Report,
  ReportView,
  Role,
  Session,
  SessionDetail,
  TurnEvent,
  User,
  UserStatus,
} from './types';

/** Every port method accepts an optional AbortSignal for cancellation. */
export interface CallOptions {
  signal?: AbortSignal;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
}

export interface AuthApi {
  /** Creates the account and signs in: the server returns tokens with the new user. */
  register(input: RegisterInput, opts?: CallOptions): Promise<{ tokens: AuthTokens; user: User }>;
  login(email: string, password: string, opts?: CallOptions): Promise<{ tokens: AuthTokens; user: User }>;
  refresh(refreshToken: string, opts?: CallOptions): Promise<AuthTokens>;
  logout(tokens: { accessToken: string; refreshToken: string }, opts?: CallOptions): Promise<void>;
  /** Uses the access token supplied to the api via the token getter. */
  getMe(opts?: CallOptions): Promise<User>;
  updateProfile(input: { displayName: string }, opts?: CallOptions): Promise<User>;
  deleteAccount(password: string, opts?: CallOptions): Promise<void>;
}

export interface InterviewApi {
  createSession(input: CreateSessionInput, opts?: CallOptions): Promise<Session>;
  startSession(sessionId: string, opts?: CallOptions): Promise<{ session: Session; firstCard: Card }>;
  submitAnswer(
    input: { sessionId: string; answer: string; stateVersion: number },
    opts?: CallOptions,
  ): Promise<{ turnNo: number }>;
  streamTurn(
    input: { sessionId: string; turnNo: number },
    opts?: CallOptions,
  ): AsyncIterable<TurnEvent>;
  endSession(sessionId: string, opts?: CallOptions): Promise<Session>;
  getSession(sessionId: string, opts?: CallOptions): Promise<SessionDetail>;
  listSessions(input?: { pageSize?: number; cursor?: string }, opts?: CallOptions): Promise<Page<Session>>;
  getReport(sessionId: string, opts?: CallOptions): Promise<Report>;
}

export interface CvApi {
  uploadCv(input: { text: string } | { file: File }, opts?: CallOptions): Promise<CvProfile>;
  createJd(text: string, opts?: CallOptions): Promise<{ jdId: string; title?: string }>;
  getProfile(opts?: CallOptions & { jdId?: string; jdTitle?: string }): Promise<CvProfile | null>;
  deleteAllCvs(opts?: CallOptions): Promise<DeleteAllCvsResult>;
  /** The latest saved run for a CV and JD; empty when none has finished. Costs no model call. */
  listSuggestions(input: { cvId: string; jdId: string }, opts?: CallOptions): Promise<CvSuggestion[]>;
  suggestImprovements(
    input: { jdId?: string },
    opts?: CallOptions,
  ): AsyncIterable<CvSuggestion>;
}

export interface CardFilter {
  skillId?: string;
  status?: KbCard['status'];
  pageSize?: number;
  cursor?: string;
}

export interface AdminApi {
  listUsers(input?: { search?: string }, opts?: CallOptions): Promise<User[]>;
  setRole(userId: string, role: Role, opts?: CallOptions): Promise<User>;
  setStatus(userId: string, status: UserStatus, opts?: CallOptions): Promise<User>;
  listCards(filter?: CardFilter, opts?: CallOptions): Promise<Page<KbCard>>;
  rejectCard(cardId: string, opts?: CallOptions): Promise<KbCard>;
  listBuildJobs(opts?: CallOptions): Promise<BuildJob[]>;
  startBuildJob(skillIds: string[], opts?: CallOptions): Promise<BuildJob>;
  ingestDocuments(docs: DocumentInput[], opts?: CallOptions): Promise<IngestDocumentsResult>;
  getStats(opts?: CallOptions): Promise<AdminStats>;
  listUserSessions(
    input: { userId: string; status?: AdminSessionStatus; pageSize?: number; cursor?: string },
    opts?: CallOptions,
  ): Promise<Page<AdminSessionSummary>>;
  getAdminReport(input: { sessionId: string; view: ReportView }, opts?: CallOptions): Promise<AdminReport>;
}

export interface Api {
  auth: AuthApi;
  interview: InterviewApi;
  cv: CvApi;
  admin: AdminApi;
}

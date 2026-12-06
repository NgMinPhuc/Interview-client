import type { AuthApi, CvApi, InterviewApi } from '../ports';
import type { TokenStore } from '../tokenStore';
import { createGrpcAdminUsers, type AdminUsersApi } from './admin';
import { createGrpcAuth } from './auth';
import { createGrpcCv } from './cv';
import { createGrpcAdminSessions, createGrpcInterview, type AdminSessionsApi } from './interview';
import { createGrpcAdminKb, type AdminKbApi } from './kb';
import { createTransport } from './transport';

/** All gRPC-web ports backed by Identity, Interview, CV, and AI Admin services. */
export interface GrpcApi {
  auth: AuthApi;
  adminUsers: AdminUsersApi;
  adminSessions: AdminSessionsApi;
  interview: InterviewApi;
  cv: CvApi;
  kb: AdminKbApi;
}

export function createGrpcApi(baseUrl: string, tokens: TokenStore): GrpcApi {
  const transport = createTransport(baseUrl, tokens);
  return {
    auth: createGrpcAuth(transport),
    adminUsers: createGrpcAdminUsers(transport),
    adminSessions: createGrpcAdminSessions(transport),
    interview: createGrpcInterview(transport),
    cv: createGrpcCv(transport),
    kb: createGrpcAdminKb(transport),
  };
}

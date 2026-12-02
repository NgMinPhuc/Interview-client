import type { AuthApi, CvApi, InterviewApi } from '../ports';
import type { TokenStore } from '../tokenStore';
import { createGrpcAdminUsers, type AdminUsersApi } from './admin';
import { createGrpcAuth } from './auth';
import { createGrpcCv } from './cv';
import { createGrpcInterview } from './interview';
import { createGrpcAdminKb, type AdminKbApi } from './kb';
import { createTransport } from './transport';

/** All gRPC-web ports backed by Identity, Interview, CV, and AI Admin services. */
export interface GrpcApi {
  auth: AuthApi;
  adminUsers: AdminUsersApi;
  interview: InterviewApi;
  cv: CvApi;
  kb: AdminKbApi;
}

export function createGrpcApi(baseUrl: string, tokens: TokenStore): GrpcApi {
  const transport = createTransport(baseUrl, tokens);
  return {
    auth: createGrpcAuth(transport),
    adminUsers: createGrpcAdminUsers(transport),
    interview: createGrpcInterview(transport),
    cv: createGrpcCv(transport),
    kb: createGrpcAdminKb(transport),
  };
}

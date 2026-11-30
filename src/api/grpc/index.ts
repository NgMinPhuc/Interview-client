import type { AdminApi, AuthApi, InterviewApi } from '../ports';
import type { TokenStore } from '../tokenStore';
import { createGrpcAdmin } from './admin';
import { createGrpcAuth } from './auth';
import { createGrpcInterview } from './interview';
import { createTransport } from './transport';

export interface GrpcApi {
  auth: AuthApi;
  interview: InterviewApi;
  admin: (kb: AdminApi) => AdminApi;
}

export function createGrpcApi(baseUrl: string, tokens: TokenStore): GrpcApi {
  const transport = createTransport(baseUrl, tokens);
  return {
    auth: createGrpcAuth(transport, tokens),
    interview: createGrpcInterview(transport),
    admin: (kb) => createGrpcAdmin(transport, kb),
  };
}

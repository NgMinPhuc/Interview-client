import type { AuthApi } from '../ports';
import type { TokenStore } from '../tokenStore';
import { createGrpcAdminUsers, type AdminUsersApi } from './admin';
import { createGrpcAuth } from './auth';
import { createTransport } from './transport';

/** Only the ports whose backend exists: Identity (auth + user admin). */
export interface GrpcApi {
  auth: AuthApi;
  adminUsers: AdminUsersApi;
}

export function createGrpcApi(baseUrl: string, tokens: TokenStore): GrpcApi {
  const transport = createTransport(baseUrl, tokens);
  return { auth: createGrpcAuth(transport), adminUsers: createGrpcAdminUsers(transport) };
}

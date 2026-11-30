import { createGrpcApi } from './grpc';
import { createDetachedMockApi, createMockApi } from './mock';
import { ADMIN_ID, DEV_ID } from './mock/seed';
import type { MockRuntime } from './mock/runtime';
import type { Api } from './ports';
import type { TokenStore } from './tokenStore';

export type ApiMode = 'mock' | 'grpc';

export interface ApiConfig {
  mode: ApiMode;
  /** Required when mode is 'grpc'. */
  baseUrl?: string;
  tokens: TokenStore;
  /** Mock-only: inject latency, clock and id generator. */
  mockRuntime?: Partial<MockRuntime>;
}

/** Validate Vite env at startup and fail fast with a readable message. */
export function readApiEnv(env: Record<string, string | undefined>): Pick<ApiConfig, 'mode' | 'baseUrl'> {
  const mode = env.VITE_API_MODE || 'mock';
  if (mode !== 'mock' && mode !== 'grpc') {
    throw new Error(`VITE_API_MODE must be 'mock' or 'grpc', got '${mode}'.`);
  }
  const baseUrl = env.VITE_API_BASE_URL;
  if (mode === 'grpc') {
    if (!baseUrl) throw new Error('VITE_API_BASE_URL is required when VITE_API_MODE=grpc.');
    try {
      new URL(baseUrl);
    } catch {
      throw new Error(`VITE_API_BASE_URL is not a valid URL: '${baseUrl}'.`);
    }
  }
  return { mode, baseUrl };
}

/** Composition root: the only place that chooses between mock and grpc adapters. */
export function createApi(config: ApiConfig): Api {
  if (config.mode === 'mock') {
    return createMockApi({ tokens: config.tokens, runtime: config.mockRuntime });
  }
  if (!config.baseUrl) throw new Error('baseUrl is required for grpc mode.');
  const grpc = createGrpcApi(config.baseUrl, config.tokens);
  // CV service and ai.AdminService have no proto yet: those ports stay mocked.
  return {
    auth: grpc.auth,
    interview: grpc.interview,
    cv: createDetachedMockApi(DEV_ID).cv,
    admin: grpc.admin(createDetachedMockApi(ADMIN_ID).admin),
  };
}

export type { Api } from './ports';
export * from './types';
export { ApiError, describeError, isApiError } from './errors';

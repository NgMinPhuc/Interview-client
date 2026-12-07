import { createGrpcApi } from './grpc';
import { createDetachedMockApi, createMockApi } from './mock';
import { ADMIN_ID, DEV_ID } from './mock/seed';
import type { MockRuntime } from './mock/runtime';
import type { Api } from './ports';
import type { TokenStore } from './tokenStore';

export type ApiMode = 'mock' | 'grpc';

/** Independently switchable backends. `kb` is ai.AdminService (cards, jobs, ingest, stats). */
export type PortName = 'auth' | 'adminUsers' | 'interview' | 'cv' | 'kb';

/** Ports that have a gRPC adapter. */
export const GRPC_PORTS: readonly PortName[] = ['auth', 'adminUsers', 'interview', 'cv', 'kb'];

const ALL_PORTS: readonly PortName[] = ['auth', 'adminUsers', 'interview', 'cv', 'kb'];

const PORT_ENV: Record<PortName, string> = {
  auth: 'VITE_API_MODE_AUTH',
  adminUsers: 'VITE_API_MODE_ADMIN_USERS',
  interview: 'VITE_API_MODE_INTERVIEW',
  cv: 'VITE_API_MODE_CV',
  kb: 'VITE_API_MODE_KB',
};

export interface ApiConfig {
  mode: ApiMode;
  /** Per-port backend; defaults to `mode` for ports with a gRPC adapter, mock otherwise. */
  ports?: Partial<Record<PortName, ApiMode>>;
  /** Required when any port is 'grpc'. */
  baseUrl?: string;
  tokens: TokenStore;
  /** Mock-only: inject latency, clock and id generator. */
  mockRuntime?: Partial<MockRuntime>;
}

function parseMode(name: string, value: string): ApiMode {
  if (value !== 'mock' && value !== 'grpc') throw new Error(`${name} must be 'mock' or 'grpc', got '${value}'.`);
  return value;
}

/** Resolve each port's backend. Asking for gRPC on a port without an adapter fails fast. */
export function resolvePorts(config: Pick<ApiConfig, 'mode' | 'ports'>): Record<PortName, ApiMode> {
  const resolved = {} as Record<PortName, ApiMode>;
  for (const port of ALL_PORTS) {
    const hasAdapter = GRPC_PORTS.includes(port);
    const wanted = config.ports?.[port] ?? (hasAdapter ? config.mode : 'mock');
    if (wanted === 'grpc' && !hasAdapter) {
      throw new Error(`Port '${port}' has no gRPC backend yet; keep it on 'mock'.`);
    }
    resolved[port] = wanted;
  }
  return resolved;
}

/** Validate Vite env at startup and fail fast with a readable message. */
export function readApiEnv(
  env: Record<string, string | undefined>,
): Pick<ApiConfig, 'mode' | 'baseUrl' | 'ports'> {
  const mode = parseMode('VITE_API_MODE', env.VITE_API_MODE || 'mock');
  const ports: Partial<Record<PortName, ApiMode>> = {};
  for (const port of ALL_PORTS) {
    const raw = env[PORT_ENV[port]];
    if (raw) ports[port] = parseMode(PORT_ENV[port], raw);
  }
  const resolved = resolvePorts({ mode, ports });
  const baseUrl = env.VITE_API_BASE_URL;
  if (Object.values(resolved).includes('grpc')) {
    if (!baseUrl) throw new Error('VITE_API_BASE_URL is required when any port uses grpc.');
    if (!baseUrl.startsWith('/')) {
      try {
        new URL(baseUrl);
      } catch {
        throw new Error(`VITE_API_BASE_URL is not a valid URL: '${baseUrl}'.`);
      }
    }
  }
  return { mode, baseUrl, ports };
}

/** Composition root: the only place that chooses between mock and grpc adapters per port. */
export function createApi(config: ApiConfig): Api {
  const ports = resolvePorts(config);
  const useGrpc = Object.values(ports).includes('grpc');
  if (!useGrpc) return createMockApi({ tokens: config.tokens, runtime: config.mockRuntime });
  if (!config.baseUrl) throw new Error('baseUrl is required for grpc mode.');
  const grpc = createGrpcApi(config.baseUrl, config.tokens);
  // Mocked ports run detached from the real session: their caller is a fixed seeded user.
  const candidate = createDetachedMockApi(DEV_ID);
  const admin = createDetachedMockApi(ADMIN_ID).admin;
  return {
    auth: ports.auth === 'grpc' ? grpc.auth : candidate.auth,
    interview: ports.interview === 'grpc' ? grpc.interview : candidate.interview,
    cv: ports.cv === 'grpc' ? grpc.cv : candidate.cv,
    admin: {
      ...admin,
      ...(ports.adminUsers === 'grpc' ? grpc.adminUsers : {}),
      ...(ports.interview === 'grpc' ? grpc.adminSessions : {}),
      ...(ports.kb === 'grpc' ? grpc.kb : {}),
    },
  };
}

export type { Api } from './ports';
export * from './types';
export { ApiError, describeError, isApiError } from './errors';

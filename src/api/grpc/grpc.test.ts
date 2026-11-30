import { Code, ConnectError } from '@connectrpc/connect';
import { describe, expect, it } from 'vitest';
import { createApi, GRPC_PORTS, readApiEnv, resolvePorts } from '../index';
import { createTokenStore } from '../tokenStore';
import { toApiError } from './errors';
import { authInterceptor } from './transport';

describe('toApiError', () => {
  it.each([
    [Code.Unauthenticated, 'UNAUTHENTICATED'],
    [Code.PermissionDenied, 'PERMISSION_DENIED'],
    [Code.NotFound, 'NOT_FOUND'],
    [Code.AlreadyExists, 'ALREADY_EXISTS'],
    [Code.Unavailable, 'UNAVAILABLE'],
    [Code.DataLoss, 'INTERNAL'],
  ])('maps connect code %s to %s', (code, expected) => {
    expect(toApiError(new ConnectError('boom', code)).code).toBe(expected);
  });

  it('does not leak internal server detail', () => {
    const err = toApiError(new ConnectError('NullPointerException at Foo.java:42', Code.Internal));
    expect(err.message).not.toContain('NullPointer');
  });

  it('keeps actionable detail for invalid arguments', () => {
    expect(toApiError(new ConnectError('email is malformed', Code.InvalidArgument)).message).toBe('email is malformed');
  });
});

describe('authInterceptor', () => {
  it('adds a bearer header when a token is held', async () => {
    const tokens = createTokenStore({ accessToken: 'abc', refreshToken: 'r', expiresAt: 1 });
    const header = new Headers();
    const next = (async (req: { header: Headers }) => req) as never;
    await authInterceptor(tokens)(next)({ header } as never);
    expect(header.get('Authorization')).toBe('Bearer abc');
  });
});

describe('readApiEnv', () => {
  it('defaults to mock', () => {
    expect(readApiEnv({})).toEqual({ mode: 'mock', baseUrl: undefined, ports: {} });
  });
  it('requires a valid base url in grpc mode', () => {
    expect(() => readApiEnv({ VITE_API_MODE: 'grpc' })).toThrow(/VITE_API_BASE_URL/);
    expect(() => readApiEnv({ VITE_API_MODE: 'grpc', VITE_API_BASE_URL: 'nope' })).toThrow(/not a valid URL/);
    expect(readApiEnv({ VITE_API_MODE: 'grpc', VITE_API_BASE_URL: 'http://localhost:8080' }).mode).toBe('grpc');
  });
  it('rejects unknown modes', () => {
    expect(() => readApiEnv({ VITE_API_MODE: 'soap' })).toThrow(/VITE_API_MODE/);
  });
});

describe('hybrid mode wiring', () => {
  it('switches only the ports with a gRPC adapter when mode is grpc', () => {
    expect(resolvePorts({ mode: 'grpc' })).toEqual({
      auth: 'grpc',
      adminUsers: 'grpc',
      interview: 'mock',
      cv: 'mock',
      kb: 'mock',
    });
    expect(GRPC_PORTS).toEqual(['auth', 'adminUsers']);
  });

  it('keeps every port mocked in mock mode', () => {
    expect(Object.values(resolvePorts({ mode: 'mock' }))).toEqual(['mock', 'mock', 'mock', 'mock', 'mock']);
  });

  it('allows a per-port override back to mock', () => {
    expect(resolvePorts({ mode: 'grpc', ports: { adminUsers: 'mock' } }).adminUsers).toBe('mock');
  });

  it('fails at startup when a port without a gRPC backend is set to grpc', () => {
    const env = { VITE_API_MODE_INTERVIEW: 'grpc', VITE_API_BASE_URL: 'http://localhost:8080' };
    expect(() => readApiEnv(env)).toThrow(/'interview' has no gRPC backend/);
  });

  it('rejects an unknown per-port mode', () => {
    expect(() => readApiEnv({ VITE_API_MODE_CV: 'soap' })).toThrow(/VITE_API_MODE_CV/);
  });

  it('requires a base url when a single port is switched to grpc', () => {
    expect(() => readApiEnv({ VITE_API_MODE_AUTH: 'grpc' })).toThrow(/VITE_API_BASE_URL/);
  });

  it('builds an Api whose interview, cv and kb ports stay on the mock', async () => {
    const api = createApi({ mode: 'grpc', baseUrl: 'http://localhost:8080', tokens: createTokenStore() });
    expect((await api.admin.listCards()).length).toBeGreaterThan(0);
    expect((await api.interview.listSessions()).items).toBeDefined();
    expect(await api.cv.getProfile()).toBeNull();
  });
});

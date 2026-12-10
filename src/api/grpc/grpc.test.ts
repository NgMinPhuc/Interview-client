import { Code, ConnectError, createClient } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import { describe, expect, it } from 'vitest';
import { IdentityService } from '../../gen/identity/identity_pb';
import { createApi, GRPC_PORTS, readApiEnv, resolvePorts } from '../index';
import { createTokenStore } from '../tokenStore';
import { toApiError } from './errors';
import { authInterceptor, wrapGrpcWebFetch } from './transport';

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

describe('wrapGrpcWebFetch', () => {
  it.each([
    ['empty trailer frame', new Uint8Array([0x80, 0, 0, 0, 0])],
    ['empty body', new Uint8Array(0)],
  ])('repairs Traefik trailers-only error with %s into INVALID_ARGUMENT', async (_label, body) => {
    const fakeFetch: typeof fetch = async () =>
      new Response(body, {
        status: 200,
        headers: {
          'content-type': 'application/grpc-web+proto',
          'grpc-status': '3',
          'grpc-message': encodeURIComponent('password must include an uppercase letter'),
        },
      });

    const transport = createGrpcWebTransport({
      baseUrl: 'http://localhost:8080',
      fetch: wrapGrpcWebFetch(fakeFetch),
    });
    const client = createClient(IdentityService, transport);

    let caught: unknown;
    try {
      await client.register({ email: 'a@b.com', password: 'weak', displayName: 'A' });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConnectError);
    const apiErr = toApiError(caught);
    expect(apiErr.code).toBe('INVALID_ARGUMENT');
    expect(apiErr.message).toBe('password must include an uppercase letter');
  });

  it('leaves normal OK responses untouched', async () => {
    const okRes = new Response(new Uint8Array([0, 0, 0, 0, 0]), {
      status: 200,
      headers: { 'content-type': 'application/grpc-web+proto' },
    });
    const wrapped = wrapGrpcWebFetch(async () => okRes);
    const result = await wrapped('http://localhost:8080/test');
    expect(result).toBe(okRes);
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
    expect(readApiEnv({ VITE_API_MODE: 'grpc', VITE_API_BASE_URL: '/' })).toMatchObject({
      mode: 'grpc',
      baseUrl: '/',
    });
  });
  it('rejects unknown modes', () => {
    expect(() => readApiEnv({ VITE_API_MODE: 'soap' })).toThrow(/VITE_API_MODE/);
  });
});

describe('hybrid mode wiring', () => {
  it('switches every port to gRPC when mode is grpc', () => {
    expect(resolvePorts({ mode: 'grpc' })).toEqual({
      auth: 'grpc',
      adminUsers: 'grpc',
      interview: 'grpc',
      cv: 'grpc',
      kb: 'grpc',
    });
    expect(GRPC_PORTS).toEqual(['auth', 'adminUsers', 'interview', 'cv', 'kb']);
  });

  it('keeps every port mocked in mock mode', () => {
    expect(Object.values(resolvePorts({ mode: 'mock' }))).toEqual(['mock', 'mock', 'mock', 'mock', 'mock']);
  });

  it('allows a per-port override back to mock', () => {
    expect(resolvePorts({ mode: 'grpc', ports: { adminUsers: 'mock', cv: 'mock' } })).toMatchObject({
      adminUsers: 'mock',
      cv: 'mock',
      interview: 'grpc',
      kb: 'grpc',
    });
  });

  it('rejects an unknown per-port mode', () => {
    expect(() => readApiEnv({ VITE_API_MODE_CV: 'soap' })).toThrow(/VITE_API_MODE_CV/);
  });

  it('requires a base url when a single port is switched to grpc', () => {
    expect(() => readApiEnv({ VITE_API_MODE_AUTH: 'grpc' })).toThrow(/VITE_API_BASE_URL/);
  });

  it('allows mixing mock and grpc ports in hybrid mode', async () => {
    const api = createApi({
      mode: 'grpc',
      ports: { interview: 'mock', cv: 'mock', kb: 'mock' },
      baseUrl: 'http://localhost:8080',
      tokens: createTokenStore(),
    });
    expect((await api.admin.listCards()).length).toBeGreaterThan(0);
    expect((await api.interview.listSessions()).items).toBeDefined();
    expect(await api.cv.getProfile()).toBeNull();
  });
});

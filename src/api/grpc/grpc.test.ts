import { Code, ConnectError } from '@connectrpc/connect';
import { createConnectTransport } from '@connectrpc/connect-web';
import { describe, expect, it } from 'vitest';
import { readApiEnv } from '../index';
import type { AdminApi } from '../ports';
import { createTokenStore } from '../tokenStore';
import { createGrpcAdmin } from './admin';
import { createGrpcAuth } from './auth';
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
    expect(readApiEnv({})).toEqual({ mode: 'mock', baseUrl: undefined });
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

describe('unimplemented grpc methods', () => {
  it('throws UNIMPLEMENTED with "chưa nối BE" for updateProfile, deleteAccount, and ingestDocuments', async () => {
    const transport = createConnectTransport({ baseUrl: 'http://localhost:8080' });
    const tokens = createTokenStore();
    const auth = createGrpcAuth(transport, tokens);
    const admin = createGrpcAdmin(transport, {} as AdminApi);

    await expect(auth.updateProfile({ displayName: 'Test' })).rejects.toMatchObject({
      code: 'UNIMPLEMENTED',
      message: 'chưa nối BE',
    });
    await expect(auth.deleteAccount('secret')).rejects.toMatchObject({
      code: 'UNIMPLEMENTED',
      message: 'chưa nối BE',
    });
    await expect(
      admin.ingestDocuments([
        { title: 'Doc', contentMarkdown: '# hi', license: 'MIT', attribution: 'Author' },
      ]),
    ).rejects.toMatchObject({
      code: 'UNIMPLEMENTED',
      message: 'chưa nối BE',
    });
  });
});

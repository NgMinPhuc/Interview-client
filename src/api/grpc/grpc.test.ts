import { Code, ConnectError, createClient, type Transport } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import { describe, expect, it } from 'vitest';
import { GuardVerdict, NuggetLabel } from '../../gen/common/common_pb';
import { IdentityService } from '../../gen/identity/identity_pb';
import { ApiError } from '../errors';
import { createApi, GRPC_PORTS, readApiEnv, resolvePorts } from '../index';
import { createTokenStore } from '../tokenStore';
import { toApiError } from './errors';
import { createGrpcInterview } from './interview';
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

  it('C15: maps ResourceExhausted to UNAVAILABLE with rate-limit message', () => {
    const err = toApiError(new ConnectError('rate limit exceeded', Code.ResourceExhausted));
    expect(err.code).toBe('UNAVAILABLE');
    expect(err.message).toBe('Too many requests. Please wait a minute and try again.');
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
    expect((await api.admin.listCards()).items.length).toBeGreaterThan(0);
    expect((await api.interview.listSessions()).items).toBeDefined();
    expect(await api.cv.getProfile()).toBeNull();
  });
});

describe('createGrpcInterview.createSession', () => {
  function makeMockTransport(startSessionError: ConnectError): Transport {
    return {
      unary: async (method) => {
        if (method.localName === 'listCvs') {
          return { message: { cvs: [{ cvId: 'cv-1' }] } } as never;
        }
        if (method.localName === 'createJd') {
          return { message: { jdId: 'jd-1' } } as never;
        }
        if (method.localName === 'startSession') {
          throw startSessionError;
        }
        throw new Error(`Unexpected RPC: ${method.localName}`);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };
  }

  it('maps FAILED_PRECONDITION with server message to Vietnamese ApiError', async () => {
    const interview = createGrpcInterview(
      makeMockTransport(
        new ConnectError('no questions for skills: distributed_systems', Code.FailedPrecondition),
      ),
    );

    let caught: unknown;
    try {
      await interview.createSession({ mode: 'TOPIC', topic: 'distributed systems', maxTurns: 3 });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).code).toBe('INVALID_ARGUMENT');
    expect((caught as ApiError).message).toBe(
      'Chủ đề này chưa có câu hỏi trong ngân hàng: no questions for skills: distributed_systems. Hãy chọn chủ đề khác.',
    );
  });

  it('maps FAILED_PRECONDITION without server detail to clean Vietnamese ApiError', async () => {
    const interview = createGrpcInterview(
      makeMockTransport(new ConnectError('', Code.FailedPrecondition)),
    );

    await expect(
      interview.createSession({ mode: 'TOPIC', topic: 'unknown', maxTurns: 3 }),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'Chủ đề này chưa có câu hỏi trong ngân hàng. Hãy chọn chủ đề khác.',
    });
  });

  it('preserves standard error mapping for non-FAILED_PRECONDITION errors', async () => {
    const interview = createGrpcInterview(
      makeMockTransport(new ConnectError('service down', Code.Unavailable)),
    );

    await expect(
      interview.createSession({ mode: 'TOPIC', topic: 'go concurrency', maxTurns: 3 }),
    ).rejects.toMatchObject({
      code: 'UNAVAILABLE',
      message: 'Server unreachable. Check your connection and retry.',
    });
  });
});

describe('createGrpcInterview guard-blocked turns (C13/C14)', () => {
  it('omits score for guard-blocked turns unless nuggets were graded and keeps turnNo increasing after getSession', async () => {
    let submitCall = 0;
    const transport: Transport = {
      unary: async (method) => {
        if (method.localName === 'submitAnswer') {
          submitCall += 1;
          if (submitCall === 1) {
            return {
              message: {
                guardVerdict: GuardVerdict.OFF_TOPIC,
                grading: {
                  guardVerdict: GuardVerdict.OFF_TOPIC,
                  updatedScore: { mean: 0.67 },
                  nuggets: [],
                  retrievedSources: [],
                },
                nextQuestion: {
                  cardId: 'card-1',
                  skillId: 'go.concurrency',
                  difficulty: 2,
                  questionText: 'How do you stop a goroutine leak?',
                  policyAction: 0,
                },
                isCompleted: false,
              },
            } as never;
          }
          return {
            message: {
              guardVerdict: GuardVerdict.TOO_SHORT,
              grading: {
                guardVerdict: GuardVerdict.TOO_SHORT,
                updatedScore: { mean: 0.8 },
                nuggets: [{ nuggetText: 'Use context', label: NuggetLabel.COVERED, quote: 'ctx' }],
                retrievedSources: [],
              },
              nextQuestion: {
                cardId: 'card-2',
                skillId: 'postgres.indexing',
                difficulty: 2,
                questionText: 'Next question?',
                policyAction: 0,
              },
              isCompleted: false,
            },
          } as never;
        }
        if (method.localName === 'getSession') {
          return {
            message: {
              sessionId: 'ses-1',
              turnCount: 0,
              status: 0,
            },
          } as never;
        }
        throw new Error(`Unexpected RPC: ${method.localName}`);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };

    const interview = createGrpcInterview(transport);

    const first = await interview.submitAnswer({ sessionId: 'ses-1', answer: 'off topic', stateVersion: 1 });
    expect(first.turnNo).toBe(1);
    const firstEvents = [];
    for await (const ev of interview.streamTurn({ sessionId: 'ses-1', turnNo: first.turnNo })) {
      firstEvents.push(ev);
    }
    const firstNext = firstEvents.find((e) => e.type === 'next');
    expect(firstNext?.type === 'next' && firstNext.guardBlocked).toBe(true);
    expect(firstNext?.type === 'next' && firstNext.score).toBeUndefined();

    // Hydrating session with server turnCount=0 must not reset turnCounters back to 0
    await interview.getSession('ses-1');

    const second = await interview.submitAnswer({ sessionId: 'ses-1', answer: 'ctx', stateVersion: 2 });
    expect(second.turnNo).toBe(2);
    const secondEvents = [];
    for await (const ev of interview.streamTurn({ sessionId: 'ses-1', turnNo: second.turnNo })) {
      secondEvents.push(ev);
    }
    const secondNext = secondEvents.find((e) => e.type === 'next');
    expect(secondNext?.type === 'next' && secondNext.guardBlocked).toBe(true);
    expect(secondNext?.type === 'next' && secondNext.score).toBe(80);
  });
});

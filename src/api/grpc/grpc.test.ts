import { Code, ConnectError, createClient, createRouterTransport, type Transport } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import { describe, expect, it } from 'vitest';
import { GuardVerdict, NuggetLabel, PolicyAction } from '../../gen/common/common_pb';
import { CvService, SuggestionStage } from '../../gen/cv/cv_service_pb';
import { IdentityService } from '../../gen/identity/identity_pb';
import { ApiError } from '../errors';
import { createApi, GRPC_PORTS, readApiEnv, resolvePorts } from '../index';
import { createTokenStore } from '../tokenStore';
import { createGrpcCv } from './cv';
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

  it('B18: maps invalid email and unknown InvalidArgument to Vietnamese without raw server text', () => {
    expect(toApiError(new ConnectError('Email format is invalid', Code.InvalidArgument)).message).toBe(
      'Định dạng email không hợp lệ.',
    );
    const unknown = toApiError(new ConnectError('cv_id and jd_id are required', Code.InvalidArgument));
    expect(unknown.message).toBe('Thông tin không hợp lệ. Vui lòng kiểm tra lại.');
    expect(unknown.message).not.toContain('cv_id');
  });

  it('B18: maps Unauthenticated variants to Vietnamese without raw server text', () => {
    expect(toApiError(new ConnectError('Invalid email or password', Code.Unauthenticated)).message).toBe(
      'Email hoặc mật khẩu không đúng.',
    );
    expect(toApiError(new ConnectError('Token has been superseded', Code.Unauthenticated)).message).toBe(
      'Phiên đăng nhập đã bị thay thế. Vui lòng đăng nhập lại.',
    );
    expect(toApiError(new ConnectError('missing or invalid credentials', Code.Unauthenticated)).message).toBe(
      'Thông tin xác thực thiếu hoặc không hợp lệ. Vui lòng đăng nhập lại.',
    );
    expect(toApiError(new ConnectError('some unknown auth error', Code.Unauthenticated)).message).toBe(
      'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
    );
  });

  it('C15: maps ResourceExhausted to UNAVAILABLE with rate-limit message', () => {
    const err = toApiError(new ConnectError('rate limit exceeded', Code.ResourceExhausted));
    expect(err.code).toBe('UNAVAILABLE');
    expect(err.message).toBe('Bạn thao tác quá nhanh. Vui lòng chờ một phút rồi thử lại.');
  });

  it('maps ResourceExhausted daily cap to try-again-tomorrow message', () => {
    const err = toApiError(new ConnectError('daily suggestion cap reached', Code.ResourceExhausted));
    expect(err.code).toBe('UNAVAILABLE');
    expect(err.message).toContain('ngày mai');
  });

  it('maps ABORTED and FAILED_PRECONDITION to clear messages', () => {
    const abortedSuggest = toApiError(new ConnectError('suggestions already running', Code.Aborted));
    expect(abortedSuggest.code).toBe('ABORTED');
    expect(abortedSuggest.message).toContain('đang tạo gợi ý');

    const precond = toApiError(new ConnectError('', Code.FailedPrecondition));
    expect(precond.code).toBe('FAILED_PRECONDITION');
    expect(precond.message).toContain('chưa sẵn sàng');
  });

  it('extracts ACCOUNT_CREATED_LOGIN_FAILED reason from ConnectError', () => {
    const err = toApiError(new ConnectError('ACCOUNT_CREATED_LOGIN_FAILED', Code.Internal));
    expect(err.reason).toBe('ACCOUNT_CREATED_LOGIN_FAILED');
    expect(err.message).toContain('trang đăng nhập');
  });

  it.each([
    ['TypeError Failed to fetch', new TypeError('Failed to fetch')],
    ['TypeError Load failed', new TypeError('Load failed')],
    ['TypeError NetworkError', new TypeError('NetworkError when attempting to fetch resource.')],
    ['ConnectError Internal wrapping Failed to fetch', new ConnectError('Failed to fetch', Code.Internal)],
    ['ConnectError Unknown wrapping Load failed', new ConnectError('Load failed', Code.Unknown)],
  ])('C21: maps network failure (%s) to UNAVAILABLE', (_label, input) => {
    const err = toApiError(input);
    expect(err.code).toBe('UNAVAILABLE');
    expect(err.message).toBe('Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.');
  });

  it('C21: real server INTERNAL keeps server error message', () => {
    const err = toApiError(new ConnectError('database connection failed', Code.Internal));
    expect(err.code).toBe('INTERNAL');
    expect(err.message).toBe('Lỗi máy chủ. Vui lòng thử lại sau giây lát.');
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

  it('D4: does not overwrite an existing Authorization header', async () => {
    const tokens = createTokenStore({ accessToken: 'store-token', refreshToken: 'r', expiresAt: 1 });
    const header = new Headers({ Authorization: 'Bearer explicit-token' });
    const next = (async (req: { header: Headers }) => req) as never;
    await authInterceptor(tokens)(next)({ header } as never);
    expect(header.get('Authorization')).toBe('Bearer explicit-token');
  });
});

describe('createGrpcCv (C17)', () => {
  it('never returns the CV of a previous user after the account changes', async () => {
    let cvs = [{ cvId: 'cv-a', label: 'a.pdf', extractedSkills: [{ skillId: 'go.concurrency' }] }];
    const transport = createRouterTransport(({ service }) => {
      service(CvService, {
        listCvs: () => ({ cvs, page: { nextPageToken: '' } }),
        listJds: () => ({ jds: [], page: { nextPageToken: '' } }),
      } as never);
    });
    const cv = createGrpcCv(transport);
    expect((await cv.getProfile())?.id).toBe('cv-a');
    cvs = [];
    expect(await cv.getProfile()).toBeNull();
  });

  it('getProfile returns profile from ListCvs without calling getProfile RPC when no JD exists', async () => {
    let getProfileCalls = 0;
    const transport = createRouterTransport(({ service }) => {
      service(CvService, {
        listCvs: () => ({
          cvs: [
            {
              cvId: 'cv-1',
              label: 'resume.pdf',
              extractedSkills: [{ skillId: 'go.concurrency' }, { skillId: 'postgres.indexing' }],
            },
          ],
          page: { nextPageToken: '' },
        }),
        listJds: () => ({ jds: [], page: { nextPageToken: '' } }),
        getProfile: () => {
          getProfileCalls += 1;
          throw new ConnectError('cv_id and jd_id are required', Code.InvalidArgument);
        },
      } as never);
    });

    const cv = createGrpcCv(transport);
    const profile = await cv.getProfile();
    expect(getProfileCalls).toBe(0);
    expect(profile).toMatchObject({
      id: 'cv-1',
      skills: [
        { skillId: 'go.concurrency', level: 'STRONG' },
        { skillId: 'postgres.indexing', level: 'STRONG' },
      ],
      gaps: [],
    });
  });

  it('suggestImprovements throws INVALID_ARGUMENT with English message when no JD exists', async () => {
    let suggestCalls = 0;
    const transport = createRouterTransport(({ service }) => {
      service(CvService, {
        listCvs: () => ({
          cvs: [{ cvId: 'cv-1', label: 'resume.pdf', extractedSkills: [] }],
          page: { nextPageToken: '' },
        }),
        listJds: () => ({ jds: [], page: { nextPageToken: '' } }),
        suggestImprovements: async function* () {
          suggestCalls += 1;
          yield {};
        },
      } as never);
    });

    const cv = createGrpcCv(transport);
    const consume = async () => {
      const items = [];
      for await (const item of cv.suggestImprovements({})) {
        items.push(item);
      }
      return items;
    };
    await expect(consume()).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_ARGUMENT',
      message: 'Vui lòng dán mô tả công việc (JD) trước khi yêu cầu gợi ý.',
    });
    expect(suggestCalls).toBe(0);
  });

  it('suggestImprovements throws INCOMPLETE_STREAM when stream ends without COMPLETED stage', async () => {
    const transport = createRouterTransport(({ service }) => {
      service(CvService, {
        listCvs: () => ({
          cvs: [{ cvId: 'cv-1', label: 'resume.pdf', extractedSkills: [] }],
          page: { nextPageToken: '' },
        }),
        listJds: () => ({
          jds: [{ jdId: 'jd-1', title: 'Go Engineer' }],
          page: { nextPageToken: '' },
        }),
        suggestImprovements: async function* () {
          yield { stage: SuggestionStage.UNSPECIFIED };
        },
      } as never);
    });
    const cv = createGrpcCv(transport);
    const consume = async () => {
      const items = [];
      for await (const item of cv.suggestImprovements({ jdId: 'jd-1' })) {
        items.push(item);
      }
      return items;
    };
    await expect(consume()).rejects.toMatchObject({
      name: 'ApiError',
      reason: 'INCOMPLETE_STREAM',
    });
  });

  it('deleteAllCvs deletes user CVs, skips auto-profile, and reports partial failures', async () => {
    const deleted: string[] = [];
    const transport = createRouterTransport(({ service }) => {
      service(CvService, {
        listCvs: () => ({
          cvs: [
            { cvId: 'cv-auto', label: 'auto-profile', extractedSkills: [] },
            { cvId: 'cv-1', label: 'first.pdf', extractedSkills: [] },
            { cvId: 'cv-2', label: 'second.pdf', extractedSkills: [] },
          ],
          page: { nextPageToken: '' },
        }),
        deleteCv: (req: { cvId: string }) => {
          if (req.cvId === 'cv-2') {
            throw new ConnectError('db unavailable', Code.Unavailable);
          }
          deleted.push(req.cvId);
          return {};
        },
      } as never);
    });
    const cv = createGrpcCv(transport);
    const res = await cv.deleteAllCvs();
    expect(deleted).toEqual(['cv-1']);
    expect(res.deletedCount).toBe(1);
    expect(res.failedIds).toEqual(['cv-2']);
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
    expect(apiErr.message).toContain('Mật khẩu chưa đạt yêu cầu');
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

  it('maps FAILED_PRECONDITION in TOPIC mode without raw server detail', async () => {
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
      'Chủ đề này chưa có câu hỏi trong ngân hàng. Hãy chọn chủ đề khác.',
    );
  });

  it('maps FAILED_PRECONDITION in JD and PERSONALIZED modes to JD-specific guidance without raw server detail', async () => {
    for (const mode of ['JD', 'PERSONALIZED'] as const) {
      const interview = createGrpcInterview(
        makeMockTransport(new ConnectError('no questions available', Code.FailedPrecondition)),
      );

      await expect(
        interview.createSession({
          mode,
          jobDescription: 'Looking for an office manager',
          cvId: mode === 'PERSONALIZED' ? 'cv-1' : undefined,
          maxTurns: 3,
        }),
      ).rejects.toMatchObject({
        code: 'INVALID_ARGUMENT',
        message:
          'Không tìm thấy kỹ năng nào trong mô tả công việc khớp với ngân hàng câu hỏi. Hãy dán mô tả công việc nêu rõ các công nghệ cụ thể hoặc chuyển sang chế độ TOPIC.',
      });
    }
  });

  it('preserves standard error mapping for non-FAILED_PRECONDITION errors', async () => {
    const interview = createGrpcInterview(
      makeMockTransport(new ConnectError('service down', Code.Unavailable)),
    );

    await expect(
      interview.createSession({ mode: 'TOPIC', topic: 'go concurrency', maxTurns: 3 }),
    ).rejects.toMatchObject({
      code: 'UNAVAILABLE',
      message: 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.',
    });
  });
});

describe('createGrpcInterview guard-blocked turns (J6b)', () => {
  it('never emits a score for guard-blocked turns and distinguishes REPEAT from counted skip', async () => {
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
                  policyAction: 5, // PolicyAction.REPEAT
                },
                isCompleted: false,
              },
            } as never;
          }
          return {
            message: {
              guardVerdict: GuardVerdict.OFF_TOPIC,
              grading: {
                guardVerdict: GuardVerdict.OFF_TOPIC,
                updatedScore: { mean: 0.67 },
                nuggets: [{ nuggetText: 'Use context', label: NuggetLabel.MISSING, quote: '' }],
                retrievedSources: [],
              },
              nextQuestion: {
                cardId: 'card-2',
                skillId: 'postgres.indexing',
                difficulty: 2,
                questionText: 'Next question?',
                policyAction: 1, // PolicyAction.ADVANCE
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
    expect(firstNext?.type === 'next' && firstNext.repeat).toBe(true);
    expect(firstNext?.type === 'next' && firstNext.score).toBeUndefined();

    // Hydrating session with server turnCount=0 must not reset turnCounters back to 0
    await interview.getSession('ses-1');

    const second = await interview.submitAnswer({ sessionId: 'ses-1', answer: 'still off topic', stateVersion: 2 });
    expect(second.turnNo).toBe(2);
    const secondEvents = [];
    for await (const ev of interview.streamTurn({ sessionId: 'ses-1', turnNo: second.turnNo })) {
      secondEvents.push(ev);
    }
    const secondNext = secondEvents.find((e) => e.type === 'next');
    expect(secondNext?.type === 'next' && secondNext.guardBlocked).toBe(true);
    expect(secondNext?.type === 'next' && secondNext.repeat).toBe(false);
    expect(secondNext?.type === 'next' && secondNext.score).toBeUndefined();
  });

  it('keeps turnsAsked equal to counted turns (3/3) in a 3-turn session with one repeated block', async () => {
    let serverTurnCount = 0;
    const responses = [
      { guardVerdict: GuardVerdict.OFF_TOPIC, policyAction: PolicyAction.REPEAT, cardId: 'c1', counted: false },
      { guardVerdict: GuardVerdict.PASS, policyAction: PolicyAction.ADVANCE, cardId: 'c2', counted: true },
      { guardVerdict: GuardVerdict.PASS, policyAction: PolicyAction.ADVANCE, cardId: 'c3', counted: true },
      { guardVerdict: GuardVerdict.PASS, policyAction: PolicyAction.ADVANCE, cardId: 'c4', counted: true },
    ];
    let idx = 0;

    const transport: Transport = {
      unary: async (method) => {
        if (method.localName === 'listCvs') return { message: { cvs: [{ cvId: 'cv-1' }] } } as never;
        if (method.localName === 'createJd') return { message: { jdId: 'jd-1' } } as never;
        if (method.localName === 'startSession') {
          return {
            message: {
              sessionId: 'ses-single-block',
              firstQuestion: { cardId: 'c1', skillId: 'go.concurrency', questionText: 'Q1' },
            },
          } as never;
        }
        if (method.localName === 'submitAnswer') {
          const step = responses[idx++]!;
          if (step.counted) serverTurnCount += 1;
          return {
            message: {
              guardVerdict: step.guardVerdict,
              nextQuestion: {
                cardId: step.cardId,
                skillId: 'go.concurrency',
                questionText: `Question ${step.cardId}`,
                policyAction: step.policyAction,
              },
              isCompleted: false,
            },
          } as never;
        }
        if (method.localName === 'getSession') {
          return { message: { sessionId: 'ses-single-block', turnCount: serverTurnCount, status: 1 } } as never;
        }
        if (method.localName === 'endSession') {
          return { message: {} } as never;
        }
        throw new Error(`Unexpected RPC: ${method.localName}`);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };

    const interview = createGrpcInterview(transport);
    const created = await interview.createSession({ mode: 'TOPIC', topic: 'Go', maxTurns: 3 });
    expect(created.turnsAsked).toBe(0);

    const turnNos: number[] = [];
    for (let i = 0; i < responses.length; i++) {
      const { turnNo } = await interview.submitAnswer({
        sessionId: created.id,
        answer: `answer ${i + 1}`,
        stateVersion: i + 1,
      });
      turnNos.push(turnNo);
      for await (const ev of interview.streamTurn({ sessionId: created.id, turnNo })) {
        expect(ev).toBeDefined();
      }
      const hydrated = await interview.getSession(created.id);
      expect(hydrated.session.turnsAsked).toBe(serverTurnCount);
    }

    expect(turnNos).toEqual([1, 2, 3, 4]);
    const ended = await interview.endSession(created.id);
    expect(ended.turnsAsked).toBe(3);
  });

  it('keeps turnsAsked equal to counted turns (3/3) in a 3-turn session with a double block', async () => {
    let serverTurnCount = 0;
    const responses = [
      { guardVerdict: GuardVerdict.OFF_TOPIC, policyAction: PolicyAction.REPEAT, cardId: 'c1', counted: false },
      { guardVerdict: GuardVerdict.OFF_TOPIC, policyAction: PolicyAction.ADVANCE, cardId: 'c2', counted: true },
      { guardVerdict: GuardVerdict.PASS, policyAction: PolicyAction.ADVANCE, cardId: 'c3', counted: true },
      { guardVerdict: GuardVerdict.PASS, policyAction: PolicyAction.ADVANCE, cardId: 'c4', counted: true },
    ];
    let idx = 0;

    const transport: Transport = {
      unary: async (method) => {
        if (method.localName === 'listCvs') return { message: { cvs: [{ cvId: 'cv-1' }] } } as never;
        if (method.localName === 'createJd') return { message: { jdId: 'jd-1' } } as never;
        if (method.localName === 'startSession') {
          return {
            message: {
              sessionId: 'ses-double-block',
              firstQuestion: { cardId: 'c1', skillId: 'go.concurrency', questionText: 'Q1' },
            },
          } as never;
        }
        if (method.localName === 'submitAnswer') {
          const step = responses[idx++]!;
          if (step.counted) serverTurnCount += 1;
          return {
            message: {
              guardVerdict: step.guardVerdict,
              nextQuestion: {
                cardId: step.cardId,
                skillId: 'go.concurrency',
                questionText: `Question ${step.cardId}`,
                policyAction: step.policyAction,
              },
              isCompleted: false,
            },
          } as never;
        }
        if (method.localName === 'getSession') {
          return { message: { sessionId: 'ses-double-block', turnCount: serverTurnCount, status: 1 } } as never;
        }
        if (method.localName === 'endSession') {
          return { message: {} } as never;
        }
        throw new Error(`Unexpected RPC: ${method.localName}`);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };

    const interview = createGrpcInterview(transport);
    const created = await interview.createSession({ mode: 'TOPIC', topic: 'Go', maxTurns: 3 });

    for (let i = 0; i < responses.length; i++) {
      const { turnNo } = await interview.submitAnswer({
        sessionId: created.id,
        answer: `answer ${i + 1}`,
        stateVersion: i + 1,
      });
      for await (const ev of interview.streamTurn({ sessionId: created.id, turnNo })) {
        expect(ev).toBeDefined();
      }
      await interview.getSession(created.id);
    }

    const ended = await interview.endSession(created.id);
    expect(ended.turnsAsked).toBe(3);
  });

  it('tracks counted turns accurately when resumed after reload and followed by more answers', async () => {
    let serverTurnCount = 2;
    let submitCall = 0;

    const transport: Transport = {
      unary: async (method) => {
        if (method.localName === 'getSession') {
          return {
            message: {
              sessionId: 'ses-resumed',
              turnCount: serverTurnCount,
              status: 1,
              currentQuestion: { cardId: 'c3', skillId: 'go.concurrency', questionText: 'Q3' },
            },
          } as never;
        }
        if (method.localName === 'submitAnswer') {
          submitCall += 1;
          if (submitCall === 1) {
            return {
              message: {
                guardVerdict: GuardVerdict.OFF_TOPIC,
                nextQuestion: {
                  cardId: 'c3',
                  skillId: 'go.concurrency',
                  questionText: 'Q3',
                  policyAction: PolicyAction.REPEAT,
                },
                isCompleted: false,
              },
            } as never;
          }
          serverTurnCount += 1;
          return {
            message: {
              guardVerdict: GuardVerdict.PASS,
              nextQuestion: {
                cardId: 'c4',
                skillId: 'go.concurrency',
                questionText: 'Q4',
                policyAction: PolicyAction.ADVANCE,
              },
              isCompleted: false,
            },
          } as never;
        }
        if (method.localName === 'endSession') {
          return { message: {} } as never;
        }
        throw new Error(`Unexpected RPC: ${method.localName}`);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };

    // Fresh client simulates reload
    const interview = createGrpcInterview(transport);
    const loaded = await interview.getSession('ses-resumed');
    expect(loaded.session.turnsAsked).toBe(2);

    // Blocked repeat after reload does not increment counted turns
    const blocked = await interview.submitAnswer({ sessionId: 'ses-resumed', answer: 'off topic', stateVersion: 3 });
    expect(blocked.turnNo).toBe(3);
    for await (const ev of interview.streamTurn({ sessionId: 'ses-resumed', turnNo: blocked.turnNo })) {
      expect(ev).toBeDefined();
    }

    // Ending early right now would report 2; answering properly brings it to 3
    const counted = await interview.submitAnswer({ sessionId: 'ses-resumed', answer: 'good answer', stateVersion: 4 });
    expect(counted.turnNo).toBe(4);
    for await (const ev of interview.streamTurn({ sessionId: 'ses-resumed', turnNo: counted.turnNo })) {
      expect(ev).toBeDefined();
    }

    const ended = await interview.endSession('ses-resumed');
    expect(ended.turnsAsked).toBe(3);
  });

  it('formats OUT_OF_EVIDENCE nugget label as a plain phrase without raw enum underscores', async () => {
    const transport: Transport = {
      unary: async (method) => {
        if (method.localName === 'submitAnswer') {
          return {
            message: {
              guardVerdict: GuardVerdict.PASS,
              grading: {
                guardVerdict: GuardVerdict.PASS,
                updatedScore: { mean: 0.75 },
                nuggets: [
                  { nuggetText: 'Mentions indexing', label: NuggetLabel.COVERED, quote: '' },
                  { nuggetText: 'Explains MVCC', label: NuggetLabel.PARTIAL, quote: '' },
                  { nuggetText: 'Notes vacuuming', label: NuggetLabel.MISSING, quote: '' },
                  { nuggetText: 'Claims no locks exist', label: NuggetLabel.CONTRADICTED, quote: '' },
                  { nuggetText: 'Mentions custom extension', label: NuggetLabel.OUT_OF_EVIDENCE, quote: '' },
                ],
                retrievedSources: [],
              },
              isCompleted: true,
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
    const { turnNo } = await interview.submitAnswer({ sessionId: 'ses-nugget', answer: 'answer', stateVersion: 1 });
    const deltas: string[] = [];
    for await (const ev of interview.streamTurn({ sessionId: 'ses-nugget', turnNo })) {
      if (ev.type === 'feedback_delta') deltas.push(ev.text);
    }
    const feedback = deltas.join('');

    expect(feedback).toContain('[COVERED] Mentions indexing');
    expect(feedback).toContain('[PARTIAL] Explains MVCC');
    expect(feedback).toContain('[MISSING] Notes vacuuming');
    expect(feedback).toContain('[CONTRADICTED] Claims no locks exist');
    expect(feedback).toContain('[NOT IN SOURCES] Mentions custom extension');
    expect(feedback).not.toContain('OUT_OF_EVIDENCE');
  });

  it('sends turnLimit in startSession for TOPIC, JD, and PERSONALIZED modes', async () => {
    const startRequests: Array<{ cvId?: string; jdId?: string; turnLimit?: number }> = [];
    const transport: Transport = {
      unary: async (method, _signal, _timeout, _header, message) => {
        if (method.localName === 'listCvs') {
          return { message: { cvs: [{ cvId: 'cv-1', label: 'my-cv' }], page: { nextPageToken: '' } } } as never;
        }
        if (method.localName === 'createJd') {
          return { message: { jdId: 'jd-1' } } as never;
        }
        if (method.localName === 'startSession') {
          startRequests.push(message as { cvId?: string; jdId?: string; turnLimit?: number });
          return {
            message: {
              sessionId: `ses-${startRequests.length}`,
              firstQuestion: {
                questionId: 'q-1',
                cardId: 'card-1',
                skillId: 'go.concurrency',
                difficulty: 2,
                promptText: 'Explain channels.',
              },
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
    await interview.createSession({ mode: 'TOPIC', topic: 'Go', maxTurns: 3 });
    await interview.createSession({ mode: 'JD', jobDescription: 'Backend Go', maxTurns: 5 });
    await interview.createSession({ mode: 'PERSONALIZED', jobDescription: 'Backend Go', cvId: 'cv-1', maxTurns: 7 });

    expect(startRequests.map((r) => r.turnLimit)).toEqual([3, 5, 7]);
  });

  it('uploads neutral placeholder CV for TOPIC without a real CV and reuses real CV when present', async () => {
    const uploadedCvs: Array<{ rawText?: string; label?: string }> = [];
    const startRequests: Array<{ cvId?: string }> = [];
    let cvsOnServer: Array<{ cvId: string; label: string }> = [
      { cvId: 'cv-placeholder-old', label: 'auto-profile' },
    ];
    const transport: Transport = {
      unary: async (method, _signal, _timeout, _header, message) => {
        if (method.localName === 'listCvs') {
          return { message: { cvs: cvsOnServer, page: { nextPageToken: '' } } } as never;
        }
        if (method.localName === 'uploadCv') {
          uploadedCvs.push(message as { rawText?: string; label?: string });
          return { message: { cvId: 'cv-new-placeholder' } } as never;
        }
        if (method.localName === 'createJd') {
          return { message: { jdId: 'jd-1' } } as never;
        }
        if (method.localName === 'startSession') {
          startRequests.push(message as { cvId?: string });
          return {
            message: {
              sessionId: `ses-${startRequests.length}`,
              firstQuestion: {
                questionId: 'q-1',
                cardId: 'card-1',
                skillId: 'go.concurrency',
                difficulty: 2,
                promptText: 'Explain channels.',
              },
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
    await interview.createSession({ mode: 'TOPIC', topic: 'Go concurrency', maxTurns: 3 });
    expect(uploadedCvs).toMatchObject([{ rawText: 'No CV provided', label: 'auto-profile' }]);
    expect(startRequests[0]?.cvId).toBe('cv-new-placeholder');

    // When a real CV exists alongside a placeholder, the real CV is used and no upload occurs.
    cvsOnServer = [
      { cvId: 'cv-placeholder-old', label: 'auto-profile' },
      { cvId: 'cv-real-1', label: 'candidate-resume.pdf' },
    ];
    await interview.createSession({ mode: 'TOPIC', topic: 'Go concurrency', maxTurns: 3 });
    expect(uploadedCvs).toHaveLength(1);
    expect(startRequests[1]?.cvId).toBe('cv-real-1');
  });
});

describe('createGrpcCv uploadCv error mapping (B1b)', () => {
  it('maps InvalidArgument to actionable file-check message without raw server text', async () => {
    const transport: Transport = {
      unary: async () => {
        throw new ConnectError('Error', Code.InvalidArgument);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };
    const cv = createGrpcCv(transport);

    await expect(cv.uploadCv({ text: 'bad cv' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: expect.stringContaining('50.000 ký tự'),
    });
    await expect(cv.uploadCv({ text: 'bad cv' })).rejects.toMatchObject({
      message: expect.not.stringContaining('100 KB'),
    });
  });

  it('maps temporary server failures to retry message without raw server text', async () => {
    const transport: Transport = {
      unary: async () => {
        throw new ConnectError('Error', Code.Unavailable);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };
    const cv = createGrpcCv(transport);

    await expect(cv.uploadCv({ text: 'my cv' })).rejects.toMatchObject({
      code: 'UNAVAILABLE',
      message: expect.stringContaining('lỗi tạm thời'),
    });
  });

  it('maps FailedPrecondition deleted-account error to deleted-account message instead of file-read message', async () => {
    const transport: Transport = {
      unary: async () => {
        throw new ConnectError('User account has been deleted', Code.FailedPrecondition);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };
    const cv = createGrpcCv(transport);

    await expect(cv.uploadCv({ text: 'my cv' })).rejects.toMatchObject({
      code: 'FAILED_PRECONDITION',
      message: 'Tài khoản này đã bị xóa.',
    });
  });

  it('keeps file-read message for other FailedPrecondition errors', async () => {
    const transport: Transport = {
      unary: async () => {
        throw new ConnectError('Corrupt PDF stream', Code.FailedPrecondition);
      },
      stream: async () => {
        throw new Error('Unexpected stream RPC');
      },
    };
    const cv = createGrpcCv(transport);

    await expect(cv.uploadCv({ text: 'bad pdf' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: expect.stringContaining('Không thể đọc tệp CV'),
    });
  });
});

describe('Round 10 fixes (B6, B7, B16, B18)', () => {
  it('B6: derives title, mode, and maxTurns from server JDs (paginated) and SessionSummary over localStorage', async () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(
      'mockterm.session.meta',
      JSON.stringify({ 'sess-1': { mode: 'JD', title: 'Stale Local Title' } }),
    );
    sessionStorage.setItem('mockterm.session.maxTurns', JSON.stringify({ 'sess-1': 9 }));

    let listJdsCalls = 0;
    const transport: Transport = {
      unary: async (method, _sig, _to, _hdr, message) => {
        if (method.localName === 'listSessions') {
          return {
            message: {
              sessions: [
                {
                  sessionId: 'sess-1',
                  jdId: 'jd-topic',
                  status: 1,
                  turnCount: 1,
                  maxTurns: 2,
                  startedAt: { seconds: 1766520000n, nanos: 0 },
                },
                {
                  sessionId: 'sess-2',
                  jdId: 'jd-deleted',
                  status: 2,
                  turnCount: 3,
                  maxTurns: 0,
                  startedAt: { seconds: 1766520000n, nanos: 0 },
                },
              ],
              page: { nextPageToken: '' },
            },
          } as never;
        }
        if (method.localName === 'listJds') {
          listJdsCalls += 1;
          const req = message as { page?: { pageToken?: string } };
          if (!req.page?.pageToken) {
            return {
              message: {
                jds: [{ jdId: 'jd-other', title: 'Backend Engineer' }],
                page: { nextPageToken: 'page-2' },
              },
            } as never;
          }
          return {
            message: {
              jds: [{ jdId: 'jd-topic', title: 'Topic: go concurrency' }],
              page: { nextPageToken: '' },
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
    const { items } = await interview.listSessions();

    expect(listJdsCalls).toBe(2);
    expect(items[0]).toMatchObject({
      id: 'sess-1',
      title: 'go concurrency',
      mode: 'TOPIC',
      maxTurns: 2,
      turnsAsked: 1,
    });
    const d = new Date(Number(1766520000n) * 1000);
    const expectedLocalDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(items[1]).toMatchObject({
      id: 'sess-2',
      title: `Phiên phỏng vấn ${expectedLocalDate}`,
      maxTurns: 0,
    });
  });

  it('B7: authInterceptor refreshes once on UNAUTHENTICATED, retries with same request, and bypasses Login', async () => {
    const tokens = createTokenStore({ accessToken: 'old-token', refreshToken: 'rt-1', expiresAt: Date.now() + 60_000 });
    let refreshCalls = 0;
    let expiredCalls = 0;
    tokens.setAuthHandlers?.({
      refresh: async () => {
        refreshCalls += 1;
        tokens.set({ accessToken: 'new-token', refreshToken: 'rt-2', expiresAt: Date.now() + 60_000 });
        return 'refreshed';
      },
      onAuthExpired: () => {
        expiredCalls += 1;
      },
    });

    const interceptor = authInterceptor(tokens);
    let attempts = 0;
    const seenRequestIds: string[] = [];
    const seenAuthHeaders: string[] = [];

    const req = {
      service: { typeName: 'interview.InterviewService' },
      method: { name: 'SubmitAnswer' },
      header: new Headers(),
      message: { requestId: 'req-stable-123' },
    };

    const handler = interceptor(async (r) => {
      attempts += 1;
      seenAuthHeaders.push(r.header.get('Authorization') ?? '');
      seenRequestIds.push((r.message as unknown as { requestId: string }).requestId);
      if (attempts === 1) {
        throw new ConnectError('missing or invalid credentials', Code.Unauthenticated);
      }
      return { ok: true } as never;
    });

    await handler(req as never);
    expect(refreshCalls).toBe(1);
    expect(expiredCalls).toBe(0);
    expect(seenAuthHeaders).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(seenRequestIds).toEqual(['req-stable-123', 'req-stable-123']);

    // Login must bypass interceptor refresh/expiry
    const loginReq = {
      service: { typeName: 'identity.IdentityService' },
      method: { name: 'Login' },
      header: new Headers(),
    };
    const loginHandler = interceptor(async () => {
      throw new ConnectError('Invalid email or password', Code.Unauthenticated);
    });
    await expect(loginHandler(loginReq as never)).rejects.toBeInstanceOf(ConnectError);
    expect(refreshCalls).toBe(1);
    expect(expiredCalls).toBe(0);
  });

  it('B16: uses Vietnamese guard messages for TOO_SHORT (unbroken >200 chars vs short) and TOO_LONG', async () => {
    let verdict: GuardVerdict = GuardVerdict.TOO_SHORT;
    const transport: Transport = {
      unary: async (method) => {
        if (method.localName === 'submitAnswer') {
          return {
            message: {
              guardVerdict: verdict,
              grading: { guardVerdict: verdict, nuggets: [], retrievedSources: [] },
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

    const run = async (answer: string, v: GuardVerdict) => {
      verdict = v;
      const { turnNo } = await interview.submitAnswer({ sessionId: 's1', answer, stateVersion: 1 });
      const deltas: string[] = [];
      for await (const ev of interview.streamTurn({ sessionId: 's1', turnNo })) {
        if (ev.type === 'feedback_delta') deltas.push(ev.text);
      }
      return deltas.join('');
    };

    expect(await run('a'.repeat(250), GuardVerdict.TOO_SHORT)).toContain('không có dấu cách');
    expect(await run('short', GuardVerdict.TOO_SHORT)).toContain('quá ngắn');
    expect(await run('word '.repeat(900), GuardVerdict.TOO_LONG)).toContain('800 từ');
  });

  it('B18: maps auth and server errors to Vietnamese without leaking unknown English server text', () => {
    expect(toApiError(new ConnectError('Invalid email or password', Code.Unauthenticated)).message).toBe(
      'Email hoặc mật khẩu không đúng.',
    );
    expect(toApiError(new ConnectError('Token has been superseded', Code.Unauthenticated)).message).toContain(
      'thay thế',
    );
    expect(
      toApiError(new ConnectError('missing or invalid credentials', Code.Unauthenticated)).message,
    ).toContain('không hợp lệ');
    expect(toApiError(new ConnectError('Email format is invalid', Code.InvalidArgument)).message).toContain(
      'email',
    );
    expect(toApiError(new ConnectError('boom raw english', Code.Internal)).message).toBe(
      'Lỗi máy chủ. Vui lòng thử lại sau giây lát.',
    );
  });

  it('Review 1-5: credential rejection, transient refresh, newer token, caller-set auth, and streaming recovery', async () => {
    const tokens = createTokenStore({ accessToken: 'tok-1', refreshToken: 'rt-1', expiresAt: Date.now() + 60_000 });
    let refreshCalls = 0;
    let expiredCalls = 0;
    let nextOutcome: 'refreshed' | 'fatal' | 'transient' = 'refreshed';
    tokens.setAuthHandlers?.({
      refresh: async () => {
        refreshCalls += 1;
        if (nextOutcome === 'refreshed') {
          tokens.set({ accessToken: 'tok-2', refreshToken: 'rt-2', expiresAt: Date.now() + 60_000 });
        }
        return nextOutcome;
      },
      onAuthExpired: () => {
        expiredCalls += 1;
      },
    });
    const interceptor = authInterceptor(tokens);

    // 1. DeleteAccount wrong password (credential rejection) must NOT refresh or sign out
    const delReq = {
      service: { typeName: 'identity.IdentityService' },
      method: { name: 'DeleteAccount' },
      header: new Headers(),
    };
    const delHandler = interceptor(async () => {
      throw new ConnectError('Invalid email or password', Code.Unauthenticated);
    });
    await expect(delHandler(delReq as never)).rejects.toBeInstanceOf(ConnectError);
    expect(refreshCalls).toBe(0);
    expect(expiredCalls).toBe(0);

    // 2. Transient refresh failure must NOT sign out; throws Unavailable
    nextOutcome = 'transient';
    const callReq = {
      service: { typeName: 'interview.InterviewService' },
      method: { name: 'GetSession' },
      header: new Headers(),
    };
    const transientHandler = interceptor(async () => {
      throw new ConnectError('missing or invalid credentials', Code.Unauthenticated);
    });
    await expect(transientHandler(callReq as never)).rejects.toMatchObject({ code: Code.Unavailable });
    expect(refreshCalls).toBe(1);
    expect(expiredCalls).toBe(0);

    // 3. Token in store already newer than failed call -> retry without calling refresh
    const staleReq = {
      service: { typeName: 'interview.InterviewService' },
      method: { name: 'GetSession' },
      header: new Headers(),
    };
    let staleAttempt = 0;
    const staleHandler = interceptor(async (r) => {
      staleAttempt += 1;
      if (staleAttempt === 1) {
        tokens.set({ accessToken: 'tok-newer', refreshToken: 'rt-3', expiresAt: Date.now() + 60_000 });
        throw new ConnectError('missing or invalid credentials', Code.Unauthenticated);
      }
      expect(r.header.get('Authorization')).toBe('Bearer tok-newer');
      return { ok: true } as never;
    });
    await staleHandler(staleReq as never);
    expect(refreshCalls).toBe(1);

    // 4. Caller-set Authorization header (Logout) bypasses recovery
    const logoutReq = {
      service: { typeName: 'identity.IdentityService' },
      method: { name: 'Logout' },
      header: new Headers({ Authorization: 'Bearer old-tok' }),
    };
    const logoutHandler = interceptor(async () => {
      throw new ConnectError('missing or invalid credentials', Code.Unauthenticated);
    });
    await expect(logoutHandler(logoutReq as never)).rejects.toBeInstanceOf(ConnectError);
    expect(refreshCalls).toBe(1);
    expect(expiredCalls).toBe(0);

    // 5. Streaming call UNAUTHENTICATED before first item triggers refresh and retries
    nextOutcome = 'refreshed';
    let streamAttempt = 0;
    const streamReq = {
      service: { typeName: 'cv.CvService' },
      method: { name: 'SuggestImprovements' },
      header: new Headers(),
    };
    const streamHandler = interceptor(async () => {
      streamAttempt += 1;
      if (streamAttempt === 1) {
        return {
          stream: true,
          message: {
            [Symbol.asyncIterator]: () => ({
              next: async () => {
                throw new ConnectError('missing or invalid credentials', Code.Unauthenticated);
              },
            }),
          },
        } as never;
      }
      return {
        stream: true,
        message: (async function* () {
          yield { text: 'ok' };
        })(),
      } as never;
    });
    const streamRes = (await streamHandler(streamReq as never)) as unknown as {
      stream: boolean;
      message: AsyncIterable<{ text: string }>;
    };
    const items: string[] = [];
    for await (const it of streamRes.message) items.push(it.text);
    expect(items).toEqual(['ok']);
    expect(refreshCalls).toBe(2);
    expect(expiredCalls).toBe(0);
  });

  it('Review 6 & 8: preserves PERSONALIZED mode, omits unknown mode, and looks up maxTurns once via listSessions', async () => {
    localStorage.clear();
    sessionStorage.clear();
    let listSessionsCalls = 0;
    const transport: Transport = {
      unary: async (method) => {
        if (method.localName === 'getSession') {
          return {
            message: {
              sessionId: 'sess-direct',
              jdId: 'jd-1',
              status: 1,
              turnCount: 1,
              startedAt: { seconds: 1766520000n, nanos: 0 },
            },
          } as never;
        }
        if (method.localName === 'listJds') {
          return {
            message: {
              jds: [{ jdId: 'jd-1', title: 'Senior Backend Engineer' }],
              page: { nextPageToken: '' },
            },
          } as never;
        }
        if (method.localName === 'listSessions') {
          listSessionsCalls += 1;
          return {
            message: {
              sessions: [{ sessionId: 'sess-direct', jdId: 'jd-1', maxTurns: 5, turnCount: 1 }],
              page: { nextPageToken: '' },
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
    const detail = await interview.getSession('sess-direct');
    expect(detail.session.title).toBe('Senior Backend Engineer');
    expect(detail.session.mode).toBeUndefined();
    expect(detail.session.maxTurns).toBe(5);
    expect(listSessionsCalls).toBe(1);

    // Second call uses cached maxTurns without repeating listSessions
    await interview.getSession('sess-direct');
    expect(listSessionsCalls).toBe(1);
  });

  it('Review 7: preserves specific Vietnamese meanings for known service validation and permission errors', () => {
    expect(toApiError(new ConnectError('email exceeds max length 255', Code.InvalidArgument)).message).toContain(
      'Email quá dài',
    );
    expect(toApiError(new ConnectError('display_name exceeds max length 100', Code.InvalidArgument)).message).toContain(
      'Họ tên quá dài',
    );
    expect(toApiError(new ConnectError('email already exists', Code.AlreadyExists)).message).toContain(
      'đã được đăng ký',
    );
    expect(toApiError(new ConnectError('account is locked', Code.PermissionDenied)).message).toContain('bị khóa');
    expect(toApiError(new ConnectError('cannot demote last admin', Code.PermissionDenied)).message).toContain(
      'quản trị viên cuối cùng',
    );
    expect(toApiError(new ConnectError('cannot change own role', Code.PermissionDenied)).message).toContain(
      'chính mình',
    );
    expect(toApiError(new ConnectError('session already completed', Code.FailedPrecondition)).message).toContain(
      'đã kết thúc',
    );
    expect(toApiError(new ConnectError('cv not found', Code.NotFound)).message).toContain('CV');
    expect(toApiError(new ConnectError('jd not found', Code.NotFound)).message).toContain('JD');
    // Unrelated /email/ error must NOT become "email format"
    expect(toApiError(new ConnectError('email verification service unavailable', Code.InvalidArgument)).message).toBe(
      'Thông tin không hợp lệ. Vui lòng kiểm tra lại.',
    );
  });

  it.each([
    ['Account is suspended', Code.PermissionDenied, 'PERMISSION_DENIED', 'bị khóa'],
    ['You cannot change your own role', Code.PermissionDenied, 'PERMISSION_DENIED', 'chính mình'],
    ['You cannot disable your own account', Code.PermissionDenied, 'PERMISSION_DENIED', 'chính mình'],
    ['Cannot modify or delete the last active admin', Code.FailedPrecondition, 'FAILED_PRECONDITION', 'cuối cùng'],
    ['User account has been deleted', Code.FailedPrecondition, 'FAILED_PRECONDITION', 'đã bị xóa'],
  ] as const)('maps the exact server message "%s"', (raw, grpcCode, apiCode, text) => {
    const mapped = toApiError(new ConnectError(raw, grpcCode));
    expect(mapped.code).toBe(apiCode);
    expect(mapped.message).toContain(text);
  });

  it.each([
    ['ACCOUNT_SUSPENDED', Code.PermissionDenied, 'bị khóa'],
    ['CANNOT_CHANGE_OWN_ROLE', Code.PermissionDenied, 'chính mình'],
    ['CANNOT_DISABLE_OWN_ACCOUNT', Code.PermissionDenied, 'chính mình'],
    ['LAST_ACTIVE_ADMIN', Code.FailedPrecondition, 'cuối cùng'],
  ] as const)('maps Identity reason %s', (reason, grpcCode, text) => {
    const err = new ConnectError('refused', grpcCode, new Headers({ reason }));
    expect(toApiError(err).message).toContain(text);
  });
});

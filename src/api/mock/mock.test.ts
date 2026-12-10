import { describe, expect, it } from 'vitest';
import { ApiError } from '../errors';
import type { Api } from '../ports';
import { createTokenStore } from '../tokenStore';
import type { TurnEvent } from '../types';
import { createMockApi } from './index';

const FIXED_NOW = new Date('2026-01-01T00:00:00.000Z');

function setup() {
  const tokens = createTokenStore();
  const api = createMockApi({ tokens, runtime: { latencyMs: 0, now: () => FIXED_NOW } });
  return { api, tokens };
}

async function signIn(api: Api, tokens: ReturnType<typeof createTokenStore>, email: string, password: string) {
  const res = await api.auth.login(email, password);
  tokens.set(res.tokens);
  return res;
}

async function collect(events: AsyncIterable<TurnEvent>): Promise<TurnEvent[]> {
  const out: TurnEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}

describe('mock auth', () => {
  it('logs in the seeded candidate and returns a public user without password', async () => {
    const { api } = setup();
    const { user, tokens } = await api.auth.login('dev@example.com', 'dev12345');
    expect(user).toMatchObject({ email: 'dev@example.com', role: 'CANDIDATE', status: 'ACTIVE' });
    expect(user).not.toHaveProperty('password');
    expect(tokens.expiresAt).toBe(FIXED_NOW.getTime() + 15 * 60 * 1000);
  });

  it.each([
    ['dev@example.com', 'wrong-password'],
    ['nobody@example.com', 'dev12345'],
  ])('rejects %s with the same UNAUTHENTICATED message', async (email, password) => {
    const { api } = setup();
    await expect(api.auth.login(email, password)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
      message: 'Invalid email or password.',
    });
  });

  it('rejects duplicate registration with ALREADY_EXISTS', async () => {
    const { api } = setup();
    await expect(
      api.auth.register({ email: 'dev@example.com', password: 'longenough1', fullName: 'Dup' }),
    ).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
  });

  it('registers and returns the new user with tokens', async () => {
    const { api } = setup();
    const res = await api.auth.register({ email: 'new@example.com', password: 'longenough1', fullName: 'New' });
    expect(res.user).toMatchObject({ email: 'new@example.com', fullName: 'New', role: 'CANDIDATE' });
    expect(res.tokens.accessToken).not.toBe('');
    await expect(api.auth.refresh(res.tokens.refreshToken)).resolves.toBeDefined();
  });

  it('rotates refresh tokens: a used token cannot be reused', async () => {
    const { api } = setup();
    const { tokens } = await api.auth.login('dev@example.com', 'dev12345');
    await api.auth.refresh(tokens.refreshToken);
    await expect(api.auth.refresh(tokens.refreshToken)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('getMe fails closed without a token', async () => {
    const { api } = setup();
    await expect(api.auth.getMe()).rejects.toBeInstanceOf(ApiError);
  });

  it('denies admin ports to candidates', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    await expect(api.admin.listUsers()).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });
});

describe('mock interview', () => {
  it('streams feedback word by word, then ends with stop after maxTurns', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    const created = await api.interview.createSession({ mode: 'TOPIC', topic: 'Go concurrency', maxTurns: 2 });
    const started = await api.interview.startSession(created.id);
    let session = started.session;
    const firstCard = started.firstCard;
    expect(firstCard.question).not.toBe('');

    const lastEvents: TurnEvent[][] = [];
    for (let turnNo = 1; turnNo <= 2; turnNo++) {
      await api.interview.submitAnswer({
        sessionId: created.id,
        answer: 'Use a context and a channel with a waitgroup.',
        stateVersion: session.stateVersion,
      });
      const events = await collect(api.interview.streamTurn({ sessionId: created.id, turnNo }));
      lastEvents.push(events);
      session = (await api.interview.getSession(created.id)).session;
    }

    const first = lastEvents[0]!;
    expect(first.filter((e) => e.type === 'feedback_delta').length).toBeGreaterThan(3);
    expect(first.at(-1)).toMatchObject({ type: 'next', action: 'advance' });
    expect(lastEvents[1]!.at(-1)).toMatchObject({ type: 'next', action: 'stop' });
    expect(session.status).toBe('COMPLETED');
    expect(session.turnsAsked).toBe(2);

    const report = await api.interview.getReport(created.id);
    expect(report.skills.length).toBeGreaterThan(0);
  });

  it('rejects an answer with a stale stateVersion', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    const created = await api.interview.createSession({ mode: 'TOPIC', topic: 'Postgres' });
    const { session } = await api.interview.startSession(created.id);
    await expect(
      api.interview.submitAnswer({ sessionId: created.id, answer: 'x', stateVersion: session.stateVersion - 1 }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  it("hides other users' sessions as NOT_FOUND", async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'admin@example.com', 'admin123');
    await expect(api.interview.getSession('ses_seed_1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('lists only the caller sessions, newest first', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    const page = await api.interview.listSessions();
    expect(page.items.map((s) => s.id)).toEqual(['ses_seed_2', 'ses_seed_1']);
  });

  it('stops streaming when the signal aborts', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    const created = await api.interview.createSession({ mode: 'TOPIC', topic: 'k8s' });
    const { session } = await api.interview.startSession(created.id);
    await api.interview.submitAnswer({ sessionId: created.id, answer: 'dns', stateVersion: session.stateVersion });
    const controller = new AbortController();
    const seen: TurnEvent[] = [];
    await expect(async () => {
      for await (const e of api.interview.streamTurn({ sessionId: created.id, turnNo: 1 }, { signal: controller.signal })) {
        seen.push(e);
        controller.abort();
      }
    }).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(seen).toHaveLength(1);
  });
});

describe('mock profile & account deletion', () => {
  it('updates displayName in the mock db', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    const updated = await api.auth.updateProfile({ displayName: 'New Name' });
    expect(updated.fullName).toBe('New Name');
    const me = await api.auth.getMe();
    expect(me.fullName).toBe('New Name');
  });

  it('rejects empty displayName with INVALID_ARGUMENT', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    await expect(api.auth.updateProfile({ displayName: '   ' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });

  it('rejects deleteAccount with wrong password and keeps the user', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    await expect(api.auth.deleteAccount('wrong-pass')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(api.auth.getMe()).resolves.toMatchObject({ email: 'dev@example.com' });
  });

  it('throws UNAVAILABLE when simulateDeleteUnavailable is true', async () => {
    const tokens = createTokenStore();
    let unavailable = true;
    const api = createMockApi({
      tokens,
      runtime: { latencyMs: 0, now: () => FIXED_NOW, simulateDeleteUnavailable: () => unavailable },
    });
    await signIn(api, tokens, 'dev@example.com', 'dev12345');
    await expect(api.auth.deleteAccount('dev12345')).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    unavailable = false;
    await api.auth.deleteAccount('dev12345');
    expect(tokens.get()).toBeNull();
    await expect(api.auth.login('dev@example.com', 'dev12345')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});

describe('mock admin ingestDocuments', () => {
  it('accepts valid documents and creates a queued build job', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'admin@example.com', 'admin123');
    const res = await api.admin.ingestDocuments([
      {
        title: 'Go Context',
        contentMarkdown: '# Context\nDetails',
        sourceUrl: 'https://go.dev/blog/context',
        license: 'BSD-3-Clause',
        attribution: 'The Go Authors',
        hintSkillIds: ['go.concurrency'],
      },
    ]);
    expect(res).toMatchObject({ status: 'QUEUED', documentsAccepted: 1 });
    const jobs = await api.admin.listBuildJobs();
    expect(jobs[0]).toMatchObject({ id: res.jobId, skillIds: ['go.concurrency'], status: 'QUEUED' });
  });

  it('rejects documents missing license or source/attribution', async () => {
    const { api, tokens } = setup();
    await signIn(api, tokens, 'admin@example.com', 'admin123');
    await expect(
      api.admin.ingestDocuments([
        {
          title: 'No License',
          contentMarkdown: '# Doc',
          license: '',
          attribution: 'Author',
        },
      ]),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(
      api.admin.ingestDocuments([
        {
          title: 'No Source',
          contentMarkdown: '# Doc',
          license: 'MIT',
          attribution: '',
          sourceUrl: '',
        },
      ]),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});

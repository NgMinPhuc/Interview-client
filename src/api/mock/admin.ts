import { ApiError } from '../errors';
import type { AdminApi } from '../ports';
import type { AdminReport, AdminSessionSummary, SkillReport } from '../types';
import { requireAdmin, toPublicUser, type MockDb } from './db';
import { wait } from './runtime';
import { MOCK_CARDS } from './seed';

const PRACTICE_DISCLAIMER = 'Điểm luyện tập — chỉ dùng để tự ôn tập, không phải đánh giá tuyển dụng chính thức.';

export function createMockAdmin(db: MockDb): AdminApi {
  const { runtime } = db;

  async function guarded(signal: AbortSignal | undefined) {
    await wait(runtime.latencyMs, signal);
    return requireAdmin(db);
  }

  function findUser(userId: string) {
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ApiError('NOT_FOUND', 'User not found.');
    return user;
  }

  function findCard(cardId: string) {
    const card = db.cards.find((c) => c.id === cardId);
    if (!card) throw new ApiError('NOT_FOUND', 'Card not found.');
    return card;
  }

  return {
    async listUsers(input, opts) {
      await guarded(opts?.signal);
      const q = input?.search?.trim().toLowerCase();
      return db.users
        .filter((u) => !q || u.email.includes(q) || u.fullName.toLowerCase().includes(q))
        .map(toPublicUser);
    },
    async setRole(userId, role, opts) {
      const admin = await guarded(opts?.signal);
      if (admin.id === userId) throw new ApiError('INVALID_ARGUMENT', 'You cannot change your own role.');
      const user = findUser(userId);
      user.role = role;
      return toPublicUser(user);
    },
    async setStatus(userId, status, opts) {
      const admin = await guarded(opts?.signal);
      if (admin.id === userId) throw new ApiError('INVALID_ARGUMENT', 'You cannot disable your own account.');
      const user = findUser(userId);
      user.status = status;
      return toPublicUser(user);
    },
    async listCards(filter, opts) {
      await guarded(opts?.signal);
      const filtered = db.cards.filter(
        (c) => (!filter?.skillId || c.skillId === filter.skillId) && (!filter?.status || c.status === filter.status),
      );
      const pageSize = filter?.pageSize ?? 50;
      const offset = filter?.cursor ? Number(filter.cursor) || 0 : 0;
      const items = filtered.slice(offset, offset + pageSize);
      const nextOffset = offset + items.length;
      return {
        items,
        nextCursor: nextOffset < filtered.length ? String(nextOffset) : undefined,
        totalSize: filtered.length,
      };
    },
    async rejectCard(cardId, opts) {
      await guarded(opts?.signal);
      const card = findCard(cardId);
      card.status = 'REJECTED';
      return card;
    },
    async listBuildJobs(opts) {
      await guarded(opts?.signal);
      return [...db.jobs].reverse();
    },
    async startBuildJob(skillIds, opts) {
      await guarded(opts?.signal);
      if (skillIds.length === 0) throw new ApiError('INVALID_ARGUMENT', 'Pick at least one skill.');
      const job = {
        id: runtime.newId('job'),
        skillIds,
        status: 'QUEUED' as const,
        progress: 0,
        createdAt: runtime.now().toISOString(),
      };
      db.jobs.push(job);
      return job;
    },
    async ingestDocuments(docs, opts) {
      await guarded(opts?.signal);
      if (docs.length === 0) throw new ApiError('INVALID_ARGUMENT', 'Provide at least one document.');
      const skillSet = new Set<string>();
      for (const doc of docs) {
        if (!doc.title.trim()) throw new ApiError('INVALID_ARGUMENT', 'Document title is required.');
        if (!doc.contentMarkdown.trim()) {
          throw new ApiError('INVALID_ARGUMENT', 'Document markdown content is required.');
        }
        if (!doc.license.trim()) throw new ApiError('INVALID_ARGUMENT', 'Document license is required.');
        if (!doc.attribution.trim() && !doc.sourceUrl?.trim()) {
          throw new ApiError('INVALID_ARGUMENT', 'Document source URL or attribution is required.');
        }
        for (const s of doc.hintSkillIds ?? []) {
          const trimmed = s.trim();
          if (trimmed) skillSet.add(trimmed);
        }
      }
      const skillIds = skillSet.size > 0 ? Array.from(skillSet) : ['kb.ingest'];
      const job = {
        id: runtime.newId('job'),
        skillIds,
        status: 'QUEUED' as const,
        progress: 0,
        createdAt: runtime.now().toISOString(),
      };
      db.jobs.push(job);
      return {
        jobId: job.id,
        status: job.status,
        documentsAccepted: docs.length,
      };
    },
    async getStats(opts) {
      await guarded(opts?.signal);
      return {
        users: db.users.length,
        sessions: db.sessions.size,
        activeCards: db.cards.filter((c) => c.status === 'ACTIVE').length,
        rejectedCards: db.cards.filter((c) => c.status === 'REJECTED').length,
        runningJobs: db.jobs.filter((j) => j.status === 'RUNNING' || j.status === 'QUEUED').length,
      };
    },
    async listUserSessions(input, opts) {
      await guarded(opts?.signal);
      findUser(input.userId);
      const summaries: AdminSessionSummary[] = [];
      for (const entry of db.sessions.values()) {
        if (entry.ownerId !== input.userId) continue;
        const status = entry.session.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE';
        if (input.status && status !== input.status) continue;
        summaries.push({
          sessionId: entry.session.id,
          userId: entry.ownerId,
          cvId: entry.session.mode === 'PERSONALIZED' ? 'cv_seed_1' : '',
          jdId: entry.session.mode === 'JD' ? 'jd_seed_1' : '',
          status,
          turnCount: entry.session.turnsAsked,
          overallScore: status === 'COMPLETED' ? 76 : 0,
          startedAt: entry.session.createdAt,
          completedAt: status === 'COMPLETED' ? entry.session.createdAt : undefined,
          userAdvice: 'Ôn lại channel draining và giới hạn phạm vi lock trong Go.',
          recruiterSummary: 'Ứng viên nắm được kiến thức nền tảng Go concurrency và PostgreSQL indexing.',
          adminNotes: 'trace_id=trc_mock_01 | model=claude-3-5-haiku | turns=2 | cost=$0.0042 | p95=420ms',
          disclaimer: PRACTICE_DISCLAIMER,
        });
      }
      return { items: summaries };
    },
    async getAdminReport(input, opts) {
      await guarded(opts?.signal);
      const entry = db.sessions.get(input.sessionId);
      if (!entry) throw new ApiError('NOT_FOUND', 'Session not found.');
      const status = entry.session.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE';
      const skills: SkillReport[] = entry.turns.map((t, idx) => {
        const card = MOCK_CARDS.find((c) => c.cardId === t.card.cardId);
        return {
          skillId: t.card.skillId,
          score: idx === 0 ? 78 : 74,
          covered: card ? [card.nuggets[0]?.text ?? 'Core concept'] : ['Core concept'],
          missing: card && card.nuggets[1] ? [card.nuggets[1].text] : [],
          citations: t.sources,
          toReview: card && card.nuggets[2] ? [card.nuggets[2].text] : [],
        };
      });
      const base: AdminReport = {
        sessionId: entry.session.id,
        view: input.view,
        status,
        overallScore: status === 'COMPLETED' ? 76 : 0,
        skills,
        outOfKbSkills: [{ skillId: 'redis.cluster', name: 'Redis Cluster' }],
        startedAt: entry.session.createdAt,
        completedAt: status === 'COMPLETED' ? entry.session.createdAt : undefined,
        userAdvice:
          input.view === 'USER' || input.view === 'ADMIN'
            ? 'Tập trung ôn tập cách đóng channel an toàn với context và tránh giữ mutex qua lời gọi blocking.'
            : '',
        recruiterSummary:
          input.view === 'RECRUITER' || input.view === 'ADMIN'
            ? 'Ứng viên thể hiện nền tảng vững ở go.concurrency và postgres.indexing; cần đào sâu thêm về edge-case.'
            : '',
        adminNotes:
          input.view === 'ADMIN'
            ? 'trace_id=trc_mock_01 | model=claude-3-5-haiku | guard=jev-noul (PASS) | tokens=1,420 | cost=$0.0042 | latency_p95=420ms'
            : '',
        disclaimer: PRACTICE_DISCLAIMER,
      };
      return base;
    },
  };
}

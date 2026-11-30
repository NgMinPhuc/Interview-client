import { ApiError } from '../errors';
import type { AdminApi } from '../ports';
import { requireAdmin, toPublicUser, type MockDb } from './db';
import { wait } from './runtime';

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
      return db.cards.filter(
        (c) => (!filter?.skillId || c.skillId === filter.skillId) && (!filter?.status || c.status === filter.status),
      );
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
  };
}

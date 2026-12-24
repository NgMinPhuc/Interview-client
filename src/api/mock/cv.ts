import { ApiError } from '../errors';
import type { CvApi } from '../ports';
import type { CvProfile, CvSuggestion } from '../types';
import { currentUser, type MockDb } from './db';
import { wait } from './runtime';

const MAX_CV_CHARS = 50_000;

const SUGGESTIONS: CvSuggestion[] = [
  {
    section: 'Experience > Payments API',
    original: 'Worked on backend services.',
    rewritten: 'Built Go services for the payments API, using context cancellation to prevent goroutine leaks.',
    sources: [
      { chunkId: 'go-ctx-01', title: 'Go Concurrency Patterns: Context', headingPath: 'Cancellation > Done channel', snippet: 'ctx.Done() is closed when the work should be cancelled.' },
    ],
    verdict: 'PASS',
  },
  {
    section: 'Projects > Analytics DB',
    original: 'Optimised slow queries.',
    rewritten: 'Cut p95 query latency by adding a composite B-tree index matching the filter and sort order.',
    sources: [
      { chunkId: 'pg-idx-01', title: 'PostgreSQL Docs: Multicolumn Indexes', headingPath: 'Indexes > Multicolumn Indexes', snippet: 'A multicolumn B-tree index is most efficient with constraints on leading columns.' },
    ],
    verdict: 'DOWNGRADED',
  },
];

export function createMockCv(db: MockDb): CvApi {
  const { runtime } = db;

  function profileFor(userId: string, text: string): CvProfile {
    const lower = text.toLowerCase();
    const known = ['go.concurrency', 'postgres.indexing', 'k8s.networking', 'react.hooks'];
    const keyword = (id: string) => id.split('.')[0]!;
    const skills = known.map((skillId) => ({
      skillId,
      level: lower.includes(keyword(skillId)) ? ('STRONG' as const) : ('GAP' as const),
    }));
    return {
      id: `cvp_${userId}`,
      skills,
      gaps: skills.filter((s) => s.level === 'GAP').map((s) => s.skillId),
      updatedAt: runtime.now().toISOString(),
    };
  }

  const profiles = new Map<string, CvProfile>();
  const lastJds = new Map<string, { id: string; title: string }>();
  /** Keyed by `userId:jdId`; cleared when the CV changes. */
  const savedSuggestions = new Map<string, CvSuggestion[]>();
  const clearSavedSuggestions = (userId: string) => {
    for (const key of savedSuggestions.keys()) {
      if (key.startsWith(`${userId}:`)) savedSuggestions.delete(key);
    }
  };

  return {
    async uploadCv(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = currentUser(db);
      const text = 'text' in input ? input.text : await input.file.text();
      if (!text.trim()) throw new ApiError('INVALID_ARGUMENT', 'Nội dung CV đang trống.');
      if (text.length > MAX_CV_CHARS) throw new ApiError('INVALID_ARGUMENT', 'The CV is too long (max 50,000 characters).');
      db.cvText.set(user.id, text);
      clearSavedSuggestions(user.id);
      const activeJd = lastJds.get(user.id);
      const profile: CvProfile = {
        ...profileFor(user.id, text),
        ...(activeJd ? { activeJd } : {}),
      };
      profiles.set(user.id, profile);
      return profile;
    },
    async createJd(text, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = currentUser(db);
      if (!text.trim()) throw new ApiError('INVALID_ARGUMENT', 'The job description is empty.');
      const jdId = runtime.newId('jd');
      const title = text.split('\n')[0]?.trim().slice(0, 80) || 'Job Description';
      lastJds.set(user.id, { id: jdId, title });
      const existing = profiles.get(user.id);
      if (existing) {
        profiles.set(user.id, { ...existing, activeJd: { id: jdId, title } });
      }
      return { jdId, title };
    },
    async getProfile(opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = currentUser(db);
      const profile = profiles.get(user.id) ?? null;
      if (!profile) return null;
      const activeJd = opts?.jdId
        ? { id: opts.jdId, title: opts.jdTitle || lastJds.get(user.id)?.title || 'Job Description' }
        : lastJds.get(user.id);
      return activeJd ? { ...profile, activeJd } : profile;
    },
    async deleteAllCvs(opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = currentUser(db);
      const hadCv = profiles.has(user.id) || db.cvText.has(user.id);
      profiles.delete(user.id);
      db.cvText.delete(user.id);
      clearSavedSuggestions(user.id);
      return { deletedCount: hadCv ? 1 : 0, failedIds: [] };
    },
    async listSuggestions(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      return savedSuggestions.get(`${currentUser(db).id}:${input.jdId}`) ?? [];
    },
    async *suggestImprovements(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = currentUser(db);
      if (!db.cvText.has(user.id)) throw new ApiError('NOT_FOUND', 'Upload a CV first.');
      for (const suggestion of SUGGESTIONS) {
        await wait(runtime.latencyMs, opts?.signal);
        yield suggestion;
      }
      const jdId = input.jdId ?? lastJds.get(user.id)?.id;
      if (jdId) savedSuggestions.set(`${user.id}:${jdId}`, SUGGESTIONS);
    },
  };
}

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

  return {
    async uploadCv(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = currentUser(db);
      const text = 'text' in input ? input.text : await input.file.text();
      if (!text.trim()) throw new ApiError('INVALID_ARGUMENT', 'The CV is empty. Paste text or choose another file.');
      if (text.length > MAX_CV_CHARS) throw new ApiError('INVALID_ARGUMENT', 'The CV is too long (max 50,000 characters).');
      db.cvText.set(user.id, text);
      const profile = profileFor(user.id, text);
      profiles.set(user.id, profile);
      return profile;
    },
    async createJd(text, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      currentUser(db);
      if (!text.trim()) throw new ApiError('INVALID_ARGUMENT', 'The job description is empty.');
      return { jdId: runtime.newId('jd') };
    },
    async getProfile(opts) {
      await wait(runtime.latencyMs, opts?.signal);
      return profiles.get(currentUser(db).id) ?? null;
    },
    async *suggestImprovements(_input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = currentUser(db);
      if (!db.cvText.has(user.id)) throw new ApiError('NOT_FOUND', 'Upload a CV first.');
      for (const suggestion of SUGGESTIONS) {
        await wait(runtime.latencyMs, opts?.signal);
        yield suggestion;
      }
    },
  };
}

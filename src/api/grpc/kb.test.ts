import { Code, ConnectError, type Transport } from '@connectrpc/connect';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuildJobStatus } from '../../gen/ai/admin_service_pb';
import { buildDocumentId, createGrpcAdminKb, TRACKED_JOBS_STORAGE_KEY } from './kb';

function makeCard(id: string, rejected = false) {
  return {
    cardId: id,
    skillIds: ['go.concurrency'],
    questionText: `Question ${id}`,
    nuggets: [{ text: 'n1', verified: true }],
    rejected,
  };
}

describe('buildDocumentId (M2)', () => {
  it('builds doc_<slug>-<8hex> deterministically from title and sourceUrl', () => {
    const id1 = buildDocumentId('Go Concurrency: Channels & Mutexes!', 'https://example.com/go');
    const id2 = buildDocumentId('Go Concurrency: Channels & Mutexes!', 'https://example.com/go');
    const id3 = buildDocumentId('Go Concurrency: Channels & Mutexes!', 'https://example.com/other');

    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).toMatch(/^doc_go-concurrency-channels-mutexes-[0-9a-f]{8}$/);
  });

  it('caps slug length at 60 chars and falls back when title has no ASCII alphanumerics', () => {
    const longTitle = 'a'.repeat(80);
    const longId = buildDocumentId(longTitle);
    expect(longId).toMatch(/^doc_[a-z0-9-]{1,60}-[0-9a-f]{8}$/);
    const slug = longId.slice(4, -9);
    expect(slug.length).toBeLessThanOrEqual(60);

    const fallbackId = buildDocumentId('!!!   ');
    expect(fallbackId).toMatch(/^doc_untitled-[0-9a-f]{8}$/);
  });
});

describe('createGrpcAdminKb', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('M1: listCards fetches a single page at a time and returns totalSize and nextCursor', async () => {
    const unary = vi.fn(async (method: { localName: string }, _signal: unknown, _t: unknown, _h: unknown, req: Record<string, unknown>) => {
      if (method.localName === 'listCards') {
        expect(req.includeRejected).toBe(false);
        return {
          message: {
            cards: [makeCard('c1'), makeCard('c2')],
            page: { nextPageToken: 'tok-2', totalSize: 9771 },
          },
        };
      }
      throw new Error(`Unexpected RPC: ${method.localName}`);
    });
    const kb = createGrpcAdminKb({ unary, stream: vi.fn() } as unknown as Transport);

    const page = await kb.listCards({ status: 'ACTIVE', pageSize: 2 });
    expect(unary).toHaveBeenCalledTimes(1);
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBe('tok-2');
    expect(page.totalSize).toBe(9771);
  });

  it('M1: listCards with status=REJECTED scans bounded pages with max page_size=100 and marks partial when limit reached', async () => {
    let calls = 0;
    const requestedPageSizes: number[] = [];
    const unary = vi.fn(async (method: { localName: string }, _s: unknown, _t: unknown, _h: unknown, req: { page?: { pageSize?: number } }) => {
      if (method.localName === 'listCards') {
        calls += 1;
        requestedPageSizes.push(req.page?.pageSize ?? 0);
        return {
          message: {
            cards: [makeCard(`a-${calls}`, false), makeCard(`r-${calls}`, true)],
            page: { nextPageToken: `tok-${calls + 1}`, totalSize: 5000 },
          },
        };
      }
      throw new Error(`Unexpected RPC: ${method.localName}`);
    });
    const kb = createGrpcAdminKb({ unary, stream: vi.fn() } as unknown as Transport);

    const page = await kb.listCards({ status: 'REJECTED' });
    expect(calls).toBe(10);
    expect(requestedPageSizes.every((size) => size === 100)).toBe(true);
    expect(page.items).toHaveLength(10);
    expect(page.items.every((c) => c.status === 'REJECTED')).toBe(true);
    expect(page.nextCursor).toBe('tok-11');
    expect(page.partial).toBe(true);
  });

  it('M2: ingestDocuments sends a stable documentId on every document', async () => {
    let sentDocs: Array<Record<string, unknown>> = [];
    const unary = vi.fn(async (method: { localName: string }, _s: unknown, _t: unknown, _h: unknown, req: { documents?: Array<Record<string, unknown>> }) => {
      if (method.localName === 'ingestDocuments') {
        sentDocs = req.documents ?? [];
        return { message: { jobId: 'job-ingest-1', status: BuildJobStatus.QUEUED, documentsAccepted: 1 } };
      }
      throw new Error(`Unexpected RPC: ${method.localName}`);
    });
    const kb = createGrpcAdminKb({ unary, stream: vi.fn() } as unknown as Transport);

    await kb.ingestDocuments([
      {
        title: 'Postgres Indexing',
        sourceUrl: 'https://example.com/pg',
        license: 'CC-BY-4.0',
        attribution: 'Team',
        contentMarkdown: '# PG',
      },
    ]);

    expect(sentDocs).toHaveLength(1);
    expect(sentDocs[0]?.documentId).toBe(buildDocumentId('Postgres Indexing', 'https://example.com/pg'));
  });

  it('M3: persists last 20 job IDs in localStorage across reloads and drops NOT_FOUND IDs', async () => {
    const statuses: Record<string, BuildJobStatus | 'NOT_FOUND'> = {
      'job-21': BuildJobStatus.RUNNING,
      'job-20': 'NOT_FOUND',
    };
    let nextId = 0;
    const unary = vi.fn(async (method: { localName: string }, _s: unknown, _t: unknown, _h: unknown, req: { jobId?: string }) => {
      if (method.localName === 'buildCardBank') {
        nextId += 1;
        return { message: { jobId: `job-${nextId}` } };
      }
      if (method.localName === 'getBuildJob') {
        const id = req.jobId ?? '';
        const st = statuses[id] ?? BuildJobStatus.COMPLETED;
        if (st === 'NOT_FOUND') throw new ConnectError('missing', Code.NotFound);
        return {
          message: { jobId: id, skillIds: ['go.concurrency'], status: st, progress: 0.5 },
        };
      }
      throw new Error(`Unexpected RPC: ${method.localName}`);
    });

    const kb1 = createGrpcAdminKb({ unary, stream: vi.fn() } as unknown as Transport);
    for (let i = 0; i < 21; i += 1) {
      await kb1.startBuildJob(['go.concurrency']);
    }

    const stored = JSON.parse(localStorage.getItem(TRACKED_JOBS_STORAGE_KEY) ?? '[]') as string[];
    expect(stored).toHaveLength(20);
    expect(stored[0]).toBe('job-21');
    expect(stored).not.toContain('job-1');

    // Simulate reload with a fresh client instance
    const kb2 = createGrpcAdminKb({ unary, stream: vi.fn() } as unknown as Transport);
    const jobs = await kb2.listBuildJobs();
    expect(jobs).toHaveLength(19);
    expect(jobs.map((j) => j.id)).not.toContain('job-20');

    const storedAfter = JSON.parse(localStorage.getItem(TRACKED_JOBS_STORAGE_KEY) ?? '[]') as string[];
    expect(storedAfter).not.toContain('job-20');
  });

  it('M4: getStats uses page.totalSize, omits sessions, and counts only QUEUED/RUNNING jobs', async () => {
    localStorage.setItem(TRACKED_JOBS_STORAGE_KEY, JSON.stringify(['j-run', 'j-done', 'j-queued']));
    const unary = vi.fn(async (method: { localName: string }, _s: unknown, _t: unknown, _h: unknown, req: { includeRejected?: boolean; jobId?: string }) => {
      if (method.localName === 'listCards') {
        return {
          message: {
            cards: [makeCard('c1')],
            page: { totalSize: req.includeRejected ? 9771 : 9500 },
          },
        };
      }
      if (method.localName === 'listUsers') {
        return { message: { users: [], page: { totalSize: 42 } } };
      }
      if (method.localName === 'getBuildJob') {
        const map: Record<string, BuildJobStatus> = {
          'j-run': BuildJobStatus.RUNNING,
          'j-done': BuildJobStatus.COMPLETED,
          'j-queued': BuildJobStatus.QUEUED,
        };
        return {
          message: { jobId: req.jobId, skillIds: ['go'], status: map[req.jobId ?? ''], progress: 0.5 },
        };
      }
      throw new Error(`Unexpected RPC: ${method.localName}`);
    });

    const kb = createGrpcAdminKb({ unary, stream: vi.fn() } as unknown as Transport);
    const stats = await kb.getStats();
    expect(stats).toEqual({
      users: 42,
      activeCards: 9500,
      rejectedCards: 271,
      runningJobs: 2,
    });
    expect(stats.sessions).toBeUndefined();
  });

  it('getStats surfaces errors from listUsers instead of swallowing them into 0', async () => {
    const unary = vi.fn(async (method: { localName: string }) => {
      if (method.localName === 'listCards') {
        return { message: { cards: [], page: { totalSize: 10 } } };
      }
      if (method.localName === 'listUsers') {
        throw new ConnectError('identity down', Code.Unavailable);
      }
      throw new Error(`Unexpected RPC: ${method.localName}`);
    });
    const kb = createGrpcAdminKb({ unary, stream: vi.fn() } as unknown as Transport);
    await expect(kb.getStats()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});

import { Code, ConnectError, createClient, type Client, type Transport } from '@connectrpc/connect';
import { AdminService } from '../../gen/ai/admin_service_pb';
import { IdentityService } from '../../gen/identity/identity_pb';
import type { AdminApi } from '../ports';
import type { AdminStats, BuildJob, KbCard } from '../types';
import { call } from './errors';
import { toBuildJob, toBuildJobStatus, toKbCard } from './interviewMappers';
import { nextPageToken, pageRequest } from './mappers';

const DEFAULT_CARDS_PAGE_SIZE = 50;
const MAX_CARDS_PAGE_SIZE = 100;
const REJECTED_TARGET_MATCHES = 50;
const MAX_REJECTED_SCAN_PAGES = 10;
const MAX_TRACKED_JOBS = 20;

export const TRACKED_JOBS_STORAGE_KEY = 'mockterm.admin.trackedJobIds';

/** Small non-crypto 32-bit FNV-1a hash (8 lowercase hex chars), safe on plain HTTP. */
function fnv1a32Hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Stable client-side document ID: `doc_<slug>-<8hex>`. */
export function buildDocumentId(title: string, sourceUrl?: string): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/, '') || 'untitled';
  return `doc_${slug}-${fnv1a32Hex(`${title}\0${sourceUrl ?? ''}`)}`;
}

function loadTrackedJobIds(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(TRACKED_JOBS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, MAX_TRACKED_JOBS);
  } catch {
    return [];
  }
}

function saveTrackedJobIds(ids: string[]): void {
  try {
    globalThis.localStorage?.setItem(TRACKED_JOBS_STORAGE_KEY, JSON.stringify(ids.slice(0, MAX_TRACKED_JOBS)));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export type AdminKbApi = Pick<
  AdminApi,
  'listCards' | 'rejectCard' | 'listBuildJobs' | 'startBuildJob' | 'ingestDocuments' | 'getStats'
>;

/** KB & Card Bank admin: `ai.AdminService` over gRPC-web. */
export function createGrpcAdminKb(transport: Transport): AdminKbApi {
  const client: Client<typeof AdminService> = createClient(AdminService, transport);
  const identityClient: Client<typeof IdentityService> = createClient(IdentityService, transport);
  let trackedJobIds = loadTrackedJobIds();

  function trackJobId(jobId: string): void {
    if (!jobId) return;
    trackedJobIds = [jobId, ...trackedJobIds.filter((id) => id !== jobId)].slice(0, MAX_TRACKED_JOBS);
    saveTrackedJobIds(trackedJobIds);
  }

  function dropJobId(jobId: string): void {
    const next = trackedJobIds.filter((id) => id !== jobId);
    if (next.length !== trackedJobIds.length) {
      trackedJobIds = next;
      saveTrackedJobIds(trackedJobIds);
    }
  }

  async function fetchTrackedJobs(signal: AbortSignal | undefined): Promise<BuildJob[]> {
    const jobs: BuildJob[] = [];
    for (const jobId of [...trackedJobIds]) {
      try {
        const res = await client.getBuildJob({ jobId }, { signal });
        jobs.push(toBuildJob(res));
      } catch (err) {
        if (err instanceof ConnectError && err.code === Code.NotFound) {
          dropJobId(jobId);
          continue;
        }
        throw err;
      }
    }
    return jobs;
  }

  return {
    listCards: (filter, opts) =>
      call(async () => {
        const pageSize = filter?.pageSize ?? DEFAULT_CARDS_PAGE_SIZE;
        if (filter?.status === 'REJECTED') {
          const scanPageSize = filter.pageSize ?? MAX_CARDS_PAGE_SIZE;
          const matched: KbCard[] = [];
          let token = filter.cursor ?? '';
          let next: string | undefined;
          let pagesScanned = 0;
          while (pagesScanned < MAX_REJECTED_SCAN_PAGES) {
            const res = await client.listCards(
              {
                skillId: filter.skillId ?? '',
                includeRejected: true,
                page: pageRequest(scanPageSize, token),
              },
              { signal: opts?.signal },
            );
            matched.push(...res.cards.map(toKbCard).filter((c) => c.status === 'REJECTED'));
            next = nextPageToken(res.page);
            pagesScanned += 1;
            if (!next || matched.length >= REJECTED_TARGET_MATCHES) break;
            token = next;
          }
          const partial = Boolean(next) && matched.length < REJECTED_TARGET_MATCHES;
          return {
            items: matched,
            nextCursor: next,
            partial,
          };
        }

        const res = await client.listCards(
          {
            skillId: filter?.skillId ?? '',
            includeRejected: filter?.status !== 'ACTIVE',
            page: pageRequest(pageSize, filter?.cursor ?? ''),
          },
          { signal: opts?.signal },
        );
        const items = res.cards.map(toKbCard);
        return {
          items: filter?.status ? items.filter((c) => c.status === filter.status) : items,
          nextCursor: nextPageToken(res.page),
          totalSize: res.page?.totalSize,
        };
      }),

    rejectCard: (cardId, opts) =>
      call(async () => {
        await client.rejectCard({ cardId, reason: 'rejected from admin console' }, { signal: opts?.signal });
        return {
          id: cardId,
          skillId: '',
          question: '',
          nuggets: [],
          status: 'REJECTED',
          verified: false,
        };
      }),

    listBuildJobs: (opts) => call(() => fetchTrackedJobs(opts?.signal)),

    startBuildJob: (skillIds, opts) =>
      call(async () => {
        const res = await client.buildCardBank({ skillIds }, { signal: opts?.signal });
        trackJobId(res.jobId);
        return {
          id: res.jobId,
          skillIds,
          status: 'QUEUED',
          progress: 0,
          createdAt: new Date().toISOString(),
        };
      }),

    ingestDocuments: (docs, opts) =>
      call(async () => {
        const res = await client.ingestDocuments(
          {
            documents: docs.map((d) => ({
              documentId: buildDocumentId(d.title, d.sourceUrl),
              title: d.title,
              sourceUrl: d.sourceUrl ?? '',
              license: d.license,
              attribution: d.attribution,
              contentMarkdown: d.contentMarkdown,
              hintSkillIds: d.hintSkillIds ?? [],
            })),
          },
          { signal: opts?.signal },
        );
        trackJobId(res.jobId);
        return {
          jobId: res.jobId,
          status: toBuildJobStatus(res.status),
          documentsAccepted: res.documentsAccepted,
        };
      }),

    getStats: (opts) =>
      call(async () => {
        const signal = opts?.signal;
        const [activeRes, allRes, usersCount, jobs] = await Promise.all([
          client.listCards({ includeRejected: false, page: pageRequest(1, '') }, { signal }),
          client.listCards({ includeRejected: true, page: pageRequest(1, '') }, { signal }),
          identityClient
            .listUsers({ page: pageRequest(1, '') }, { signal })
            .then((r) => r.page?.totalSize || r.users.length)
            .catch(() => 0),
          fetchTrackedJobs(signal).catch((): BuildJob[] => []),
        ]);
        const activeCards = activeRes.page?.totalSize ?? activeRes.cards.length;
        const totalCards = allRes.page?.totalSize ?? allRes.cards.length;
        return {
          users: usersCount,
          activeCards,
          rejectedCards: Math.max(0, totalCards - activeCards),
          runningJobs: jobs.filter((j) => j.status === 'QUEUED' || j.status === 'RUNNING').length,
        } satisfies AdminStats;
      }),
  };
}

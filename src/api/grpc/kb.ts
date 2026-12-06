import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { AdminService } from '../../gen/ai/admin_service_pb';
import { IdentityService } from '../../gen/identity/identity_pb';
import type { AdminApi } from '../ports';
import type { AdminStats, BuildJob, KbCard } from '../types';
import { call } from './errors';
import { toBuildJob, toBuildJobStatus, toKbCard } from './interviewMappers';
import { nextPageToken, pageRequest } from './mappers';

const CARDS_PAGE_SIZE = 100;
const MAX_CARD_PAGES = 20;

export type AdminKbApi = Pick<
  AdminApi,
  'listCards' | 'rejectCard' | 'listBuildJobs' | 'startBuildJob' | 'ingestDocuments' | 'getStats'
>;

/** KB & Card Bank admin: `ai.AdminService` over gRPC-web. */
export function createGrpcAdminKb(transport: Transport): AdminKbApi {
  const client: Client<typeof AdminService> = createClient(AdminService, transport);
  const identityClient: Client<typeof IdentityService> = createClient(IdentityService, transport);
  const trackedJobIds: string[] = [];

  return {
    listCards: (filter, opts) =>
      call(async () => {
        const cards: KbCard[] = [];
        let token = '';
        for (let i = 0; i < MAX_CARD_PAGES; i += 1) {
          const res = await client.listCards(
            {
              skillId: filter?.skillId ?? '',
              includeRejected: filter?.status !== 'ACTIVE',
              page: pageRequest(CARDS_PAGE_SIZE, token),
            },
            { signal: opts?.signal },
          );
          cards.push(...res.cards.map(toKbCard));
          const next = nextPageToken(res.page);
          if (!next) break;
          token = next;
        }
        return filter?.status ? cards.filter((c) => c.status === filter.status) : cards;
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

    listBuildJobs: (opts) =>
      call(async () => {
        const jobs: BuildJob[] = [];
        for (const jobId of trackedJobIds) {
          const res = await client.getBuildJob({ jobId }, { signal: opts?.signal });
          jobs.push(toBuildJob(res));
        }
        return jobs;
      }),

    startBuildJob: (skillIds, opts) =>
      call(async () => {
        const res = await client.buildCardBank({ skillIds }, { signal: opts?.signal });
        if (res.jobId && !trackedJobIds.includes(res.jobId)) trackedJobIds.unshift(res.jobId);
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
        if (res.jobId && !trackedJobIds.includes(res.jobId)) trackedJobIds.unshift(res.jobId);
        return {
          jobId: res.jobId,
          status: toBuildJobStatus(res.status),
          documentsAccepted: res.documentsAccepted,
        };
      }),

    getStats: (opts) =>
      call(async () => {
        const signal = opts?.signal;
        const [cardsRes, usersCount] = await Promise.all([
          client.listCards({ includeRejected: true, page: pageRequest(CARDS_PAGE_SIZE, '') }, { signal }),
          identityClient
            .listUsers({ page: pageRequest(1, '') }, { signal })
            .then((r) => r.page?.totalSize || r.users.length)
            .catch(() => 0),
        ]);
        const cards = cardsRes.cards.map(toKbCard);
        return {
          users: usersCount,
          sessions: 0,
          activeCards: cards.filter((c) => c.status === 'ACTIVE').length,
          rejectedCards: cards.filter((c) => c.status === 'REJECTED').length,
          runningJobs: trackedJobIds.length,
        } satisfies AdminStats;
      }),
  };
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { describeError, type BuildJob } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { Badge, EmptyState, ErrorBox, Panel, Spinner, type BadgeTone } from '../../ui';
import { AdminOverviewAnalytics } from './AdminCharts';
import { adminKeys } from './queries';
import { StatsCards } from './StatsCards';

const QUICK_ACTIONS = [
  {
    to: '/admin/users',
    title: 'Users Directory',
    description: 'Search registered accounts, update roles, and enable or disable access.',
    cta: 'Manage users',
  },
  {
    to: '/admin/kb',
    title: 'Knowledge Base',
    description: 'Filter question cards by skill or status, review key points, and reject entries.',
    cta: 'Browse cards',
  },
  {
    to: '/admin/jobs',
    title: 'Build Jobs',
    description: 'Launch new KB indexing jobs and track segmented pipeline progress.',
    cta: 'Open pipeline',
  },
];

const JOB_TONES: Record<BuildJob['status'], BadgeTone> = {
  QUEUED: 'neutral',
  RUNNING: 'warn',
  DONE: 'accent',
  FAILED: 'danger',
};

function computeProgress(progress: number): number {
  const safe = Number.isFinite(progress) ? progress : 0;
  const clamped = Math.max(0, Math.min(1, safe));
  return Math.round(clamped * 100);
}

/** Admin overview (`/admin`): system KPIs, quick actions, and recent build jobs status. */
export function OverviewPage() {
  const api = useApi();
  const jobsQuery = useQuery({
    queryKey: adminKeys.jobs,
    queryFn: ({ signal }) => api.admin.listBuildJobs({ signal }),
    refetchInterval: (query) => {
      const jobs = query.state.data;
      return jobs?.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING') ? 3_000 : false;
    },
  });

  const recentJobs = jobsQuery.data?.slice(0, 5) ?? [];

  return (
    <div className="space-y-6">
      <StatsCards />

      <AdminOverviewAnalytics />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Quick Actions" as="h2">
          <div className="space-y-3">
            {QUICK_ACTIONS.map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className="adm-card adm-card-interactive group flex items-center justify-between gap-4 bg-bg/70 p-4 hover:border-accent/60 hover:bg-elevated/60"
              >
                <div className="min-w-0 space-y-1">
                  <p className="m-0 font-sans text-sm font-semibold text-fg transition-colors group-hover:text-accent">
                    {action.title}
                  </p>
                  <p className="m-0 font-sans text-xs text-muted">{action.description}</p>
                </div>
                <span className="shrink-0 font-sans text-xs font-medium text-accent transition-transform group-hover:translate-x-0.5">
                  {action.cta} →
                </span>
              </Link>
            ))}
          </div>
        </Panel>

        <Panel
          title="Recent Build Jobs"
          as="h2"
          actions={
            <Link to="/admin/jobs" className="font-sans text-xs font-medium text-accent hover:underline">
              View all
            </Link>
          }
        >
          {jobsQuery.isPending ? (
            <Spinner label="Loading recent build jobs" />
          ) : jobsQuery.error ? (
            <ErrorBox message={describeError(jobsQuery.error)} onRetry={() => void jobsQuery.refetch()} />
          ) : recentJobs.length === 0 ? (
            <EmptyState
              title="No build jobs yet"
              hint="Start a build pipeline from the Build Jobs page to generate cards."
            />
          ) : (
            <ul className="m-0 list-none space-y-3 p-0">
              {recentJobs.map((job) => {
                const pct = computeProgress(job.progress);
                const fillClass =
                  job.status === 'FAILED'
                    ? 'bg-danger'
                    : pct === 100
                      ? 'bg-green'
                      : 'bg-accent';

                return (
                  <li key={job.id} className="adm-card space-y-2 bg-bg/70 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-muted">{job.id}</span>
                      <Badge tone={JOB_TONES[job.status]}>{job.status}</Badge>
                    </div>
                    <p className="m-0 truncate font-mono text-xs text-accent">{job.skillIds.join(', ')}</p>
                    <div
                      role="progressbar"
                      aria-label={`Progress for ${job.id}`}
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="flex items-center gap-3"
                    >
                      <div aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-elevated">
                        <div
                          className={`adm-bar-grow-x h-full rounded-full ${fillClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs tabular-nums text-muted">{pct}%</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

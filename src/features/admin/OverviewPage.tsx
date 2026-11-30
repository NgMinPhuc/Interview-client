import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { describeError, type BuildJob } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { AsciiSpinner, Badge, EmptyState, ErrorBox, TerminalWindow, type BadgeTone } from '../../ui';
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

const BAR_BLOCKS = 10;

function computeProgress(progress: number): { pct: number; filled: number } {
  const safe = Number.isFinite(progress) ? progress : 0;
  const clamped = Math.max(0, Math.min(1, safe));
  return {
    pct: Math.round(clamped * 100),
    filled: Math.round(clamped * BAR_BLOCKS),
  };
}

/** Admin overview (`/admin`): system KPIs, quick actions, and recent build jobs status. */
export function OverviewPage() {
  const api = useApi();
  const jobsQuery = useQuery({
    queryKey: adminKeys.jobs,
    queryFn: ({ signal }) => api.admin.listBuildJobs({ signal }),
  });

  const recentJobs = jobsQuery.data?.slice(0, 5) ?? [];

  return (
    <div className="space-y-6">
      <StatsCards />

      <AdminOverviewAnalytics />

      <div className="grid gap-6 lg:grid-cols-2">
        <TerminalWindow title="Quick Actions" as="h2">
          <div className="space-y-3">
            {QUICK_ACTIONS.map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className="group flex items-center justify-between gap-4 border-2 border-border bg-bg p-4 transition-colors hover:border-accent hover:bg-elevated/60"
              >
                <div className="min-w-0 space-y-1">
                  <p className="m-0 font-sans text-sm font-semibold text-fg group-hover:text-accent">
                    {action.title}
                  </p>
                  <p className="m-0 font-sans text-xs text-muted">{action.description}</p>
                </div>
                <span className="shrink-0 font-sans text-xs font-medium text-accent">{action.cta} →</span>
              </Link>
            ))}
          </div>
        </TerminalWindow>

        <TerminalWindow
          title="Recent Build Jobs"
          as="h2"
          actions={
            <Link to="/admin/jobs" className="font-sans text-xs font-medium text-accent hover:underline">
              View all
            </Link>
          }
        >
          {jobsQuery.isPending ? (
            <AsciiSpinner label="Loading recent build jobs" />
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
                const { pct, filled } = computeProgress(job.progress);
                const fillClass =
                  job.status === 'FAILED'
                    ? 'border-danger bg-danger'
                    : pct === 100
                      ? 'border-green bg-green'
                      : 'border-accent bg-accent';

                return (
                  <li key={job.id} className="space-y-2 border-2 border-border bg-bg p-3.5">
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
                      className="flex items-center justify-between gap-2"
                    >
                      <span aria-hidden="true" className="inline-flex items-center gap-0.5">
                        {Array.from({ length: BAR_BLOCKS }, (_, idx) => (
                          <span
                            key={idx}
                            className={`inline-block h-2.5 w-2 border ${
                              idx < filled ? fillClass : 'border-border bg-elevated'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-muted">{pct}%</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </TerminalWindow>
      </div>
    </div>
  );
}

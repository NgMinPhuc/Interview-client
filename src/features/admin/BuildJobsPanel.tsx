import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { describeError, type BuildJob } from '../../api';
import { useApi } from '../../api/ApiProvider';
import {
  Spinner,
  Badge,
  Button,
  DataTable,
  ErrorBox,
  Panel,
  TextField,
  type BadgeTone,
  type Column,
} from '../../ui';
import { adminKeys } from './queries';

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
  const pct = Math.round(clamped * 100);
  const filled = Math.round(clamped * BAR_BLOCKS);
  return { pct, filled };
}

/** Build jobs panel with segmented pixel progress bars and a form to start a new build job. */
export function BuildJobsPanel() {
  const api = useApi();
  const queryClient = useQueryClient();
  const [skillIdsInput, setSkillIdsInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const jobsQuery = useQuery({
    queryKey: adminKeys.jobs,
    queryFn: ({ signal }) => api.admin.listBuildJobs({ signal }),
    refetchInterval: (query) => {
      const jobs = query.state.data;
      return jobs?.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING') ? 3_000 : false;
    },
  });

  const startMutation = useMutation({
    mutationFn: (skillIds: string[]) => api.admin.startBuildJob(skillIds),
    onSuccess: async () => {
      setSkillIdsInput('');
      setValidationError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.jobs }),
        queryClient.invalidateQueries({ queryKey: adminKeys.stats }),
      ]);
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startMutation.reset();
    const skillIds = Array.from(
      new Set(
        skillIdsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    );
    if (skillIds.length === 0) {
      setValidationError('Enter at least one skill ID.');
      return;
    }
    setValidationError(null);
    startMutation.mutate(skillIds);
  }

  const columns: Column<BuildJob>[] = [
    {
      key: 'id',
      header: 'Job ID',
      render: (row) => <span className="whitespace-nowrap font-mono text-xs text-muted">{row.id}</span>,
    },
    {
      key: 'skillIds',
      header: 'Skills',
      render: (row) => <span className="font-mono text-xs text-accent">{row.skillIds.join(', ')}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge tone={JOB_TONES[row.status]}>{row.status}</Badge>,
    },
    {
      key: 'progress',
      header: 'Progress',
      render: (row) => {
        const { pct, filled } = computeProgress(row.progress);
        const fillClass =
          row.status === 'FAILED'
            ? 'border-danger bg-danger'
            : pct === 100
              ? 'border-green bg-green'
              : 'border-accent bg-accent';
        return (
          <div
            role="progressbar"
            aria-label={`Progress for ${row.id}`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="inline-flex items-center gap-2 whitespace-nowrap"
          >
            <span aria-hidden="true" className="inline-flex items-center gap-0.5">
              {Array.from({ length: BAR_BLOCKS }, (_, idx) => (
                <span
                  key={idx}
                  className={`inline-block h-3 w-2 border ${
                    idx < filled ? fillClass : 'border-border bg-elevated'
                  }`}
                />
              ))}
            </span>
            <span className="font-mono text-xs tabular-nums text-muted">{pct}%</span>
          </div>
        );
      },
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (row) => (
        <time dateTime={row.createdAt} title={row.createdAt} className="whitespace-nowrap font-mono text-xs text-muted">
          {row.createdAt.slice(0, 10)}
        </time>
      ),
    },
  ];

  return (
    <Panel title="Build Jobs" as="h2">
      <div className="space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 sm:max-w-md">
            <TextField
              label="Skill IDs"
              value={skillIdsInput}
              onChange={(e) => {
                setSkillIdsInput(e.target.value);
                if (validationError) setValidationError(null);
                if (startMutation.error) startMutation.reset();
              }}
              placeholder="go.concurrency, postgres.indexing"
              hint="Comma-separated skill IDs"
              error={validationError ?? undefined}
            />
          </div>
          <Button type="submit" loading={startMutation.isPending}>
            Start build job
          </Button>
        </form>

        <p className="m-0 font-sans text-xs text-muted">
          Lists jobs started from this browser (up to the last 20 job IDs).
        </p>

        {startMutation.error ? <ErrorBox title="Start failed" message={describeError(startMutation.error)} /> : null}

        {jobsQuery.isPending ? (
          <Spinner label="Loading build jobs" />
        ) : jobsQuery.error ? (
          <ErrorBox message={describeError(jobsQuery.error)} onRetry={() => void jobsQuery.refetch()} />
        ) : (
          <DataTable
            caption="KB build jobs"
            columns={columns}
            rows={jobsQuery.data}
            getRowKey={(row) => row.id}
            emptyMessage="No build jobs"
          />
        )}
      </div>
    </Panel>
  );
}

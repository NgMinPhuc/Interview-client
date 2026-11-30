import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { describeError, type BuildJob } from '../../api';
import { useApi } from '../../api/ApiProvider';
import {
  AsciiSpinner,
  Badge,
  Button,
  DataTable,
  ErrorBox,
  TerminalWindow,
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

const BAR_WIDTH = 10;

function formatAsciiProgress(progress: number): { pct: number; bar: string } {
  const safe = Number.isFinite(progress) ? progress : 0;
  const clamped = Math.max(0, Math.min(1, safe));
  const pct = Math.round(clamped * 100);
  const filled = Math.round(clamped * BAR_WIDTH);
  const bar = `[${'█'.repeat(filled)}${'░'.repeat(BAR_WIDTH - filled)}] ${pct}%`;
  return { pct, bar };
}

/** Build jobs panel with ASCII progress bars and a form to start a new build job. */
export function BuildJobsPanel() {
  const api = useApi();
  const queryClient = useQueryClient();
  const [skillIdsInput, setSkillIdsInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const jobsQuery = useQuery({
    queryKey: adminKeys.jobs,
    queryFn: ({ signal }) => api.admin.listBuildJobs({ signal }),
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
      render: (row) => <span className="whitespace-nowrap text-xs text-muted">{row.id}</span>,
    },
    {
      key: 'skillIds',
      header: 'Skills',
      render: (row) => <span className="text-accent">{row.skillIds.join(', ')}</span>,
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
        const { pct, bar } = formatAsciiProgress(row.progress);
        return (
          <span
            role="progressbar"
            aria-label={`Progress for ${row.id}`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="whitespace-nowrap font-mono text-sm"
          >
            {bar}
          </span>
        );
      },
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (row) => (
        <time dateTime={row.createdAt} title={row.createdAt} className="whitespace-nowrap text-muted">
          {row.createdAt.slice(0, 10)}
        </time>
      ),
    },
  ];

  return (
    <TerminalWindow title="build jobs" as="h2">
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
            start build job
          </Button>
        </form>

        {startMutation.error ? <ErrorBox title="start failed" message={describeError(startMutation.error)} /> : null}

        {jobsQuery.isPending ? (
          <AsciiSpinner label="Loading build jobs" />
        ) : jobsQuery.error ? (
          <ErrorBox message={describeError(jobsQuery.error)} onRetry={() => void jobsQuery.refetch()} />
        ) : (
          <DataTable
            caption="KB build jobs"
            columns={columns}
            rows={jobsQuery.data}
            getRowKey={(row) => row.id}
            emptyMessage="no build jobs"
          />
        )}
      </div>
    </TerminalWindow>
  );
}

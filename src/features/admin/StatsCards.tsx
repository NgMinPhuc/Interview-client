import { useQuery } from '@tanstack/react-query';
import { describeError, type AdminStats } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { AsciiSpinner, ErrorBox, TerminalWindow } from '../../ui';
import { adminKeys } from './queries';

interface StatMetric {
  key: keyof AdminStats;
  label: string;
  toneClass: string;
}

const METRICS: StatMetric[] = [
  { key: 'users', label: 'users', toneClass: 'text-fg' },
  { key: 'sessions', label: 'sessions', toneClass: 'text-fg' },
  { key: 'activeCards', label: 'active cards', toneClass: 'text-accent' },
  { key: 'rejectedCards', label: 'rejected cards', toneClass: 'text-danger' },
  { key: 'runningJobs', label: 'running jobs', toneClass: 'text-warn' },
];

/** Summary metric cards for system-wide admin counts. */
export function StatsCards() {
  const api = useApi();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: adminKeys.stats,
    queryFn: ({ signal }) => api.admin.getStats({ signal }),
  });

  return (
    <TerminalWindow title="stats" as="h2">
      {isPending ? (
        <AsciiSpinner label="Loading stats" />
      ) : error ? (
        <ErrorBox message={describeError(error)} onRetry={() => void refetch()} />
      ) : (
        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {METRICS.map((metric) => (
            <div key={metric.key} className="border border-border bg-bg p-3">
              <dt className="text-xs uppercase tracking-wider text-muted">{metric.label}</dt>
              <dd className={`m-0 mt-1 text-2xl font-bold ${metric.toneClass}`}>{data[metric.key]}</dd>
            </div>
          ))}
        </dl>
      )}
    </TerminalWindow>
  );
}

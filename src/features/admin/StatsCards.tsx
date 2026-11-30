import { useQuery } from '@tanstack/react-query';
import { describeError, type AdminStats } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { AsciiSpinner, ErrorBox } from '../../ui';
import { adminKeys } from './queries';

interface StatMetric {
  key: keyof AdminStats;
  label: string;
  toneClass: string;
}

const METRICS: StatMetric[] = [
  { key: 'users', label: 'Users', toneClass: 'text-accent' },
  { key: 'sessions', label: 'Sessions', toneClass: 'text-fg' },
  { key: 'activeCards', label: 'Active Cards', toneClass: 'text-green' },
  { key: 'rejectedCards', label: 'Rejected Cards', toneClass: 'text-danger' },
  { key: 'runningJobs', label: 'Running Jobs', toneClass: 'text-warn' },
];

/** Summary metric strip for system-wide admin counts. */
export function StatsCards() {
  const api = useApi();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: adminKeys.stats,
    queryFn: ({ signal }) => api.admin.getStats({ signal }),
  });

  return (
    <section aria-label="System stats" className="space-y-2">
      {isPending ? (
        <div className="px-card-sm p-4">
          <AsciiSpinner label="Loading stats" />
        </div>
      ) : error ? (
        <ErrorBox message={describeError(error)} onRetry={() => void refetch()} />
      ) : (
        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {METRICS.map((metric) => (
            <div key={metric.key} className="px-card-sm p-4">
              <dt className="font-sans text-xs font-medium uppercase tracking-wider text-muted">{metric.label}</dt>
              <dd className={`m-0 mt-2 font-sans text-3xl font-bold leading-none tabular-nums ${metric.toneClass}`}>
                {data[metric.key]}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

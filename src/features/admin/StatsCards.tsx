import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { describeError, type AdminStats } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { ErrorBox, Spinner } from '../../ui';
import { adminKeys } from './queries';

interface StatMetric {
  key: keyof AdminStats;
  label: string;
  toneClass: string;
  dotClass: string;
}

const METRICS: StatMetric[] = [
  { key: 'users', label: 'Users', toneClass: 'text-accent', dotClass: 'bg-accent' },
  { key: 'sessions', label: 'Sessions', toneClass: 'text-fg', dotClass: 'bg-fg/70' },
  { key: 'activeCards', label: 'Active Cards', toneClass: 'text-green', dotClass: 'bg-green' },
  { key: 'rejectedCards', label: 'Rejected Cards', toneClass: 'text-danger', dotClass: 'bg-danger' },
  { key: 'runningJobs', label: 'Running Jobs', toneClass: 'text-warn', dotClass: 'bg-warn' },
];

function shouldReduceMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useCountUp(target: number, durationMs = 420): number {
  const reduced = shouldReduceMotion();
  const [value, setValue] = useState(() => (reduced ? target : 0));

  useEffect(() => {
    if (reduced || target === 0) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [reduced, target, durationMs]);

  return reduced || target === 0 ? target : value;
}

function AnimatedStatCard({
  metric,
  value,
  index,
}: {
  metric: StatMetric;
  value: number | undefined;
  index: number;
}) {
  const display = useCountUp(value ?? 0);
  return (
    <div
      className="adm-card adm-card-interactive adm-rise p-4"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <dt className="flex items-center gap-2 font-sans text-xs font-medium uppercase tracking-wider text-muted">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${metric.dotClass}`} />
        <span>{metric.label}</span>
      </dt>
      <dd className={`m-0 mt-2.5 font-sans text-3xl font-bold leading-none tabular-nums ${metric.toneClass}`}>
        {value === undefined ? '—' : display}
      </dd>
    </div>
  );
}

/** Summary metric strip for system-wide admin counts with reduced-motion-safe count-up. */
export function StatsCards() {
  const api = useApi();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: adminKeys.stats,
    queryFn: ({ signal }) => api.admin.getStats({ signal }),
  });

  return (
    <section aria-label="System stats" className="space-y-2">
      {isPending ? (
        <div className="adm-card p-4">
          <Spinner label="Loading stats" />
        </div>
      ) : error ? (
        <ErrorBox message={describeError(error)} onRetry={() => void refetch()} />
      ) : (
        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {METRICS.map((metric, idx) => (
            <AnimatedStatCard key={metric.key} metric={metric} value={data[metric.key]} index={idx} />
          ))}
        </dl>
      )}
    </section>
  );
}

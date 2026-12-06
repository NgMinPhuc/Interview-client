import { useId, useState } from 'react';
import { Badge, Panel } from '../../ui';

export type TimeRange = '7D' | '14D' | '30D';

interface TrafficPoint {
  date: string;
  started: number;
  completed: number;
}

interface ModeSlice {
  mode: 'PERSONALIZED' | 'TOPIC' | 'JD';
  label: string;
  count: number;
  color: string;
}

interface SkillMasteryRow {
  skill: string;
  masteryPct: number;
  guardrailPassPct: number;
}

interface ServiceHealth {
  name: string;
  stack: string;
  status: 'HEALTHY' | 'ELEVATED';
  p95Ms: number;
  uptime: string;
  sparkline: number[];
}

const TIME_RANGES: TimeRange[] = ['7D', '14D', '30D'];

const TRAFFIC_DATA: Record<TimeRange, TrafficPoint[]> = {
  '7D': [
    { date: 'Nov 24', started: 42, completed: 35 },
    { date: 'Nov 25', started: 54, completed: 46 },
    { date: 'Nov 26', started: 49, completed: 41 },
    { date: 'Nov 27', started: 68, completed: 58 },
    { date: 'Nov 28', started: 74, completed: 65 },
    { date: 'Nov 29', started: 63, completed: 55 },
    { date: 'Nov 30', started: 86, completed: 76 },
  ],
  '14D': [
    { date: 'Nov 17', started: 31, completed: 24 },
    { date: 'Nov 19', started: 38, completed: 31 },
    { date: 'Nov 21', started: 45, completed: 37 },
    { date: 'Nov 23', started: 40, completed: 34 },
    { date: 'Nov 25', started: 54, completed: 46 },
    { date: 'Nov 27', started: 68, completed: 58 },
    { date: 'Nov 29', started: 63, completed: 55 },
    { date: 'Nov 30', started: 86, completed: 76 },
  ],
  '30D': [
    { date: 'Nov 02', started: 22, completed: 16 },
    { date: 'Nov 06', started: 29, completed: 22 },
    { date: 'Nov 10', started: 36, completed: 28 },
    { date: 'Nov 14', started: 44, completed: 35 },
    { date: 'Nov 18', started: 51, completed: 42 },
    { date: 'Nov 22', started: 62, completed: 52 },
    { date: 'Nov 26', started: 73, completed: 63 },
    { date: 'Nov 30', started: 94, completed: 82 },
  ],
};

const MODE_SPLIT_DATA: Record<TimeRange, ModeSlice[]> = {
  '7D': [
    { mode: 'PERSONALIZED', label: 'Personalized', count: 214, color: '#818cf8' },
    { mode: 'TOPIC', label: 'Topic Focus', count: 142, color: '#34d399' },
    { mode: 'JD', label: 'JD Targeted', count: 80, color: '#fbbf24' },
  ],
  '14D': [
    { mode: 'PERSONALIZED', label: 'Personalized', count: 418, color: '#818cf8' },
    { mode: 'TOPIC', label: 'Topic Focus', count: 266, color: '#34d399' },
    { mode: 'JD', label: 'JD Targeted', count: 158, color: '#fbbf24' },
  ],
  '30D': [
    { mode: 'PERSONALIZED', label: 'Personalized', count: 892, color: '#818cf8' },
    { mode: 'TOPIC', label: 'Topic Focus', count: 540, color: '#34d399' },
    { mode: 'JD', label: 'JD Targeted', count: 328, color: '#fbbf24' },
  ],
};

const SKILL_MASTERY_DATA: Record<TimeRange, SkillMasteryRow[]> = {
  '7D': [
    { skill: 'PostgreSQL', masteryPct: 81, guardrailPassPct: 97 },
    { skill: 'Distributed Systems', masteryPct: 68, guardrailPassPct: 94 },
    { skill: 'Go Concurrency', masteryPct: 76, guardrailPassPct: 98 },
    { skill: 'System Design', masteryPct: 64, guardrailPassPct: 92 },
    { skill: 'Cloud & K8s', masteryPct: 72, guardrailPassPct: 96 },
  ],
  '14D': [
    { skill: 'PostgreSQL', masteryPct: 79, guardrailPassPct: 96 },
    { skill: 'Distributed Systems', masteryPct: 66, guardrailPassPct: 93 },
    { skill: 'Go Concurrency', masteryPct: 74, guardrailPassPct: 97 },
    { skill: 'System Design', masteryPct: 62, guardrailPassPct: 91 },
    { skill: 'Cloud & K8s', masteryPct: 70, guardrailPassPct: 95 },
  ],
  '30D': [
    { skill: 'PostgreSQL', masteryPct: 77, guardrailPassPct: 96 },
    { skill: 'Distributed Systems', masteryPct: 63, guardrailPassPct: 92 },
    { skill: 'Go Concurrency', masteryPct: 73, guardrailPassPct: 97 },
    { skill: 'System Design', masteryPct: 60, guardrailPassPct: 90 },
    { skill: 'Cloud & K8s', masteryPct: 69, guardrailPassPct: 95 },
  ],
};

const SERVICE_HEALTH: ServiceHealth[] = [
  {
    name: 'Identity',
    stack: 'Java',
    status: 'HEALTHY',
    p95Ms: 42,
    uptime: '99.98%',
    sparkline: [36, 39, 41, 38, 44, 40, 42, 39, 43, 42],
  },
  {
    name: 'Interview',
    stack: 'Go',
    status: 'HEALTHY',
    p95Ms: 68,
    uptime: '99.95%',
    sparkline: [61, 64, 72, 66, 65, 70, 69, 64, 67, 68],
  },
  {
    name: 'CV',
    stack: 'Python',
    status: 'HEALTHY',
    p95Ms: 184,
    uptime: '99.91%',
    sparkline: [170, 178, 192, 185, 176, 188, 195, 182, 180, 184],
  },
  {
    name: 'AI',
    stack: 'ParadeDB + Bedrock',
    status: 'ELEVATED',
    p95Ms: 612,
    uptime: '99.84%',
    sparkline: [520, 545, 580, 640, 595, 610, 655, 628, 604, 612],
  },
];

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  const first = coords[0]!;
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1]!;
    const curr = coords[i]!;
    const midX = (prev.x + curr.x) / 2;
    d += ` C ${midX.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

function TrafficAreaChart({ range }: { range: TimeRange }) {
  const gradientId = useId();
  const points = TRAFFIC_DATA[range];
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const width = 640;
  const height = 220;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxRaw = Math.max(...points.map((p) => p.started), 10);
  const yMax = Math.ceil(maxRaw / 20) * 20;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(yMax * ratio));

  const xFor = (i: number) =>
    points.length > 1 ? padLeft + (i / (points.length - 1)) * plotW : padLeft + plotW / 2;
  const yFor = (val: number) => padTop + plotH - (val / yMax) * plotH;

  const startedCoords = points.map((p, i) => ({ x: xFor(i), y: yFor(p.started) }));
  const completedCoords = points.map((p, i) => ({ x: xFor(i), y: yFor(p.completed) }));

  const startedLine = buildSmoothPath(startedCoords);
  const completedLine = buildSmoothPath(completedCoords);

  const firstCoord = startedCoords[0]!;
  const lastCoord = startedCoords[startedCoords.length - 1]!;
  const baselineY = padTop + plotH;
  const startedArea = `${startedLine} L ${lastCoord.x.toFixed(1)} ${baselineY.toFixed(1)} L ${firstCoord.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

  const resolvedIndex = activeIndex !== null && activeIndex < points.length ? activeIndex : points.length - 1;
  const highlighted = points[resolvedIndex]!;
  const completionRate =
    highlighted.started > 0 ? Math.round((highlighted.completed / highlighted.started) * 100) : 0;

  return (
    <Panel
      title="Interview Traffic & Completion"
      as="h2"
      actions={
        <div className="flex items-center gap-3 font-sans text-xs">
          <span className="inline-flex items-center gap-1.5 text-muted">
            <span aria-hidden="true" className="inline-block h-2 w-2 bg-accent" />
            Started
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted">
            <span aria-hidden="true" className="inline-block h-2 w-2 bg-green" />
            Completed
          </span>
        </div>
      }
    >
      <div className="space-y-3">
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 border-2 border-border bg-bg px-3 py-2 font-sans text-xs"
        >
          <span className="font-mono font-medium text-fg">{highlighted.date}</span>
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span className="text-muted">
              Started: <strong className="font-mono text-accent">{highlighted.started}</strong>
            </span>
            <span className="text-muted">
              Completed: <strong className="font-mono text-green">{highlighted.completed}</strong>
            </span>
            <span className="text-muted">
              Rate: <strong className="font-mono text-fg">{completionRate}%</strong>
            </span>
          </div>
        </div>

        <svg
          role="img"
          aria-label={`Interview traffic and completion chart for ${range}`}
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full overflow-visible"
          onMouseLeave={() => setActiveIndex(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines & y-axis labels */}
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#2c303b"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#8b91a1"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Vertical guide on active point */}
          <line
            x1={startedCoords[resolvedIndex]!.x}
            y1={padTop}
            x2={startedCoords[resolvedIndex]!.x}
            y2={baselineY}
            stroke="#464c5e"
            strokeDasharray="2 2"
            strokeWidth="1"
          />

          {/* Area fill & lines */}
          <path d={startedArea} fill={`url(#${gradientId})`} />
          <path d={startedLine} fill="none" stroke="#818cf8" strokeWidth="2.5" strokeLinejoin="round" />
          <path d={completedLine} fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinejoin="round" />

          {/* Interactive data points */}
          {points.map((point, idx) => {
            const sc = startedCoords[idx]!;
            const cc = completedCoords[idx]!;
            const isSelected = idx === resolvedIndex;
            return (
              <g key={point.date}>
                <text
                  x={sc.x}
                  y={height - 8}
                  textAnchor="middle"
                  fill={isSelected ? '#f3f4f6' : '#8b91a1'}
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {point.date}
                </text>

                <circle
                  cx={sc.x}
                  cy={sc.y}
                  r={isSelected ? 4.5 : 3}
                  fill="#0e0f12"
                  stroke="#818cf8"
                  strokeWidth="2"
                />
                <circle
                  cx={cc.x}
                  cy={cc.y}
                  r={isSelected ? 4.5 : 3}
                  fill="#0e0f12"
                  stroke="#34d399"
                  strokeWidth="2"
                />

                {/* Accessible hit target for mouse & keyboard */}
                <rect
                  x={sc.x - 16}
                  y={padTop}
                  width={32}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  role="button"
                  aria-label={`${point.date}: ${point.started} started, ${point.completed} completed`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onFocus={() => setActiveIndex(idx)}
                  onClick={() => setActiveIndex(idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveIndex(idx);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </Panel>
  );
}

function ModeSplitDonut({ range }: { range: TimeRange }) {
  const slices = MODE_SPLIT_DATA[range];
  const total = slices.reduce((sum, s) => sum + s.count, 0);

  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  const segments = slices.reduce<Array<ModeSlice & { dash: number; offset: number; pct: number }>>((acc, slice) => {
    const prevLength = acc.reduce((sum, item) => sum + item.dash, 0);
    const ratio = total > 0 ? slice.count / total : 0;
    const dash = ratio * circumference;
    acc.push({
      ...slice,
      dash,
      offset: -prevLength,
      pct: Math.round(ratio * 100),
    });
    return acc;
  }, []);

  return (
    <Panel title="Session Mode Split" as="h2">
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex shrink-0 items-center justify-center">
          <svg
            role="img"
            aria-label={`Session mode split donut chart for ${range}, total ${total} sessions`}
            width="156"
            height="156"
            viewBox="0 0 156 156"
          >
            <circle cx="78" cy="78" r={radius} fill="none" stroke="#1e2129" strokeWidth={strokeWidth} />
            <g transform="rotate(-90 78 78)">
              {segments.map((seg) => (
                <circle
                  key={seg.mode}
                  cx="78"
                  cy="78"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${Math.max(0, seg.dash - 2).toFixed(2)} ${circumference.toFixed(2)}`}
                  strokeDashoffset={seg.offset.toFixed(2)}
                />
              ))}
            </g>
            <text
              x="78"
              y="74"
              textAnchor="middle"
              fill="#f3f4f6"
              fontSize="20"
              fontWeight="700"
              fontFamily="var(--font-sans)"
            >
              {total}
            </text>
            <text
              x="78"
              y="92"
              textAnchor="middle"
              fill="#8b91a1"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              SESSIONS
            </text>
          </svg>
        </div>

        <ul className="m-0 flex-1 list-none space-y-2.5 p-0 w-full">
          {segments.map((seg) => (
            <li
              key={seg.mode}
              className="flex items-center justify-between gap-3 border-2 border-border bg-bg px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate font-mono font-medium text-fg">{seg.mode}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                <span className="text-fg">{seg.count}</span>
                <span className="text-muted">({seg.pct}%)</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function SkillMasteryChart({ range }: { range: TimeRange }) {
  const rows = SKILL_MASTERY_DATA[range];

  return (
    <Panel
      title="Skill Mastery & Guardrail Pass Rate"
      as="h2"
      actions={<span className="font-mono text-xs text-muted">Avg score / Guardrail %</span>}
    >
      <div className="space-y-3" role="img" aria-label={`Skill mastery and guardrail pass rates for ${range}`}>
        {rows.map((row) => {
          const barColor = row.masteryPct >= 75 ? '#34d399' : row.masteryPct >= 65 ? '#818cf8' : '#fbbf24';
          return (
            <div key={row.skill} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-sans font-medium text-fg">{row.skill}</span>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span className="text-fg">{row.masteryPct}%</span>
                  <span className="text-green">GR {row.guardrailPassPct}%</span>
                </div>
              </div>
              <svg viewBox="0 0 400 10" className="h-2.5 w-full" aria-hidden="true">
                <rect x="0" y="0" width="400" height="10" rx="5" fill="var(--px-elevated)" />
                <rect
                  x="0"
                  y="0"
                  width={(row.masteryPct / 100) * 400}
                  height="10"
                  rx="5"
                  fill={barColor}
                  className="adm-bar-grow-x"
                />
                <rect
                  x={Math.min(397, (row.guardrailPassPct / 100) * 400)}
                  y="0"
                  width="3"
                  height="10"
                  fill="#f3f4f6"
                />
              </svg>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function MicroserviceSparkline({ values, color }: { values: number[]; color: string }) {
  const width = 96;
  const height = 28;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);

  const pts = values
    .map((v, idx) => {
      const x = (idx / Math.max(1, values.length - 1)) * width;
      const y = height - 4 - ((v - min) / span) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      <polyline fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" points={pts} />
    </svg>
  );
}

function ServiceHealthStrip() {
  return (
    <section aria-label="Microservice health" className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SERVICE_HEALTH.map((svc) => {
          const isElevated = svc.status === 'ELEVATED';
          const sparkColor = isElevated ? '#fbbf24' : '#34d399';
          return (
            <div key={svc.name} className="px-card-sm space-y-2.5 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="m-0 font-sans text-sm font-semibold text-fg">
                    {svc.name} <span className="font-normal text-muted">({svc.stack})</span>
                  </p>
                  <p className="m-0 font-mono text-xs text-muted">Uptime {svc.uptime}</p>
                </div>
                <Badge tone={isElevated ? 'warn' : 'accent'}>{svc.status}</Badge>
              </div>

              <div className="flex items-end justify-between gap-2 border-t border-border pt-2">
                <div>
                  <span className="block font-sans text-[11px] uppercase tracking-wider text-muted">p95 latency</span>
                  <span
                    className={`font-mono text-base font-semibold tabular-nums ${
                      isElevated ? 'text-warn' : 'text-green'
                    }`}
                  >
                    {svc.p95Ms} ms
                  </span>
                </div>
                <MicroserviceSparkline values={svc.sparkline} color={sparkColor} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Interactive analytics deck for `/admin`: time-range switcher, 3 custom SVG charts, and 4-service health strip. */
export function AdminOverviewAnalytics() {
  const [range, setRange] = useState<TimeRange>('7D');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-border bg-surface px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="font-sans text-xs font-semibold uppercase tracking-wider text-fg">
            Live Analytics & Telemetry
          </span>
          <Badge tone="warn">FE Preview</Badge>
        </div>

        <div role="group" aria-label="Analytics time range" className="inline-flex border-2 border-border bg-bg">
          {TIME_RANGES.map((option) => {
            const active = range === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => setRange(option)}
                className={`cursor-pointer px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                  active ? 'bg-accent text-on-accent' : 'text-muted hover:bg-elevated hover:text-fg'
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TrafficAreaChart range={range} />
        </div>
        <div className="lg:col-span-5">
          <ModeSplitDonut range={range} />
        </div>
      </div>

      <SkillMasteryChart range={range} />

      <ServiceHealthStrip />
    </div>
  );
}

import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../auth';
import { Badge, Button } from '../../ui';

interface NavItem {
  to: string;
  label: string;
  description: string;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/admin',
    label: 'Overview',
    description: 'System-wide metrics, quick actions, and recent build activity.',
    end: true,
  },
  {
    to: '/admin/users',
    label: 'Users Directory',
    description: 'Search registered accounts, update roles, and manage access status.',
  },
  {
    to: '/admin/kb',
    label: 'Knowledge Base',
    description: 'Filter interview question cards, review key points, and moderate entries.',
  },
  {
    to: '/admin/documents',
    label: 'Documents',
    description: 'Ingest licensed Markdown documents into the knowledge base.',
  },
  {
    to: '/admin/jobs',
    label: 'Build Jobs',
    description: 'Launch knowledge base build pipelines and monitor job progress.',
  },
  {
    to: '/admin/telemetry',
    label: 'AI Telemetry',
    description: 'Corrective RAG card funnel, LLM latency breakdown, and guardrail audit feed.',
  },
  {
    to: '/admin/sandbox',
    label: 'Policy Lab',
    description: 'Interactive Beta-policy simulator, rerank threshold tuning, and guardrail flags.',
  },
];

function PixelLogo() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className="shrink-0"
    >
      <rect x="0" y="0" width="16" height="16" fill="#1e2129" />
      <rect x="0" y="0" width="16" height="2" fill="#464c5e" />
      <rect x="0" y="14" width="16" height="2" fill="#464c5e" />
      <rect x="0" y="0" width="2" height="16" fill="#464c5e" />
      <rect x="14" y="0" width="2" height="16" fill="#464c5e" />
      <rect x="3" y="4" width="2" height="8" fill="#f3f4f6" />
      <rect x="5" y="6" width="2" height="2" fill="#fbbf24" />
      <rect x="7" y="8" width="2" height="2" fill="#fbbf24" />
      <rect x="9" y="6" width="2" height="2" fill="#fbbf24" />
      <rect x="11" y="4" width="2" height="8" fill="#f3f4f6" />
    </svg>
  );
}

function resolveSection(pathname: string): NavItem {
  const normalized = pathname.replace(/\/+$/, '') || '/admin';
  const match = NAV_ITEMS.find((item) => item.to === normalized);
  return match ?? NAV_ITEMS[0]!;
}

/** Dedicated Admin Console shell with left navigation sidebar and section header. */
export function AdminLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);

  const currentSection = resolveSection(pathname);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="flex min-h-dvh bg-bg font-sans text-fg">
      <aside
        aria-label="Admin sidebar"
        className="flex w-64 shrink-0 flex-col border-r-2 border-border bg-surface"
      >
        <div aria-hidden="true" className="h-1 shrink-0 bg-warn" />

        <div className="space-y-2.5 border-b-2 border-border px-4 py-4">
          <div className="flex items-center gap-2.5">
            <PixelLogo />
            <span className="font-sans text-sm font-bold tracking-tight text-fg">MockTerm</span>
          </div>
          <div>
            <Badge tone="warn">ADMIN CONSOLE</Badge>
          </div>
        </div>

        <nav aria-label="Admin navigation" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 border-l-2 px-3 py-2 font-sans text-sm transition-colors ${
                  isActive
                    ? 'border-warn bg-elevated font-semibold text-fg'
                    : 'border-transparent font-medium text-muted hover:bg-elevated/50 hover:text-fg'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 ${isActive ? 'bg-warn' : 'bg-border-strong'}`}
                  />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="space-y-3 border-t-2 border-border bg-bg/40 p-4">
          <div className="min-w-0 space-y-0.5">
            {user?.fullName ? (
              <p className="m-0 truncate font-sans text-sm font-medium text-fg">{user.fullName}</p>
            ) : null}
            {user?.email ? (
              <p className="m-0 truncate font-sans text-xs text-muted">{user.email}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Link
              to="/app"
              className="flex w-full items-center justify-center border-2 border-border bg-elevated px-3 py-2 font-sans text-xs font-medium text-fg transition-colors hover:border-border-strong hover:bg-surface px-btn-press"
            >
              Switch to Candidate App
            </Link>
            <Button
              variant="ghost"
              className="w-full justify-center py-2 text-xs"
              loading={loggingOut}
              onClick={() => void handleLogout()}
            >
              Sign out
            </Button>
          </div>
        </div>
      </aside>

      <div className="px-grid-bg flex min-w-0 flex-1 flex-col">
        <header className="border-b-2 border-border bg-surface/95 px-6 py-4">
          <div className="mx-auto max-w-6xl">
            <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 font-sans text-xs text-muted">
              <Link to="/admin" className="text-muted transition-colors hover:text-fg">
                Admin
              </Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page" className="font-medium text-fg">
                {currentSection.label}
              </span>
            </nav>
            <h1 className="m-0 font-sans text-xl font-semibold tracking-tight text-fg">{currentSection.label}</h1>
            <p className="m-0 mt-0.5 font-sans text-xs text-muted">{currentSection.description}</p>
          </div>
        </header>

        <main className="flex-1 px-6 py-6">
          <div className="mx-auto max-w-6xl space-y-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../auth';
import { Badge, Button } from '../../ui';
import { AdminAssistantDrawer } from './AdminAssistantDrawer';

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
    to: '/admin/sessions',
    label: 'Sessions & Reports',
    description: 'Inspect user interview sessions and role-scoped evaluation reports.',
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

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent/40 bg-accent/15 font-sans text-xs font-bold text-accent"
    >
      M
    </span>
  );
}

function resolveSection(pathname: string): NavItem {
  const normalized = pathname.replace(/\/+$/, '') || '/admin';
  const match = NAV_ITEMS.find((item) => item.to === normalized);
  return match ?? NAV_ITEMS[0]!;
}

/** Dedicated Admin Console shell with responsive sidebar, section header, and future Assistant preview. */
export function AdminLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const currentSection = resolveSection(pathname);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  const sidebarContent = (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-4">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <div className="min-w-0">
            <span className="block font-sans text-sm font-semibold tracking-tight text-fg">MockTerm</span>
            <span className="block font-sans text-[11px] uppercase tracking-wider text-muted">ADMIN CONSOLE</span>
          </div>
        </div>
        <Badge tone="accent">ADMIN</Badge>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileNavOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 font-sans text-sm transition-colors ${
                isActive
                  ? 'bg-accent/15 font-semibold text-fg'
                  : 'font-medium text-muted hover:bg-elevated/70 hover:text-fg'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
                    isActive ? 'bg-accent' : 'bg-border-strong'
                  }`}
                />
                <span>{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-3 border-t border-border bg-bg/40 p-4">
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
            className="flex w-full items-center justify-center rounded-md border border-border bg-elevated px-3 py-2 font-sans text-xs font-medium text-fg transition-colors hover:border-border-strong hover:bg-surface px-btn-press"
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
    </>
  );

  return (
    <div className="admin-shell flex min-h-dvh bg-bg font-sans text-fg">
      {/* Desktop sidebar */}
      <aside
        aria-label="Admin sidebar"
        className="hidden w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex"
      >
        {sidebarContent}
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-40 flex bg-black/50 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside
            aria-label="Mobile admin sidebar"
            className="adm-rise flex w-64 max-w-[82vw] flex-col border-r border-border bg-surface shadow-xl"
          >
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-surface/90 px-4 py-4 backdrop-blur-sm sm:px-6">
          <div className="mx-auto flex max-w-6xl items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <button
                type="button"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen((v) => !v)}
                className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center border border-border bg-elevated text-fg lg:hidden"
              >
                <span aria-hidden="true" className="text-sm leading-none">
                  ☰
                </span>
              </button>
              <div className="min-w-0">
                <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 font-sans text-xs text-muted">
                  <Link to="/admin" className="text-muted transition-colors hover:text-fg">
                    Admin
                  </Link>
                  <span aria-hidden="true">/</span>
                  <span aria-current="page" className="font-medium text-fg">
                    {currentSection.label}
                  </span>
                </nav>
                <h1 className="m-0 font-sans text-xl font-semibold tracking-tight text-fg">
                  {currentSection.label}
                </h1>
                <p className="m-0 mt-0.5 font-sans text-xs text-muted">{currentSection.description}</p>
              </div>
            </div>

            <Button
              variant="ghost"
              className="shrink-0 gap-2 px-3 py-1.5 text-xs"
              onClick={() => setAssistantOpen(true)}
            >
              <span>Admin Assistant</span>
              <Badge tone="warn">Sắp có</Badge>
            </Button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6">
          <div key={pathname} className="adm-rise mx-auto max-w-6xl space-y-6">
            <Outlet />
          </div>
        </main>
      </div>

      <AdminAssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </div>
  );
}

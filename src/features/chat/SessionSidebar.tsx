import { Link, NavLink } from 'react-router';
import type { Session, SessionStatus, User } from '../../api/types';
import { AsciiSpinner, Badge, type BadgeTone, Button, EmptyState, ErrorBox } from '../../ui';

interface SessionSidebarProps {
  user: User | null;
  sessions: Session[];
  activeSessionId: string | null;
  loading: boolean;
  error: string | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onRetryList: () => void;
  onLogout: () => void;
}

const STATUS_DOT: Record<SessionStatus, string> = {
  PREPARING: 'bg-muted',
  READY: 'bg-warn',
  IN_PROGRESS: 'bg-green',
  EVALUATING: 'bg-warn',
  REPORTING: 'bg-warn',
  COMPLETED: 'bg-muted/70',
};

const MODE_TONE: Record<Session['mode'], BadgeTone> = {
  TOPIC: 'accent',
  JD: 'warn',
  PERSONALIZED: 'neutral',
};

const WORKSPACE_LINKS = [
  { to: '/app', label: 'Interview Chat', end: true },
  { to: '/app/cv', label: 'CV Review Studio', end: false },
  { to: '/app/reports', label: 'Reports & Analytics', end: false },
  { to: '/app/profile', label: 'Profile', end: false },
  { to: '/app/payment', label: 'Billing', end: false },
] as const;

function BrandLogo() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="0" y="0" width="4" height="4" fill="currentColor" className="text-accent" />
      <rect x="6" y="0" width="4" height="4" fill="currentColor" className="text-fg" />
      <rect x="12" y="0" width="4" height="4" fill="currentColor" className="text-accent" />
      <rect x="0" y="6" width="4" height="4" fill="currentColor" className="text-fg" />
      <rect x="6" y="6" width="4" height="4" fill="currentColor" className="text-accent" />
      <rect x="12" y="6" width="4" height="4" fill="currentColor" className="text-fg" />
      <rect x="0" y="12" width="4" height="4" fill="currentColor" className="text-fg" />
      <rect x="12" y="12" width="4" height="4" fill="currentColor" className="text-fg" />
    </svg>
  );
}

export function SessionSidebar({
  user,
  sessions,
  activeSessionId,
  loading,
  error,
  mobileOpen = false,
  onCloseMobile,
  onSelectSession,
  onNewSession,
  onRetryList,
  onLogout,
}: SessionSidebarProps) {
  return (
    <>
      {mobileOpen ? (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-bg/80 md:hidden"
        />
      ) : null}

      <aside
        aria-label="Sessions and account"
        className={`${
          mobileOpen ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden md:flex'
        } w-64 shrink-0 flex-col border-r-2 border-border bg-surface`}
      >
        {/* Brand + New Interview CTA */}
        <div className="space-y-3 border-b-2 border-border p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <BrandLogo />
              <span className="font-sans text-sm font-bold tracking-wide text-fg">MockTerm</span>
            </div>
            {mobileOpen && onCloseMobile ? (
              <button
                type="button"
                aria-label="Close sidebar"
                onClick={onCloseMobile}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center border-2 border-border bg-bg font-sans text-xs font-semibold text-muted hover:border-border-strong hover:text-fg md:hidden"
              >
                X
              </button>
            ) : null}
          </div>

          <Button variant="primary" className="w-full" onClick={onNewSession}>
            + New Interview
          </Button>
        </div>

        {/* Dedicated page navigation */}
        <nav aria-label="Workspace pages" className="border-b-2 border-border px-2.5 py-2.5">
          <p className="m-0 mb-1.5 px-1.5 font-sans text-[11px] font-semibold uppercase tracking-wider text-muted">
            Workspace
          </p>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {WORKSPACE_LINKS.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onCloseMobile}
                  className={({ isActive }) =>
                    `block border-2 px-2.5 py-1.5 font-sans text-xs font-medium no-underline transition-colors ${
                      isActive
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-transparent text-muted hover:border-border hover:bg-elevated/60 hover:text-fg'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* Scrollable session history */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3">
          <p className="m-0 mb-2 px-1.5 font-sans text-[11px] font-semibold uppercase tracking-wider text-muted">
            Sessions
          </p>

          {loading ? (
            <div className="py-6 text-center">
              <AsciiSpinner label="Loading sessions" />
            </div>
          ) : error ? (
            <div className="px-1">
              <ErrorBox message={error} onRetry={onRetryList} />
            </div>
          ) : sessions.length === 0 ? (
            <div className="px-1">
              <EmptyState title="No sessions" hint="Start a new interview." />
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {sessions.map((s) => {
                const isActive = s.id === activeSessionId;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onSelectSession(s.id)}
                      aria-current={isActive ? 'true' : undefined}
                      className={`group w-full cursor-pointer border-2 px-2.5 py-2 text-left transition-colors ${
                        isActive
                          ? 'border-accent bg-elevated text-fg'
                          : 'border-transparent bg-transparent text-muted hover:border-border hover:bg-elevated/60 hover:text-fg'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 ${STATUS_DOT[s.status]}`}
                        />
                        <span className="truncate font-sans text-xs font-medium text-fg">
                          {s.title}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 pl-4">
                        <Badge tone={MODE_TONE[s.mode]}>{s.mode}</Badge>
                        <span className="font-mono text-[11px] text-muted">
                          {s.turnsAsked}/{s.maxTurns}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Bottom user info & account controls */}
        {user ? (
          <div className="border-t-2 border-border bg-surface p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="m-0 truncate font-sans text-xs font-semibold text-fg">
                  {user.fullName}
                </p>
                <p className="m-0 truncate font-mono text-[11px] text-muted">{user.email}</p>
              </div>
              <Badge tone={user.role === 'ADMIN' ? 'warn' : 'accent'}>{user.role}</Badge>
            </div>
            <div className="mt-3 flex items-center gap-2">
              {user.role === 'ADMIN' ? (
                <Link
                  to="/admin"
                  className="px-btn-press inline-flex flex-1 items-center justify-center border-2 border-border bg-elevated px-2.5 py-1.5 font-sans text-xs font-semibold text-fg no-underline transition-colors hover:border-border-strong hover:text-accent"
                >
                  Admin
                </Link>
              ) : null}
              <Button variant="ghost" className="flex-1 px-2.5 py-1.5 text-xs" onClick={onLogout}>
                Sign out
              </Button>
            </div>
          </div>
        ) : null}
      </aside>
    </>
  );
}

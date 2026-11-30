import { Link } from 'react-router';
import type { Session, SessionStatus, User } from '../../api/types';
import { AsciiSpinner, Badge, type BadgeTone, Button, EmptyState, ErrorBox, TerminalWindow } from '../../ui';

interface SessionSidebarProps {
  user: User | null;
  sessions: Session[];
  activeSessionId: string | null;
  loading: boolean;
  error: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onRetryList: () => void;
  onLogout: () => void;
}

const STATUS_TONE: Record<SessionStatus, BadgeTone> = {
  PREPARING: 'neutral',
  READY: 'warn',
  IN_PROGRESS: 'accent',
  EVALUATING: 'warn',
  REPORTING: 'warn',
  COMPLETED: 'neutral',
};

export function SessionSidebar({
  user,
  sessions,
  activeSessionId,
  loading,
  error,
  onSelectSession,
  onNewSession,
  onRetryList,
  onLogout,
}: SessionSidebarProps) {
  return (
    <aside aria-label="Sessions and account" className="flex w-full flex-col gap-3 md:w-72 md:shrink-0">
      <TerminalWindow
        title="operator"
        as="h2"
        actions={user ? <Badge tone={user.role === 'ADMIN' ? 'warn' : 'accent'}>{user.role}</Badge> : null}
      >
        {user ? (
          <div className="space-y-2 text-sm">
            <p className="m-0 font-bold text-fg">{user.fullName}</p>
            <p className="m-0 truncate text-muted">{user.email}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {user.role === 'ADMIN' ? (
                <Link
                  to="/admin"
                  className="inline-flex items-center border border-border px-2 py-1 text-xs font-bold uppercase text-fg hover:border-accent hover:text-accent"
                >
                  /admin
                </Link>
              ) : null}
              <Button variant="ghost" className="px-2 py-1 text-xs" onClick={onLogout}>
                logout
              </Button>
            </div>
          </div>
        ) : null}
      </TerminalWindow>

      <TerminalWindow
        title="sessions"
        as="h2"
        actions={
          <Button variant="primary" className="px-2 py-0.5 text-xs" onClick={onNewSession}>
            New session
          </Button>
        }
      >
        {loading ? (
          <div className="py-4 text-center">
            <AsciiSpinner label="Loading sessions" />
          </div>
        ) : error ? (
          <ErrorBox message={error} onRetry={onRetryList} />
        ) : sessions.length === 0 ? (
          <EmptyState title="no sessions" hint="Start a new interview." />
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {sessions.map((s) => {
              const isActive = s.id === activeSessionId;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onSelectSession(s.id)}
                    aria-current={isActive ? 'true' : undefined}
                    className={`w-full cursor-pointer border p-2 text-left transition-colors ${
                      isActive
                        ? 'border-accent bg-bg text-fg'
                        : 'border-border bg-transparent text-fg hover:border-accent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold">{s.title}</span>
                      <Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted">
                      <span>{s.mode}</span>
                      <span>
                        {s.turnsAsked}/{s.maxTurns} turns
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </TerminalWindow>
    </aside>
  );
}

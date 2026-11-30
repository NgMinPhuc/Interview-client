import { Link, NavLink } from 'react-router';
import { useAuth } from '../../auth';
import { Badge, Button } from '../../ui';

const NAV_ITEMS = [
  { to: '/app', label: 'Interview Chat', end: true },
  { to: '/app/cv', label: 'CV Review', end: false },
  { to: '/app/reports', label: 'Reports', end: false },
  { to: '/app/profile', label: 'Profile', end: false },
  { to: '/app/payment', label: 'Billing', end: false },
] as const;

function BrandMark() {
  return (
    <svg
      width="18"
      height="18"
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

export function UserTopNav() {
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-20 border-b-2 border-border bg-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <Link
            to="/app"
            className="inline-flex items-center gap-2.5 text-fg no-underline hover:text-accent"
          >
            <BrandMark />
            <span className="font-sans text-sm font-bold tracking-wide text-fg">MockTerm</span>
          </Link>

          <nav aria-label="Workspace navigation" className="flex flex-wrap items-center gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex items-center border-2 px-3 py-1.5 font-sans text-xs font-medium no-underline transition-colors ${
                    isActive
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-transparent text-muted hover:border-border hover:bg-elevated/60 hover:text-fg'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {user ? (
            <div className="hidden items-center gap-2 md:flex">
              <span className="max-w-[160px] truncate font-sans text-xs text-muted">
                {user.fullName}
              </span>
              <Badge tone={user.role === 'ADMIN' ? 'warn' : 'accent'}>{user.role}</Badge>
            </div>
          ) : null}

          {user?.role === 'ADMIN' ? (
            <Link
              to="/admin"
              className="px-btn-press inline-flex items-center border-2 border-border bg-elevated px-3 py-1.5 font-sans text-xs font-semibold text-fg no-underline transition-colors hover:border-border-strong hover:text-accent"
            >
              Admin
            </Link>
          ) : null}

          <Button
            variant="ghost"
            className="px-3 py-1.5 text-xs"
            onClick={() => void logout()}
          >
            Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}

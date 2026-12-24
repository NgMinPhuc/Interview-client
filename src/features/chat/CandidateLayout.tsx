import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { useAuth } from '../../auth';
import { Badge, Button } from '../../ui';
import { useCandidateTheme } from './useCandidateTheme';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const PRIMARY_NAV = [
  { to: '/app', label: 'Trang chủ', end: true },
  { to: '/app/interview', label: 'Phỏng vấn', end: false },
  { to: '/app/cv', label: 'CV Studio', end: false },
  { to: '/app/reports', label: 'Báo cáo', end: false },
] as const;

const SECONDARY_NAV = [
  { to: '/app/profile', label: 'Hồ sơ' },
  { to: '/app/payment', label: 'Gói dịch vụ' },
] as const;

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-bold text-on-accent"
    >
      MT
    </span>
  );
}

interface CandidateLayoutProps {
  children: ReactNode;
}

export function CandidateLayout({ children }: CandidateLayoutProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useCandidateTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuId = useId();
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);
  const wasMobileOpenRef = useRef(false);

  useEffect(() => {
    if (mobileOpen) {
      wasMobileOpenRef.current = true;
      const drawer = mobileDrawerRef.current;
      const focusables = drawer
        ? Array.from(drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        : [];
      focusables[0]?.focus();

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setMobileOpen(false);
          return;
        }
        if (e.key === 'Tab' && drawer) {
          const items = Array.from(drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
          if (items.length === 0) {
            e.preventDefault();
            return;
          }
          const first = items[0]!;
          const last = items[items.length - 1]!;
          const active = document.activeElement as HTMLElement | null;
          if (e.shiftKey) {
            if (active === first || !drawer.contains(active)) {
              e.preventDefault();
              last.focus();
            }
          } else if (active === last || !drawer.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      };

      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('keydown', handleKeyDown);
      };
    } else if (wasMobileOpenRef.current) {
      wasMobileOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
    return undefined;
  }, [mobileOpen]);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/app"
            onClick={() => setMobileOpen(false)}
            className="inline-flex items-center gap-2.5 text-fg no-underline"
          >
            <BrandMark />
            <div className="leading-tight">
              <span className="block text-sm font-bold tracking-tight text-fg">MockTerm</span>
              <span className="block text-[11px] text-muted">Luyện CV & Phỏng vấn IT</span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md border border-border px-2 py-1 text-xs text-muted hover:text-fg lg:hidden"
            aria-label="Đóng menu"
          >
            ✕
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="space-y-1">
          {PRIMARY_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center rounded-lg px-3 py-2 text-sm font-medium no-underline transition-colors ${
                  isActive
                    ? 'bg-accent/10 text-accent'
                    : 'text-muted hover:bg-elevated hover:text-fg'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border pt-4">
          <p className="m-0 mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Tài khoản
          </p>
          <div className="space-y-1">
            {SECONDARY_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center rounded-lg px-3 py-1.5 text-xs font-medium no-underline transition-colors ${
                    isActive
                      ? 'bg-accent/10 text-accent'
                      : 'text-muted hover:bg-elevated hover:text-fg'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {user?.role === 'ADMIN' ? (
              <Link
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className="flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-warn no-underline hover:bg-elevated"
              >
                Admin
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-elevated/60 px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-border-strong"
        >
          <span>Giao diện</span>
          <span className="text-muted">{theme === 'light' ? 'Sáng' : 'Tối'}</span>
        </button>

        {user ? (
          <div className="rounded-lg border border-border bg-bg p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-semibold text-fg">{user.fullName}</span>
              <Badge tone={user.role === 'ADMIN' ? 'warn' : 'accent'}>{user.role}</Badge>
            </div>
            <p className="m-0 mt-0.5 truncate text-[11px] text-muted">{user.email}</p>
          </div>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          className="w-full py-1.5 text-xs"
          onClick={() => void logout()}
        >
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="candidate-shell flex min-h-dvh bg-bg text-fg" data-theme={theme}>
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface lg:block">
        <div className="sticky top-0 h-dvh overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div
          id={mobileMenuId}
          ref={mobileDrawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
          className="fixed inset-0 z-40 flex lg:hidden"
        >
          <div className="w-64 max-w-[82vw] border-r border-border bg-surface shadow-xl">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Đóng thanh điều hướng"
            className="flex-1 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      ) : null}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface px-4 py-3 lg:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={mobileOpen}
            aria-controls={mobileMenuId}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-fg"
          >
            Menu
          </button>
          <Link to="/app" className="text-sm font-bold text-fg no-underline">
            MockTerm
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-md border border-border px-2.5 py-1 text-xs text-muted"
          >
            {theme === 'light' ? 'Tối' : 'Sáng'}
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}

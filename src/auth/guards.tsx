import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import type { Role } from '../api/types';
import { AsciiSpinner, ErrorBox, TerminalWindow } from '../ui';
import { useAuth } from './AuthProvider';

interface GuardProps {
  children?: ReactNode;
}

/** Renders children (or the nested routes) only for a signed-in user. */
export function RequireAuth({ children }: GuardProps) {
  const { status, accountDeleted } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="p-6">
        <AsciiSpinner label="Restoring session" />
      </div>
    );
  }
  if (status === 'anonymous') {
    if (accountDeleted) {
      return <Navigate to="/" replace />;
    }
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children ?? <Outlet />;
}

/** Signed-in users with a different role see a denial; the server enforces it too. */
export function RequireRole({ role, children }: GuardProps & { role: Role }) {
  const { user } = useAuth();
  return (
    <RequireAuth>
      {user?.role === role ? (
        (children ?? <Outlet />)
      ) : (
        <main className="mx-auto max-w-xl p-6">
          <TerminalWindow title="permission denied" as="h1">
            <ErrorBox title="403" message={`This area needs the ${role} role. Ask an admin or go back.`} />
            <p className="mt-3">
              <Link className="text-accent underline" to="/app">
                cd /app
              </Link>
            </p>
          </TerminalWindow>
        </main>
      )}
    </RequireAuth>
  );
}

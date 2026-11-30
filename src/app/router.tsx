import { createBrowserRouter, type RouteObject } from 'react-router';
import { RequireAuth, RequireRole } from '../auth';
import { AsciiSpinner } from '../ui';
import { NotFound } from './NotFound';
import { RouteError } from './RouteError';

/**
 * Each feature lives in src/features/<name>/index.tsx and is code-split.
 * Feature owners edit only their folder: nested routes go inside the feature (`/app/*`).
 */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    hydrateFallbackElement: <AsciiSpinner label="Loading" />,
    children: [
      { path: '/', lazy: async () => ({ Component: (await import('../features/landing')).default }) },
      { path: '/login', lazy: async () => ({ Component: (await import('../features/auth')).LoginPage }) },
      { path: '/register', lazy: async () => ({ Component: (await import('../features/auth')).RegisterPage }) },
      {
        element: <RequireAuth />,
        children: [{ path: '/app/*', lazy: async () => ({ Component: (await import('../features/chat')).default }) }],
      },
      {
        element: <RequireRole role="ADMIN" />,
        children: [{ path: '/admin/*', lazy: async () => ({ Component: (await import('../features/admin')).default }) }],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);

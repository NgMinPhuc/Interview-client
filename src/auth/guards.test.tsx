import { screen } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { renderSignedIn, renderWithProviders } from '../test/utils';
import { RequireAuth, RequireRole } from './index';

function Where() {
  const { pathname, search } = useLocation();
  return <p>at {pathname + search}</p>;
}

const tree = (
  <Routes>
    <Route path="/login" element={<Where />} />
    <Route element={<RequireAuth />}>
      <Route path="/app" element={<p>app home</p>} />
    </Route>
    <Route element={<RequireRole role="ADMIN" />}>
      <Route path="/admin" element={<p>admin home</p>} />
    </Route>
  </Routes>
);

describe('route guards', () => {
  it('redirects anonymous users to /login with the original path in next', async () => {
    renderWithProviders(tree, { route: '/app' });
    expect(await screen.findByText('at /login?next=%2Fapp')).toBeInTheDocument();
  });

  it('lets a signed-in candidate into /app', async () => {
    await renderSignedIn(tree, 'dev', { route: '/app' });
    expect(await screen.findByText('app home')).toBeInTheDocument();
  });

  it('shows permission denied for a candidate on an admin route', async () => {
    await renderSignedIn(tree, 'dev', { route: '/admin' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/ADMIN role/);
    expect(screen.queryByText('admin home')).not.toBeInTheDocument();
  });

  it('lets an admin into /admin', async () => {
    await renderSignedIn(tree, 'admin', { route: '/admin' });
    expect(await screen.findByText('admin home')).toBeInTheDocument();
  });

  it('redirects anonymous users away from admin routes too', async () => {
    renderWithProviders(tree, { route: '/admin' });
    expect(await screen.findByText('at /login?next=%2Fadmin')).toBeInTheDocument();
  });
});

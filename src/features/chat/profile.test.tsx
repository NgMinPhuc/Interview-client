import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createMockApi } from '../../api/mock';
import type { MockRuntime } from '../../api/mock/runtime';
import { createTokenStore } from '../../api/tokenStore';
import { RequireAuth } from '../../auth';
import { renderSignedIn, TEST_USERS } from '../../test/utils';
import { ProfilePage } from './ProfilePage';

function ProfileTestRoutes() {
  return (
    <Routes>
      <Route path="/" element={<div>Landing Home</div>} />
      <Route path="/login" element={<div>Login Page</div>} />
      <Route element={<RequireAuth />}>
        <Route path="/app/profile" element={<ProfilePage />} />
      </Route>
    </Routes>
  );
}

describe('ProfilePage', () => {
  it('updates display name and shows updated name in profile', async () => {
    const user = userEvent.setup();
    await renderSignedIn(<ProfileTestRoutes />, 'dev', { route: '/app/profile' });

    const nameInput = await screen.findByLabelText(/display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Blake Updated');
    await user.click(screen.getByRole('button', { name: /save name/i }));

    expect(await screen.findByText('Display name updated.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Blake Updated' })).toBeInTheDocument();
  });

  it('shows error on wrong password when deleting account', async () => {
    const user = userEvent.setup();
    await renderSignedIn(<ProfileTestRoutes />, 'dev', { route: '/app/profile' });

    await user.type(await screen.findByLabelText(/confirm email/i), TEST_USERS.dev.email);
    await user.type(screen.getByLabelText(/current password/i), 'wrong-pass');
    await user.click(screen.getByRole('button', { name: /delete account/i }));

    expect(await screen.findByText('Incorrect password.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /candidate profile/i })).toBeInTheDocument();
  });

  it('shows retry on UNAVAILABLE and redirects to / after retry succeeds', async () => {
    const user = userEvent.setup();
    const tokens = createTokenStore();
    let unavailable = true;
    const runtime: Partial<MockRuntime> = {
      latencyMs: 0,
      simulateDeleteUnavailable: () => unavailable,
    };
    const api = createMockApi({ tokens, runtime });

    await renderSignedIn(<ProfileTestRoutes />, 'dev', { route: '/app/profile', api, tokens });

    await user.type(await screen.findByLabelText(/confirm email/i), TEST_USERS.dev.email);
    await user.type(screen.getByLabelText(/current password/i), TEST_USERS.dev.password);
    await user.click(screen.getByRole('button', { name: /delete account/i }));

    expect(await screen.findByText(/still purging/i)).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: /retry/i });

    unavailable = false;
    await user.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('Landing Home')).toBeInTheDocument();
    });
    await expect(api.auth.login(TEST_USERS.dev.email, TEST_USERS.dev.password)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
  });
});

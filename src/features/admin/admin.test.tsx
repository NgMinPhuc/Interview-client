import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api';
import { RequireRole } from '../../auth';
import { createTestApi, renderSignedIn } from '../../test/utils';
import AdminPage from './index';

function renderAdmin(opts?: ReturnType<typeof createTestApi>) {
  return renderSignedIn(
    <RequireRole role="ADMIN">
      <AdminPage />
    </RequireRole>,
    'admin',
    opts ? { api: opts.api, tokens: opts.tokens, route: '/admin' } : { route: '/admin' },
  );
}

describe('AdminPage', () => {
  it('renders header navigation and summary stats cards', async () => {
    const ctx = createTestApi();
    await renderAdmin(ctx);

    expect(await screen.findByText(/admin@example\.com/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'cd /app' })).toHaveAttribute('href', '/app');
    expect(screen.getByRole('button', { name: 'logout' })).toBeInTheDocument();

    const expectedStats = await ctx.api.admin.getStats();
    const statsSection = screen.getByRole('region', { name: 'stats' });
    await within(statsSection).findByText('users');
    expect(within(statsSection).getByText('users').closest('div')).toHaveTextContent(String(expectedStats.users));
    expect(within(statsSection).getByText('sessions').closest('div')).toHaveTextContent(
      String(expectedStats.sessions),
    );
    expect(within(statsSection).getByText('active cards').closest('div')).toHaveTextContent(
      String(expectedStats.activeCards),
    );
    expect(within(statsSection).getByText('rejected cards').closest('div')).toHaveTextContent(
      String(expectedStats.rejectedCards),
    );
    expect(within(statsSection).getByText('running jobs').closest('div')).toHaveTextContent(
      String(expectedStats.runningJobs),
    );
  });

  it('lists users, filters by search, and updates role and status', async () => {
    const user = userEvent.setup();
    await renderAdmin();

    const usersTable = await screen.findByRole('table', { name: 'Registered users' });
    expect(within(usersTable).getByText('dev@example.com')).toBeInTheDocument();
    expect(within(usersTable).getByText(/admin@example\.com/)).toBeInTheDocument();

    // Signed-in admin cannot modify own role or status
    expect(screen.getByRole('button', { name: 'Change role for admin@example.com to CANDIDATE' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Disable admin@example.com' })).toBeDisabled();

    // Search filtering
    const searchInput = screen.getByLabelText(/Search users/);
    await user.type(searchInput, 'dev');

    await waitFor(() => {
      const table = screen.getByRole('table', { name: 'Registered users' });
      expect(within(table).queryByText(/admin@example\.com/)).not.toBeInTheDocument();
      expect(within(table).getByText('dev@example.com')).toBeInTheDocument();
    });

    // Update role CANDIDATE -> ADMIN
    await user.click(screen.getByRole('button', { name: 'Change role for dev@example.com to ADMIN' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Change role for dev@example.com to CANDIDATE' })).toBeInTheDocument();
    });

    // Update status ACTIVE -> DISABLED
    await user.click(screen.getByRole('button', { name: 'Disable dev@example.com' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Activate dev@example.com' })).toBeInTheDocument();
    });
    const devRow = screen.getByText('dev@example.com').closest('tr')!;
    expect(within(devRow).getByText('[DISABLED]')).toBeInTheDocument();
  });

  it('displays mutation error via describeError when user update fails', async () => {
    const user = userEvent.setup();
    const ctx = createTestApi();
    vi.spyOn(ctx.api.admin, 'setRole').mockRejectedValueOnce(new ApiError('PERMISSION_DENIED', 'Role change blocked.'));

    await renderAdmin(ctx);
    const roleBtn = await screen.findByRole('button', { name: 'Change role for dev@example.com to ADMIN' });
    await user.click(roleBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent('Role change blocked.');

    // Subsequent status mutation clears the stale role error banner
    await user.click(screen.getByRole('button', { name: 'Disable dev@example.com' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('supports keyboard navigation between tabs', async () => {
    const user = userEvent.setup();
    await renderAdmin();

    const usersTab = await screen.findByRole('tab', { name: 'Users Management' });
    const kbTab = screen.getByRole('tab', { name: 'KB Cards & Build Jobs' });
    expect(usersTab).toHaveAttribute('aria-selected', 'true');
    expect(usersTab).toHaveAttribute('tabindex', '0');
    expect(kbTab).toHaveAttribute('tabindex', '-1');

    usersTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(kbTab).toHaveAttribute('aria-selected', 'true');
    expect(kbTab).toHaveFocus();

    await user.keyboard('{ArrowLeft}');
    expect(usersTab).toHaveAttribute('aria-selected', 'true');
    expect(usersTab).toHaveFocus();
  });

  it('filters KB cards, rejects a card, and starts a build job', async () => {
    const user = userEvent.setup();
    const ctx = createTestApi();
    await renderAdmin(ctx);

    expect(await screen.findByText(/admin@example\.com/)).toBeInTheDocument();
    const initialStats = await ctx.api.admin.getStats();

    // Switch to KB Cards & Build Jobs tab
    await user.click(screen.getByRole('tab', { name: 'KB Cards & Build Jobs' }));

    const cardsTable = await screen.findByRole('table', { name: 'Knowledge base cards' });
    expect(within(cardsTable).getByText('card_go_1')).toBeInTheDocument();
    expect(within(cardsTable).getByText('card_pg_1')).toBeInTheDocument();

    // Filter by skillId
    const skillFilter = screen.getByLabelText(/Filter by skill ID/);
    await user.type(skillFilter, 'postgres.indexing');

    await waitFor(() => {
      expect(screen.queryByText('card_go_1')).not.toBeInTheDocument();
    });
    expect(screen.getByText('card_pg_1')).toBeInTheDocument();

    // Clear skill filter and reject card_go_1
    await user.clear(skillFilter);
    const rejectBtn = await screen.findByRole('button', { name: 'Reject card card_go_1' });
    await user.click(rejectBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reject card card_go_1' })).toBeDisabled();
    });

    // Stats updated after reject
    const statsSection = screen.getByRole('region', { name: 'stats' });
    await waitFor(() => {
      expect(within(statsSection).getByText('active cards').closest('div')).toHaveTextContent(
        String(initialStats.activeCards - 1),
      );
    });

    // Filter by status REJECTED shows card_go_1
    await user.selectOptions(screen.getByLabelText(/Filter by status/), 'REJECTED');
    await waitFor(() => {
      expect(screen.queryByText('card_pg_1')).not.toBeInTheDocument();
    });
    expect(screen.getByText('card_go_1')).toBeInTheDocument();

    // Build jobs panel: existing seeded job
    const jobsTable = screen.getByRole('table', { name: 'KB build jobs' });
    expect(within(jobsTable).getByText('job_seed_1')).toBeInTheDocument();
    expect(within(jobsTable).getByRole('progressbar', { name: 'Progress for job_seed_1' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );

    // Validation on empty submit
    await user.click(screen.getByRole('button', { name: 'start build job' }));
    expect(screen.getByText('Enter at least one skill ID.')).toBeInTheDocument();

    // Start a new build job (duplicate skill IDs are deduplicated)
    await user.type(screen.getByLabelText(/Skill IDs/), 'go.concurrency, redis.caching, go.concurrency');
    await user.click(screen.getByRole('button', { name: 'start build job' }));

    await waitFor(() => {
      expect(within(jobsTable).getByText('go.concurrency, redis.caching')).toBeInTheDocument();
    });
    expect(within(jobsTable).getByText('[QUEUED]')).toBeInTheDocument();
  });
});

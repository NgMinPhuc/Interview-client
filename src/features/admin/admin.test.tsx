import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api';
import { RequireRole } from '../../auth';
import { createTestApi, renderSignedIn } from '../../test/utils';
import AdminPage from './index';

function renderAdmin(options?: { ctx?: ReturnType<typeof createTestApi>; route?: string }) {
  const route = options?.route ?? '/admin';
  const ctx = options?.ctx;
  return renderSignedIn(
    <Routes>
      <Route element={<RequireRole role="ADMIN" />}>
        <Route path="/admin/*" element={<AdminPage />} />
      </Route>
      <Route path="/app" element={<div>Candidate App</div>} />
    </Routes>,
    'admin',
    ctx ? { api: ctx.api, tokens: ctx.tokens, route } : { route },
  );
}

describe('AdminPage', () => {
  it('renders dedicated admin console shell, overview KPIs, quick actions, and recent build jobs at /admin', async () => {
    const ctx = createTestApi();
    await renderAdmin({ ctx, route: '/admin' });

    const sidebar = await screen.findByRole('complementary', { name: 'Admin sidebar' });
    expect(within(sidebar).getByText('ADMIN CONSOLE')).toBeInTheDocument();
    expect(within(sidebar).getByText('admin@example.com')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/admin');
    expect(within(sidebar).getByRole('link', { name: 'Users Directory' })).toHaveAttribute('href', '/admin/users');
    expect(within(sidebar).getByRole('link', { name: 'Knowledge Base' })).toHaveAttribute('href', '/admin/kb');
    expect(within(sidebar).getByRole('link', { name: 'Build Jobs' })).toHaveAttribute('href', '/admin/jobs');
    expect(within(sidebar).getByRole('link', { name: 'Switch to Candidate App' })).toHaveAttribute('href', '/app');
    expect(within(sidebar).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();

    // Header title and breadcrumb
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(breadcrumb).toHaveTextContent('Admin');
    expect(breadcrumb).toHaveTextContent('Overview');

    // System stats KPIs
    const expectedStats = await ctx.api.admin.getStats();
    const statsSection = screen.getByRole('region', { name: 'System stats' });
    await within(statsSection).findByText('Users');
    expect(within(statsSection).getByText('Users').closest('div')).toHaveTextContent(String(expectedStats.users));
    expect(within(statsSection).getByText('Sessions').closest('div')).toHaveTextContent(
      String(expectedStats.sessions),
    );
    expect(within(statsSection).getByText('Active Cards').closest('div')).toHaveTextContent(
      String(expectedStats.activeCards),
    );
    expect(within(statsSection).getByText('Rejected Cards').closest('div')).toHaveTextContent(
      String(expectedStats.rejectedCards),
    );
    expect(within(statsSection).getByText('Running Jobs').closest('div')).toHaveTextContent(
      String(expectedStats.runningJobs),
    );

    // Quick actions & recent build jobs widget
    const quickActions = screen.getByRole('region', { name: 'Quick Actions' });
    expect(within(quickActions).getByRole('link', { name: /Users Directory/ })).toHaveAttribute('href', '/admin/users');
    expect(within(quickActions).getByRole('link', { name: /Knowledge Base/ })).toHaveAttribute('href', '/admin/kb');
    expect(within(quickActions).getByRole('link', { name: /Build Jobs/ })).toHaveAttribute('href', '/admin/jobs');

    const recentJobs = screen.getByRole('region', { name: 'Recent Build Jobs' });
    expect(await within(recentJobs).findByText('job_seed_1')).toBeInTheDocument();
    expect(within(recentJobs).getByRole('progressbar', { name: 'Progress for job_seed_1' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
  });

  it('navigates between all 4 admin routes via the sidebar', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin' });

    const nav = await screen.findByRole('navigation', { name: 'Admin navigation' });
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');

    await user.click(within(nav).getByRole('link', { name: 'Users Directory' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Users Directory' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Users Directory' })).toHaveAttribute('aria-current', 'page');

    await user.click(within(nav).getByRole('link', { name: 'Knowledge Base' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Knowledge Base' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Knowledge Base' })).toHaveAttribute('aria-current', 'page');

    await user.click(within(nav).getByRole('link', { name: 'Build Jobs' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Build Jobs' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Build Jobs' })).toHaveAttribute('aria-current', 'page');
  });

  it('lists users, enforces self-modification guard, filters by search, and updates role and status at /admin/users', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin/users' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Users Directory' })).toBeInTheDocument();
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
    expect(within(devRow).getByText('DISABLED')).toBeInTheDocument();
  });

  it('displays mutation error via describeError when user update fails on /admin/users', async () => {
    const user = userEvent.setup();
    const ctx = createTestApi();
    vi.spyOn(ctx.api.admin, 'setRole').mockRejectedValueOnce(new ApiError('PERMISSION_DENIED', 'Role change blocked.'));

    await renderAdmin({ ctx, route: '/admin/users' });
    const roleBtn = await screen.findByRole('button', { name: 'Change role for dev@example.com to ADMIN' });
    await user.click(roleBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent('Role change blocked.');

    // Subsequent status mutation clears the stale role error banner
    await user.click(screen.getByRole('button', { name: 'Disable dev@example.com' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('filters KB cards and rejects a card at /admin/kb, updating overview stats', async () => {
    const user = userEvent.setup();
    const ctx = createTestApi();
    await renderAdmin({ ctx, route: '/admin/kb' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Knowledge Base' })).toBeInTheDocument();
    const initialStats = await ctx.api.admin.getStats();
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

    // Filter by status REJECTED shows card_go_1
    await user.selectOptions(screen.getByLabelText(/Filter by status/), 'REJECTED');
    await waitFor(() => {
      expect(screen.queryByText('card_pg_1')).not.toBeInTheDocument();
    });
    expect(screen.getByText('card_go_1')).toBeInTheDocument();

    // Navigate back to Overview and confirm invalidated stats reflect the rejected card
    const nav = screen.getByRole('navigation', { name: 'Admin navigation' });
    await user.click(within(nav).getByRole('link', { name: 'Overview' }));

    const statsSection = await screen.findByRole('region', { name: 'System stats' });
    await waitFor(() => {
      expect(within(statsSection).getByText('Active Cards').closest('div')).toHaveTextContent(
        String(initialStats.activeCards - 1),
      );
    });
  });

  it('lists build jobs, validates empty submit, and deduplicates skill IDs on /admin/jobs', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin/jobs' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Build Jobs' })).toBeInTheDocument();
    const jobsTable = await screen.findByRole('table', { name: 'KB build jobs' });
    expect(within(jobsTable).getByText('job_seed_1')).toBeInTheDocument();
    expect(within(jobsTable).getByRole('progressbar', { name: 'Progress for job_seed_1' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );

    // Validation on empty submit
    await user.click(screen.getByRole('button', { name: 'Start build job' }));
    expect(screen.getByText('Enter at least one skill ID.')).toBeInTheDocument();

    // Start a new build job (duplicate skill IDs are deduplicated)
    await user.type(screen.getByLabelText(/Skill IDs/), 'go.concurrency, redis.caching, go.concurrency');
    await user.click(screen.getByRole('button', { name: 'Start build job' }));

    await waitFor(() => {
      expect(within(jobsTable).getByText('go.concurrency, redis.caching')).toBeInTheDocument();
    });
    expect(within(jobsTable).getByText('QUEUED')).toBeInTheDocument();
  });

  it('renders overview SVG charts, microservice health strip, and switches time range (7D / 30D)', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin' });

    const rangeGroup = await screen.findByRole('group', { name: 'Analytics time range' });
    const btn7d = within(rangeGroup).getByRole('button', { name: '7D' });
    const btn30d = within(rangeGroup).getByRole('button', { name: '30D' });
    expect(btn7d).toHaveAttribute('aria-pressed', 'true');
    expect(btn30d).toHaveAttribute('aria-pressed', 'false');

    // Initial 7D charts and 4-microservice health strip
    expect(screen.getByRole('img', { name: 'Interview traffic and completion chart for 7D' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Session mode split donut chart for 7D/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Skill mastery and guardrail pass rates for 7D' })).toBeInTheDocument();

    const healthStrip = screen.getByRole('region', { name: 'Microservice health' });
    expect(within(healthStrip).getByText(/Identity/)).toBeInTheDocument();
    expect(within(healthStrip).getByText(/Interview/)).toBeInTheDocument();
    expect(within(healthStrip).getByText(/CV/)).toBeInTheDocument();
    expect(within(healthStrip).getByText(/ParadeDB \+ Bedrock/)).toBeInTheDocument();

    // Switch to 30D and verify charts update live
    await user.click(btn30d);
    expect(btn30d).toHaveAttribute('aria-pressed', 'true');
    expect(btn7d).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('img', { name: 'Interview traffic and completion chart for 30D' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Session mode split donut chart for 30D/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Skill mastery and guardrail pass rates for 30D' })).toBeInTheDocument();
  });

  it('renders AI Telemetry RAG funnel, latency chart, and filters guardrail audit events at /admin/telemetry', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin/telemetry' });

    expect(await screen.findByRole('heading', { level: 1, name: 'AI Telemetry' })).toBeInTheDocument();
    expect(screen.getByText('FE Preview')).toBeInTheDocument();

    // Corrective RAG card funnel stages
    const funnel = screen.getByRole('region', { name: 'Corrective RAG Card Funnel' });
    expect(within(funnel).getByText('Drafted')).toBeInTheDocument();
    expect(within(funnel).getByText('240')).toBeInTheDocument();
    expect(within(funnel).getByText('Deduped')).toBeInTheDocument();
    expect(within(funnel).getByText('L3 Verified')).toBeInTheDocument();
    expect(within(funnel).getByText('Revised')).toBeInTheDocument();
    expect(within(funnel).getByText('Published to Bank')).toBeInTheDocument();
    expect(within(funnel).getByText('186')).toBeInTheDocument();

    // Latency SVG chart
    expect(screen.getByRole('img', { name: 'LLM and retrieval latency and compute share bar chart' })).toBeInTheDocument();

    // Guardrail audit feed filtering
    const feedList = screen.getByRole('list', { name: 'Guardrail event stream' });
    expect(within(feedList).getAllByRole('listitem')).toHaveLength(6);

    const filterGroup = screen.getByRole('group', { name: 'Filter guardrail events' });
    await user.click(within(filterGroup).getByRole('button', { name: 'L3_CONTRADICTION' }));
    expect(within(feedList).getAllByRole('listitem')).toHaveLength(2);
    expect(within(feedList).queryByText('G1_OFF_TOPIC')).not.toBeInTheDocument();

    // Pause / Resume toggle
    const pauseBtn = screen.getByRole('button', { name: 'Pause Feed' });
    await user.click(pauseBtn);
    expect(screen.getByRole('button', { name: 'Resume Feed' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('PAUSED')).toBeInTheDocument();
  });

  it('renders live Beta curve, updates policy decision, and toggles guardrail flags at /admin/sandbox', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin/sandbox' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Policy Lab' })).toBeInTheDocument();
    expect(screen.getByText('FE Preview')).toBeInTheDocument();

    // Beta distribution SVG renders
    expect(screen.getByRole('img', { name: /Beta posterior distribution curve/ })).toBeInTheDocument();

    // Adjust sliders to drive ADVANCE decision
    const alphaSlider = screen.getByLabelText('Mastery Prior α');
    const scoreSlider = screen.getByLabelText('Current Turn Score');
    fireEvent.change(alphaSlider, { target: { value: '8' } });
    fireEvent.change(scoreSlider, { target: { value: '92' } });
    expect(screen.getByText('ADVANCE')).toBeInTheDocument();

    // Toggle a guardrail feature flag and reset defaults
    const strictSwitch = screen.getByRole('switch', { name: 'Strict Citation Mode' });
    expect(strictSwitch).toHaveAttribute('aria-checked', 'false');
    await user.click(strictSwitch);
    expect(strictSwitch).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: 'Reset defaults' }));
    expect(strictSwitch).toHaveAttribute('aria-checked', 'false');
  });

  it('opens future-feature Admin Assistant drawer with disabled controls and closes on button click', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin' });

    const trigger = await screen.findByRole('button', { name: /Admin Assistant/ });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Admin Assistant' });
    expect(within(dialog).getByText('Sắp có')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Admin assistant message')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Send' })).toBeDisabled();

    await user.click(within(dialog).getByRole('button', { name: 'Close assistant' }));
    expect(screen.queryByRole('dialog', { name: 'Admin Assistant' })).not.toBeInTheDocument();
  });

  it('M1: shows card count summary and loads more pages on click at /admin/kb', async () => {
    const user = userEvent.setup();
    const ctx = createTestApi();
    vi.spyOn(ctx.api.admin, 'listCards')
      .mockResolvedValueOnce({
        items: [
          {
            id: 'card_p1',
            skillId: 'go.concurrency',
            question: 'Page 1 question',
            nuggets: ['n1'],
            status: 'ACTIVE',
            verified: true,
          },
        ],
        nextCursor: 'cursor-2',
        totalSize: 2,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'card_p2',
            skillId: 'go.concurrency',
            question: 'Page 2 question',
            nuggets: ['n2'],
            status: 'ACTIVE',
            verified: true,
          },
        ],
        nextCursor: undefined,
        totalSize: 2,
      });

    await renderAdmin({ ctx, route: '/admin/kb' });
    expect(await screen.findByText('card_p1')).toBeInTheDocument();
    expect(screen.getByText('Showing 1 of 2')).toBeInTheDocument();

    const loadMore = screen.getByRole('button', { name: 'Load more' });
    await user.click(loadMore);

    expect(await screen.findByText('card_p2')).toBeInTheDocument();
    expect(screen.getByText('Showing 2 of 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('M3: states on /admin/jobs that it lists jobs started from this browser', async () => {
    await renderAdmin({ route: '/admin/jobs' });
    expect(await screen.findByText(/Lists jobs started from this browser/i)).toBeInTheDocument();
  });

  it('M4: displays em dash when sessions stat is omitted on /admin', async () => {
    const ctx = createTestApi();
    vi.spyOn(ctx.api.admin, 'getStats').mockResolvedValueOnce({
      users: 10,
      activeCards: 100,
      rejectedCards: 5,
      runningJobs: 1,
    });

    await renderAdmin({ ctx, route: '/admin' });
    const statsSection = await screen.findByRole('region', { name: 'System stats' });
    await within(statsSection).findByText('Sessions');
    expect(within(statsSection).getByText('Sessions').closest('div')).toHaveTextContent('—');
  });

  it('C16: shows loading spinner instead of stale rows when switching KB card status filter', async () => {
    const user = userEvent.setup();
    const ctx = createTestApi();
    let resolveRejected!: (value: Awaited<ReturnType<typeof ctx.api.admin.listCards>>) => void;
    const rejectedPending = new Promise<Awaited<ReturnType<typeof ctx.api.admin.listCards>>>((resolve) => {
      resolveRejected = resolve;
    });
    vi.spyOn(ctx.api.admin, 'listCards')
      .mockResolvedValueOnce({
        items: [
          {
            id: 'card_active_1',
            skillId: 'go.concurrency',
            question: 'Active question',
            nuggets: ['n1'],
            status: 'ACTIVE',
            verified: true,
          },
        ],
        nextCursor: undefined,
        totalSize: 1,
      })
      .mockReturnValueOnce(rejectedPending);

    await renderAdmin({ ctx, route: '/admin/kb' });
    expect(await screen.findByText('card_active_1')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Filter by status/), 'REJECTED');
    expect(await screen.findByText(/Loading KB cards/i)).toBeInTheDocument();
    expect(screen.queryByText('card_active_1')).not.toBeInTheDocument();

    resolveRejected({ items: [], nextCursor: undefined });
    expect(await screen.findByText('No matching cards')).toBeInTheDocument();
  });
});

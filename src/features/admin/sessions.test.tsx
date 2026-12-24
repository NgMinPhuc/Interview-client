import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api';
import { RequireRole } from '../../auth';
import { createTestApi, renderSignedIn } from '../../test/utils';
import AdminPage from './index';

function renderAdmin(options?: {
  ctx?: ReturnType<typeof createTestApi>;
  route?: string;
  role?: 'admin' | 'dev';
}) {
  const route = options?.route ?? '/admin/sessions';
  const ctx = options?.ctx;
  const role = options?.role ?? 'admin';
  return renderSignedIn(
    <Routes>
      <Route element={<RequireRole role="ADMIN" />}>
        <Route path="/admin/*" element={<AdminPage />} />
      </Route>
      <Route path="/app" element={<div>Candidate App</div>} />
    </Routes>,
    role,
    ctx ? { api: ctx.api, tokens: ctx.tokens, route } : { route },
  );
}

describe('Admin SessionsPage and ReportViewer', () => {
  it('links from UsersSection to SessionsPage with userId preselected', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin/users' });

    const link = await screen.findByRole('link', { name: 'View sessions for dev@example.com' });
    expect(link).toHaveAttribute('href', '/admin/sessions?userId=usr_dev');

    await user.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sessions & Reports' })).toBeInTheDocument();
    expect(await screen.findByText('ses_seed_1')).toBeInTheDocument();
    expect(screen.getByText('ses_seed_2')).toBeInTheDocument();
  });

  it('filters sessions by status and shows empty state when user has no sessions', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin/sessions?userId=usr_dev' });

    expect(await screen.findByText('ses_seed_1')).toBeInTheDocument();
    expect(screen.getByText('ses_seed_2')).toBeInTheDocument();

    const statusSelect = screen.getByLabelText('Filter by status');
    await user.selectOptions(statusSelect, 'COMPLETED');
    expect(await screen.findByText('ses_seed_1')).toBeInTheDocument();
    expect(screen.queryByText('ses_seed_2')).not.toBeInTheDocument();

    const userSelect = screen.getByLabelText('Filter by user');
    await user.selectOptions(userSelect, 'usr_admin');
    expect(await screen.findByText('No sessions found for this filter')).toBeInTheDocument();
  });

  it('renders distinct User, Admin (trace/cost), and Recruiter report views with practice disclaimer', async () => {
    const user = userEvent.setup();
    await renderAdmin({ route: '/admin/sessions?userId=usr_dev' });

    const viewBtn = await screen.findByRole('button', { name: 'View report for ses_seed_1' });
    await user.click(viewBtn);

    // Practice disclaimer is always visible
    const disclaimer = await screen.findByRole('note');
    expect(disclaimer).toHaveTextContent(/Điểm luyện tập/i);

    // Default tab: User
    const userView = await screen.findByTestId('report-view-USER');
    expect(within(userView).getByText(/Lời khuyên cho ứng viên/)).toBeInTheDocument();
    expect(screen.queryByTestId('report-view-ADMIN')).not.toBeInTheDocument();
    expect(screen.queryByText(/trace_id=trc_mock_01/)).not.toBeInTheDocument();

    // Switch to Admin tab: shows trace/cost adminNotes
    const tablist = screen.getByRole('tablist', { name: 'Report views' });
    await user.click(within(tablist).getByRole('tab', { name: 'Admin' }));
    const adminView = await screen.findByTestId('report-view-ADMIN');
    expect(within(adminView).getByText(/Trace & Chi phí/)).toBeInTheDocument();
    expect(within(adminView).getByText(/trace_id=trc_mock_01/)).toBeInTheDocument();
    expect(within(adminView).getByText(/cost=\$0\.0042/)).toBeInTheDocument();

    // Switch to Recruiter tab: shows recruiterSummary, hides admin trace/cost
    await user.click(within(tablist).getByRole('tab', { name: 'Recruiter' }));
    const recruiterView = await screen.findByTestId('report-view-RECRUITER');
    expect(within(recruiterView).getByText(/Tóm tắt cho nhà tuyển dụng/)).toBeInTheDocument();
    expect(screen.queryByText(/trace_id=trc_mock_01/)).not.toBeInTheDocument();
  });

  it('displays error box when report loading fails', async () => {
    const ctx = createTestApi();
    vi.spyOn(ctx.api.admin, 'getAdminReport').mockRejectedValueOnce(
      new ApiError('INTERNAL', 'Report service unavailable'),
    );
    await renderAdmin({ ctx, route: '/admin/sessions?userId=usr_dev&sessionId=ses_seed_1' });

    expect(await screen.findByText('Không tải được report')).toBeInTheDocument();
    expect(screen.getByText('Report service unavailable')).toBeInTheDocument();
  });

  it('blocks non-admin candidates from accessing /admin/sessions', async () => {
    await renderAdmin({ route: '/admin/sessions', role: 'dev' });
    expect(await screen.findByText('permission denied')).toBeInTheDocument();
    expect(screen.getByText(/This area needs the ADMIN role/)).toBeInTheDocument();
    expect(screen.queryByText('User Sessions')).not.toBeInTheDocument();
  });

  it('B20: shows neutral notice without Retry and does not request report for non-completed sessions', async () => {
    const user = userEvent.setup();
    const ctx = createTestApi();
    const reportSpy = vi.spyOn(ctx.api.admin, 'getAdminReport');
    await renderAdmin({ ctx, route: '/admin/sessions?userId=usr_dev' });

    // ses_seed_2 is ACTIVE in mock data
    const viewBtn = await screen.findByRole('button', { name: 'View report for ses_seed_2' });
    await user.click(viewBtn);

    expect(
      await screen.findByText(/Báo cáo chỉ có sau khi phiên phỏng vấn kết thúc/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.queryByText('Không tải được report')).not.toBeInTheDocument();
    expect(reportSpy).not.toHaveBeenCalled();
  });

  it('B20: shows user-not-found message for unknown userId in URL instead of silently showing first user', async () => {
    const ctx = createTestApi();
    const sessionsSpy = vi.spyOn(ctx.api.admin, 'listUserSessions');
    await renderAdmin({ ctx, route: '/admin/sessions?userId=usr_does_not_exist' });

    const userIdEl = await screen.findByText('usr_does_not_exist');
    expect(userIdEl.closest('[role="status"]')).toHaveTextContent(/Không tìm thấy người dùng/i);
    expect(sessionsSpy).not.toHaveBeenCalled();
  });

  it('B20: direct link to ACTIVE session waits for sessions list and never requests report', async () => {
    const ctx = createTestApi();
    const reportSpy = vi.spyOn(ctx.api.admin, 'getAdminReport');
    await renderAdmin({ ctx, route: '/admin/sessions?userId=usr_dev&sessionId=ses_seed_2' });

    expect(
      await screen.findByText(/Báo cáo chỉ có sau khi phiên phỏng vấn kết thúc/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(reportSpy).not.toHaveBeenCalled();
  });

  it('B20: direct link to session not on loaded page treats report-is-not-ready as neutral notice', async () => {
    const ctx = createTestApi();
    vi.spyOn(ctx.api.admin, 'getAdminReport').mockRejectedValueOnce(
      new ApiError('FAILED_PRECONDITION', 'report is not ready'),
    );
    await renderAdmin({ ctx, route: '/admin/sessions?userId=usr_dev&sessionId=ses_off_page_99' });

    expect(
      await screen.findByText(/Báo cáo chỉ có sau khi phiên phỏng vấn kết thúc/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.queryByText('Không tải được report')).not.toBeInTheDocument();
  });
});

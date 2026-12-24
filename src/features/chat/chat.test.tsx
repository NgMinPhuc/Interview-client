import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionDetail } from '../../api/types';
import { REFRESH_STORAGE_KEY } from '../../auth/AuthProvider';
import { createTestApi, renderSignedIn, type TEST_USERS } from '../../test/utils';
import ChatPage from './index';

function renderApp(who: keyof typeof TEST_USERS = 'dev', route = '/app') {
  return renderSignedIn(
    <Routes>
      <Route path="/app/*" element={<ChatPage />} />
    </Routes>,
    who,
    { route },
  );
}

describe('ChatPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('renders dashboard stepper, sidebar nav links, user badge, and hides Admin link for candidate', async () => {
    await renderApp('dev', '/app');

    expect(await screen.findByText('Dev Candidate')).toBeInTheDocument();
    expect(screen.getByText('CANDIDATE')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByText('Vòng luyện 4 bước')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute('href', '/app');
    expect(screen.getByRole('link', { name: 'Phỏng vấn' })).toHaveAttribute('href', '/app/interview');
    expect(screen.getByRole('link', { name: 'CV Studio' })).toHaveAttribute('href', '/app/cv');
    expect(screen.getByRole('link', { name: 'Báo cáo' })).toHaveAttribute('href', '/app/reports');
    expect(screen.getByRole('link', { name: 'Hồ sơ' })).toHaveAttribute('href', '/app/profile');
    expect(screen.getByRole('link', { name: 'Gói dịch vụ' })).toHaveAttribute('href', '/app/payment');
  });

  it('shows Admin link when signed in as ADMIN', async () => {
    await renderApp('admin', '/app');

    expect(await screen.findByText('Ada Admin')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
  });

  it('reveals conditional fields for JD and PERSONALIZED modes and fills topic from starter chip', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app/interview');

    const topicInput = await screen.findByLabelText(/topic/i);
    expect(topicInput).toBeInTheDocument();
    expect(screen.queryByLabelText(/job description/i)).not.toBeInTheDocument();

    // Clicking a starter topic chip populates the topic field, and invalid starter is absent
    expect(screen.queryByRole('button', { name: 'distributed systems' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'postgres indexing' }));
    expect(topicInput).toHaveValue('postgres indexing');

    const modeGroup = screen.getByRole('group', { name: 'Interview mode' });
    await user.click(within(modeGroup).getByRole('button', { name: /^JD/i }));
    expect(screen.getByLabelText(/job description/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/cv text/i)).not.toBeInTheDocument();

    await user.click(within(modeGroup).getByRole('button', { name: /^PERSONALIZED/i }));
    expect(screen.getByLabelText(/job description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/cv text/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/cv file/i)).toBeInTheDocument();
  });

  it('creates & starts a session, streams feedback, expands sources, and ends session with report', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app/interview');

    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.selectOptions(screen.getByLabelText(/max turns/i), '2');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    // First question appears
    expect(
      await screen.findByText('How do you stop a goroutine leak when a consumer exits early?'),
    ).toBeInTheDocument();
    expect(screen.getByText('go.concurrency')).toBeInTheDocument();
    expect(screen.getByLabelText('Progress: 1 of 2 turns')).toBeInTheDocument();

    // Submit an answer
    const answerBox = screen.getByLabelText(/your answer/i);
    await user.type(answerBox, 'Pass a context and close the channel with a waitgroup.');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));

    // Streamed feedback + next badge + sources appear
    const turn1 = await screen.findByRole('article', { name: 'Turn 1' });
    await waitFor(() => {
      expect(within(turn1).getByText(/Covered:/)).toBeInTheDocument();
    });
    expect(await within(turn1).findByText('advance')).toBeInTheDocument();
    expect(within(turn1).getByText('Chuyển sang kỹ năng tiếp theo.')).toBeInTheDocument();

    // Expand RAG sources
    const sourcesBtn = await within(turn1).findByRole('button', { name: /Sources \(1\)/ });
    await user.click(sourcesBtn);
    expect(within(turn1).getByText('Go Concurrency Patterns: Context')).toBeInTheDocument();
    expect(within(turn1).getByText('Cancellation > Done channel')).toBeInTheDocument();

    // End session and view skill report (switches to Report tab automatically)
    await user.click(screen.getByRole('button', { name: 'End session' }));
    const reportSection = await screen.findByRole('region', { name: 'skill-report' });
    expect(await within(reportSection).findByText('score 100%')).toBeInTheDocument();
    expect(within(reportSection).getByText('Go Concurrency Patterns: Context')).toBeInTheDocument();
  });

  it('loads an existing completed session and its skill report from the history tab', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app/interview');

    await user.click(await screen.findByRole('tab', { name: /Lịch sử phỏng vấn/i }));
    const seededBtn = await screen.findByRole('button', { name: /topic: go concurrency/i });
    await user.click(seededBtn);

    expect(await screen.findByRole('article', { name: 'Turn 1' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Turn 2' })).toBeInTheDocument();

    // Switch to Report tab to inspect skill breakdown
    await user.click(screen.getByRole('tab', { name: 'Report' }));
    const reportSection = await screen.findByRole('region', { name: 'skill-report' });
    expect(await within(reportSection).findByText('go.concurrency')).toBeInTheDocument();
    expect(within(reportSection).getByText('postgres.indexing')).toBeInTheDocument();

    // Clicking ← Quay lại returns to the interview hub (history tab)
    await user.click(screen.getByRole('button', { name: '← Quay lại' }));
    expect(screen.getByRole('region', { name: 'Lịch sử phỏng vấn' })).toBeInTheDocument();
  });

  it('rejects unsupported and oversized CV files in PERSONALIZED mode', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await renderApp('dev', '/app/interview');

    await user.click(await screen.findByRole('button', { name: /^PERSONALIZED/i }));
    const fileInput = screen.getByLabelText(/cv file/i);

    const badTypeFile = new File(['pngdata'], 'photo.png', { type: 'image/png' });
    await user.upload(fileInput, badTypeFile);
    expect(await screen.findByText(/Loại tệp không được hỗ trợ/i)).toBeInTheDocument();
    expect(screen.queryByText(/Selected: photo\.png/)).not.toBeInTheDocument();

    const pdfFile = new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' });
    await user.upload(fileInput, pdfFile);
    expect(await screen.findByText(/Selected: resume\.pdf/)).toBeInTheDocument();
    expect(screen.getByLabelText(/cv text/i)).toHaveValue('');

    const oversizedFile = new File(['a'.repeat(101 * 1024)], 'huge.txt', { type: 'text/plain' });
    await user.upload(fileInput, oversizedFile);
    expect(await screen.findByText(/vượt quá giới hạn 50\.000 ký tự/i)).toBeInTheDocument();
    expect(screen.queryByText(/Selected: huge\.txt/)).not.toBeInTheDocument();
  });

  it('submits answer via Ctrl+Enter', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app/interview');

    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    const answerBox = await screen.findByLabelText(/your answer/i);
    await user.type(answerBox, 'Pass a context and close the channel.{Control>}{Enter}{/Control}');

    const turn1 = await screen.findByRole('article', { name: 'Turn 1' });
    await waitFor(() => {
      expect(within(turn1).getByText(/Covered:/)).toBeInTheDocument();
    });
  });

  it('navigates to /app/cv (CV Review Studio), uploads CV, preserves profile on empty error, and streams diff suggestions', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app');

    await user.click(await screen.findByRole('link', { name: 'CV Studio' }));
    expect(await screen.findByRole('heading', { name: 'CV Review Studio' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Sessions and account' })).not.toBeInTheDocument();

    const skillMatrix = screen.getByRole('region', { name: 'Skill Matrix' });
    expect(within(skillMatrix).getByText(/no cv uploaded/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/upload cv/i), 'Built Go and React services.');
    await user.click(screen.getByRole('button', { name: 'Save CV' }));

    expect(await within(skillMatrix).findByText('go.concurrency')).toBeInTheDocument();
    expect(within(skillMatrix).getByText('react.hooks')).toBeInTheDocument();

    // Empty update shows validation error while preserving extracted skill matrix
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    expect(await screen.findByText(/Nội dung CV đang trống./i)).toBeInTheDocument();
    expect(within(skillMatrix).getByText('go.concurrency')).toBeInTheDocument();

    // Stream side-by-side diff rewrite suggestions
    await user.type(screen.getByLabelText(/Target Job Description/i), 'Senior Go Engineer');
    const diffBoard = screen.getByRole('region', { name: 'Side-by-side diff review board' });
    await user.click(within(diffBoard).getByRole('button', { name: 'Suggest improvements' }));

    expect(await within(diffBoard).findByText('Experience > Payments API')).toBeInTheDocument();
    expect(within(diffBoard).getByText('PASS')).toBeInTheDocument();
    expect(await within(diffBoard).findByText('Projects > Analytics DB')).toBeInTheDocument();
    expect(within(diffBoard).getByText('DOWNGRADED')).toBeInTheDocument();

    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).not.toBeNull();
  });

  it('navigates to /app/reports (Reports Dashboard) and displays KPI summary and selected report', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app');

    await user.click(await screen.findByRole('link', { name: 'Báo cáo' }));
    expect(await screen.findByRole('heading', { name: 'Reports & Analytics' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Sessions and account' })).not.toBeInTheDocument();

    const kpiSection = screen.getByRole('region', { name: 'Session summary metrics' });
    expect(within(kpiSection).getByText('Total Sessions')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Completed Sessions')).toBeInTheDocument();

    const reportSection = await screen.findByRole('region', { name: 'skill-report' });
    expect(await within(reportSection).findByText('go.concurrency')).toBeInTheDocument();
    expect(within(reportSection).getByText('postgres.indexing')).toBeInTheDocument();
  });

  it('navigates to /app/profile (Profile Page) and displays account identity and quick actions', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app');

    await user.click(await screen.findByRole('link', { name: 'Hồ sơ' }));
    expect(await screen.findByRole('heading', { name: 'Candidate Profile' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Sessions and account' })).not.toBeInTheDocument();

    const identitySection = screen.getByRole('region', { name: 'Account identity' });
    expect(within(identitySection).getByText('Dev Candidate')).toBeInTheDocument();
    expect(within(identitySection).getByText('dev@example.com')).toBeInTheDocument();
    expect(within(identitySection).getByText('CANDIDATE')).toBeInTheDocument();
    expect(within(identitySection).getByText('ACTIVE')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Open Interview Chat' })).toHaveAttribute('href', '/app/interview');
    expect(screen.getByRole('link', { name: 'Launch CV Studio' })).toHaveAttribute('href', '/app/cv');
    expect(screen.getByRole('link', { name: 'Explore Reports' })).toHaveAttribute('href', '/app/reports');
  });

  it('navigates to /app/payment (Plans & Billing), toggles annual cycle, and switches plans locally', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app');

    await user.click(await screen.findByRole('link', { name: 'Gói dịch vụ' }));
    expect(await screen.findByRole('heading', { name: 'Plans & Billing' })).toBeInTheDocument();
    expect(screen.getByText(/All features are currently free/i)).toBeInTheDocument();

    // Switch billing cycle to Annual
    const cycleGroup = screen.getByRole('group', { name: 'Billing cycle' });
    await user.click(within(cycleGroup).getByRole('button', { name: /Annual/i }));
    const proCard = screen.getByRole('article', { name: 'Pro plan' });
    expect(within(proCard).getByText('$15')).toBeInTheDocument();

    // Select Pro plan locally
    await user.click(within(proCard).getByRole('button', { name: 'Select Plan' }));
    expect(within(proCard).getByRole('button', { name: 'Current Plan' })).toBeDisabled();
    expect(screen.getByText(/Plan updated to Pro/i)).toBeInTheDocument();

    // Empty states for saved payment method and invoice history (no fake card or invoices)
    expect(screen.queryByText('Visa •••• 4242')).not.toBeInTheDocument();
    expect(screen.queryByText('INV-2026-004')).not.toBeInTheDocument();
    expect(screen.getByText('No payment method saved')).toBeInTheDocument();
    expect(screen.getByText('No invoices yet')).toBeInTheDocument();
  });

  it('validates required inputs in NewSessionForm before calling the API', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app/interview');

    await user.click(await screen.findByRole('button', { name: 'Start interview' }));
    expect(await screen.findByText(/Vui lòng nhập chủ đề phỏng vấn/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^JD/i }));
    await user.click(screen.getByRole('button', { name: 'Start interview' }));
    expect(await screen.findByText(/Vui lòng nhập mô tả công việc/i)).toBeInTheDocument();
  });

  it('falls back to execCommand copy in CV Studio when navigator.clipboard is undefined', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app/cv');

    await user.type(await screen.findByLabelText(/upload cv/i), 'Built Go and React services.');
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    expect(await screen.findByText('go.concurrency')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Target Job Description/i), 'Senior Go Engineer');
    const diffBoard = screen.getByRole('region', { name: 'Side-by-side diff review board' });
    await user.click(within(diffBoard).getByRole('button', { name: 'Suggest improvements' }));
    expect(await within(diffBoard).findByText('Experience > Payments API')).toBeInTheDocument();

    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const originalExecCommand = document.execCommand;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    document.execCommand = () => true;
    try {
      const copyButtons = within(diffBoard).getAllByRole('button', { name: 'Copy rewrite' });
      await user.click(copyButtons[0]!);
      expect(await within(diffBoard).findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    } finally {
      document.execCommand = originalExecCommand;
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      }
    }
  });

  it('does not show Copied in CV Studio when clipboard API is unavailable or rejects', async () => {
    const user = userEvent.setup();
    await renderApp('dev', '/app/cv');

    await user.type(await screen.findByLabelText(/upload cv/i), 'Built Go and React services.');
    await user.click(screen.getByRole('button', { name: 'Save CV' }));
    expect(await screen.findByText('go.concurrency')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Target Job Description/i), 'Senior Go Engineer');
    const diffBoard = screen.getByRole('region', { name: 'Side-by-side diff review board' });
    await user.click(within(diffBoard).getByRole('button', { name: 'Suggest improvements' }));
    expect(await within(diffBoard).findByText('Experience > Payments API')).toBeInTheDocument();

    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    try {
      const copyButtons = within(diffBoard).getAllByRole('button', { name: 'Copy rewrite' });
      await user.click(copyButtons[0]!);
      expect(within(diffBoard).queryByRole('button', { name: 'Copied' })).not.toBeInTheDocument();
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      }
    }
  });

  it('C25: keeps composer and End session disabled until follow-up getSession resolves, then sends next answer once', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;
    const submitSpy = vi.spyOn(api.interview, 'submitAnswer');
    const originalGetSession = api.interview.getSession.bind(api.interview);

    let getSessionCalls = 0;
    let resolveFollowUp: ((detail: SessionDetail) => void) | undefined;
    let followUpDetailPromise: Promise<SessionDetail> | undefined;

    vi.spyOn(api.interview, 'getSession').mockImplementation((id, opts) => {
      getSessionCalls += 1;
      if (getSessionCalls === 2) {
        followUpDetailPromise = originalGetSession(id, opts);
        return new Promise<SessionDetail>((resolve) => {
          resolveFollowUp = resolve;
        });
      }
      return originalGetSession(id, opts);
    });

    await renderSignedIn(
      <Routes>
        <Route path="/app/*" element={<ChatPage />} />
      </Routes>,
      'dev',
      { route: '/app/interview', api: testApi.api, tokens: testApi.tokens },
    );

    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.selectOptions(screen.getByLabelText(/max turns/i), '3');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    const answerBox = await screen.findByLabelText(/your answer/i);
    await user.type(answerBox, 'First answer using context');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));

    // Turn 1 result is shown while follow-up getSession is still pending
    const turn1 = await screen.findByRole('article', { name: 'Turn 1' });
    expect(await within(turn1).findByText('probe')).toBeInTheDocument();

    expect(screen.getByLabelText(/your answer/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Submit answer' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'End session' })).toBeDisabled();

    // Resolve the delayed follow-up getSession
    const hydratedDetail = await followUpDetailPromise!;
    resolveFollowUp!(hydratedDetail);

    await waitFor(() => {
      expect(screen.getByLabelText(/your answer/i)).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: 'End session' })).toBeEnabled();

    // Type and submit the next answer; it should be sent exactly once
    await user.type(screen.getByLabelText(/your answer/i), 'Second answer with details');
    expect(screen.getByLabelText(/your answer/i)).toHaveValue('Second answer with details');
    const submitBtn = screen.getByRole('button', { name: 'Submit answer' });
    expect(submitBtn).toBeEnabled();
    await user.click(submitBtn);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
    });
    expect(submitSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ answer: 'Second answer with details' }),
      expect.anything(),
    );
  });
});

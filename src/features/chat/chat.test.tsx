import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { REFRESH_STORAGE_KEY } from '../../auth/AuthProvider';
import { renderSignedIn } from '../../test/utils';
import ChatPage from './index';

describe('ChatPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('renders session history, user badge, and hides /admin link for candidate', async () => {
    await renderSignedIn(<ChatPage />, 'dev', { route: '/app' });

    expect(await screen.findByText('Dev Candidate')).toBeInTheDocument();
    expect(screen.getByText('[CANDIDATE]')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '/admin' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'logout' })).toBeInTheDocument();

    expect(await screen.findByText('topic: go concurrency')).toBeInTheDocument();
    expect(screen.getByText('jd: backend engineer (postgres)')).toBeInTheDocument();
  });

  it('shows /admin link when signed in as ADMIN', async () => {
    await renderSignedIn(<ChatPage />, 'admin', { route: '/app' });

    expect(await screen.findByText('Ada Admin')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '/admin' })).toHaveAttribute('href', '/admin');
  });

  it('reveals conditional fields for JD and PERSONALIZED modes', async () => {
    const user = userEvent.setup();
    await renderSignedIn(<ChatPage />, 'dev', { route: '/app' });

    const modeSelect = await screen.findByLabelText(/mode/i);
    expect(screen.getByLabelText(/topic/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/job description/i)).not.toBeInTheDocument();

    await user.selectOptions(modeSelect, 'JD');
    expect(screen.getByLabelText(/job description/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/cv text/i)).not.toBeInTheDocument();

    await user.selectOptions(modeSelect, 'PERSONALIZED');
    expect(screen.getByLabelText(/job description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/cv text/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/cv file/i)).toBeInTheDocument();
  });

  it('creates & starts a session, streams feedback, expands sources, and ends session with report', async () => {
    const user = userEvent.setup();
    await renderSignedIn(<ChatPage />, 'dev', { route: '/app' });

    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.selectOptions(screen.getByLabelText(/max turns/i), '2');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    // First question appears
    expect(
      await screen.findByText('How do you stop a goroutine leak when a consumer exits early?'),
    ).toBeInTheDocument();
    expect(screen.getByText('[go.concurrency]')).toBeInTheDocument();
    expect(screen.getAllByText('1/2 turns').length).toBeGreaterThanOrEqual(1);

    // Submit an answer
    const answerBox = screen.getByLabelText(/your answer/i);
    await user.type(answerBox, 'Pass a context and close the channel with a waitgroup.');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));

    // Streamed feedback + next badge + sources appear
    const turn1 = await screen.findByRole('article', { name: 'Turn 1' });
    await waitFor(() => {
      expect(within(turn1).getByText(/Covered:/)).toBeInTheDocument();
    });
    expect(await within(turn1).findByText('[advance]')).toBeInTheDocument();
    expect(within(turn1).getByText('Moving to the next skill.')).toBeInTheDocument();

    // Expand RAG sources
    const sourcesBtn = await within(turn1).findByRole('button', { name: /Sources \(1\)/ });
    await user.click(sourcesBtn);
    expect(within(turn1).getByText('Go Concurrency Patterns: Context')).toBeInTheDocument();
    expect(within(turn1).getByText('Cancellation > Done channel')).toBeInTheDocument();

    // End session and view skill report
    await user.click(screen.getByRole('button', { name: 'End session' }));
    const reportSection = await screen.findByRole('region', { name: 'skill-report' });
    expect(await within(reportSection).findByText('[score 100%]')).toBeInTheDocument();
    expect(within(reportSection).getByText('Go Concurrency Patterns: Context')).toBeInTheDocument();
  });

  it('loads an existing completed session and its skill report from the sidebar', async () => {
    const user = userEvent.setup();
    await renderSignedIn(<ChatPage />, 'dev', { route: '/app' });

    const seededBtn = await screen.findByRole('button', { name: /topic: go concurrency/i });
    await user.click(seededBtn);

    expect(await screen.findByRole('article', { name: 'Turn 1' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Turn 2' })).toBeInTheDocument();

    const reportSection = await screen.findByRole('region', { name: 'skill-report' });
    expect(await within(reportSection).findByText('go.concurrency')).toBeInTheDocument();
    expect(within(reportSection).getByText('postgres.indexing')).toBeInTheDocument();

    // Clicking New session returns to the new session form
    await user.click(screen.getByRole('button', { name: 'New session' }));
    expect(screen.getByRole('region', { name: 'new-session' })).toBeInTheDocument();
  });

  it('toggles CV advisor panel, uploads CV, and streams improvement suggestions', async () => {
    const user = userEvent.setup();
    await renderSignedIn(<ChatPage />, 'dev', { route: '/app' });

    await user.click(await screen.findByRole('button', { name: 'CV advisor' }));
    const cvAside = await screen.findByRole('complementary', { name: 'CV profile and suggestions' });
    expect(within(cvAside).getByText(/no cv uploaded/i)).toBeInTheDocument();

    await user.type(within(cvAside).getByLabelText(/upload cv/i), 'Built Go and React services.');
    await user.click(within(cvAside).getByRole('button', { name: 'Save CV' }));

    expect(await within(cvAside).findByText('[go.concurrency: STRONG]')).toBeInTheDocument();
    expect(within(cvAside).getByText('[react.hooks: STRONG]')).toBeInTheDocument();

    await user.click(within(cvAside).getByRole('button', { name: 'Suggest improvements' }));
    expect(await within(cvAside).findByText('Experience > Payments API')).toBeInTheDocument();
    expect(within(cvAside).getByText('[PASS]')).toBeInTheDocument();
    expect(await within(cvAside).findByText('Projects > Analytics DB')).toBeInTheDocument();
    expect(within(cvAside).getByText('[DOWNGRADED]')).toBeInTheDocument();

    // Ensure sessionStorage token wasn't accidentally cleared
    expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).not.toBeNull();
  });

  it('rejects unsupported and oversized CV files in PERSONALIZED mode', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await renderSignedIn(<ChatPage />, 'dev', { route: '/app' });

    await user.selectOptions(await screen.findByLabelText(/mode/i), 'PERSONALIZED');
    const fileInput = screen.getByLabelText(/cv file/i);

    const badTypeFile = new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' });
    await user.upload(fileInput, badTypeFile);
    expect(await screen.findByText(/Unsupported file type/i)).toBeInTheDocument();
    expect(screen.queryByText(/Selected: resume\.pdf/)).not.toBeInTheDocument();

    const oversizedFile = new File(['a'.repeat(101 * 1024)], 'huge.txt', { type: 'text/plain' });
    await user.upload(fileInput, oversizedFile);
    expect(await screen.findByText(/CV file is too large/i)).toBeInTheDocument();
    expect(screen.queryByText(/Selected: huge\.txt/)).not.toBeInTheDocument();
  });

  it('submits answer via Ctrl+Enter and preserves CV profile on upload validation error', async () => {
    const user = userEvent.setup();
    await renderSignedIn(<ChatPage />, 'dev', { route: '/app' });

    // Start a session and submit answer with Ctrl+Enter
    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    const answerBox = await screen.findByLabelText(/your answer/i);
    await user.type(answerBox, 'Pass a context and close the channel.{Control>}{Enter}{/Control}');

    const turn1 = await screen.findByRole('article', { name: 'Turn 1' });
    await waitFor(() => {
      expect(within(turn1).getByText(/Covered:/)).toBeInTheDocument();
    });

    // Open CV advisor, upload a valid CV, then submit an empty update and ensure profile stays visible
    await user.click(screen.getByRole('button', { name: 'CV advisor' }));
    const cvAside = await screen.findByRole('complementary', { name: 'CV profile and suggestions' });
    await user.type(within(cvAside).getByLabelText(/upload cv/i), 'Built Go services.');
    await user.click(within(cvAside).getByRole('button', { name: 'Save CV' }));
    expect(await within(cvAside).findByText('[go.concurrency: STRONG]')).toBeInTheDocument();

    await user.click(within(cvAside).getByRole('button', { name: 'Save CV' }));
    expect(await within(cvAside).findByText(/The CV is empty/i)).toBeInTheDocument();
    expect(within(cvAside).getByText('[go.concurrency: STRONG]')).toBeInTheDocument();
  });
});

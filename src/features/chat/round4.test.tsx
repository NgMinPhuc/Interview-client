import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import type { Session } from '../../api/types';
import { createTestApi, renderSignedIn } from '../../test/utils';
import ChatPage from './index';
import { listAllSessions, SESSIONS_PAGE_SIZE } from './useAllSessions';

function renderChat(route = '/app/interview', testApi = createTestApi()) {
  return renderSignedIn(
    <Routes>
      <Route path="/app/*" element={<ChatPage />} />
    </Routes>,
    'dev',
    { route, api: testApi.api, tokens: testApi.tokens },
  );
}

describe('Round 4 chat fixes (C18, C19, C20, C22, C23, C24)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('C18: blocks stale submit when session advanced in another window and keeps typed answer', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;
    const submitSpy = vi.spyOn(api.interview, 'submitAnswer');
    const originalGetSession = api.interview.getSession.bind(api.interview);
    let staleTriggered = false;
    vi.spyOn(api.interview, 'getSession').mockImplementation(async (id, opts) => {
      const detail = await originalGetSession(id, opts);
      if (!staleTriggered) {
        staleTriggered = true;
        return {
          ...detail,
          currentCard: {
            cardId: 'card-advanced-other-window',
            skillId: 'postgres.indexing',
            difficulty: 3,
            question: 'How does a covering index avoid heap fetches?',
          },
        };
      }
      return detail;
    });

    await renderChat('/app/interview', testApi);
    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    expect(
      await screen.findByText('How do you stop a goroutine leak when a consumer exits early?'),
    ).toBeInTheDocument();

    const answerBox = screen.getByLabelText(/your answer/i);
    await user.type(answerBox, 'My carefully drafted answer');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));

    expect(
      await screen.findByText(
        'Phiên này đã được tiếp tục ở cửa sổ khác. Câu hỏi hiện tại đã được cập nhật, vui lòng kiểm tra lại trước khi gửi.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('How does a covering index avoid heap fetches?')).toBeInTheDocument();
    expect(screen.getByLabelText(/your answer/i)).toHaveValue('My carefully drafted answer');
    expect(submitSpy).not.toHaveBeenCalled();
  });

  it('C18: shows error and keeps answer if pre-check getSession fails', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;
    const submitSpy = vi.spyOn(api.interview, 'submitAnswer');
    vi.spyOn(api.interview, 'getSession').mockRejectedValueOnce(
      new ApiError('UNAVAILABLE', 'Server unreachable. Check your connection and retry.'),
    );

    await renderChat('/app/interview', testApi);
    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    const answerBox = await screen.findByLabelText(/your answer/i);
    await user.type(answerBox, 'Keep this answer');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));

    expect(
      await screen.findByText('Server unreachable. Check your connection and retry.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/your answer/i)).toHaveValue('Keep this answer');
    expect(submitSpy).not.toHaveBeenCalled();
  });

  it('C19: rapid same-tick clicks only invoke submitAnswer and endSession once', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;
    const endDeferred: { resolve?: (s: Session) => void } = {};
    const submitSpy = vi.spyOn(api.interview, 'submitAnswer');
    const originalEnd = api.interview.endSession.bind(api.interview);
    const endSpy = vi.spyOn(api.interview, 'endSession').mockImplementation(
      (id, opts) =>
        new Promise<Session>((resolve, reject) => {
          endDeferred.resolve = resolve;
          void originalEnd(id, opts).catch(reject);
        }),
    );

    await renderChat('/app/interview', testApi);
    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    const answerBox = await screen.findByLabelText(/your answer/i);
    await user.type(answerBox, 'Use context cancellation');

    const submitBtn = screen.getByRole('button', { name: 'Submit answer' });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByRole('article', { name: 'Turn 1' })).toBeInTheDocument();

    const endBtn = screen.getByRole('button', { name: 'End session' });
    fireEvent.click(endBtn);
    fireEvent.click(endBtn);
    expect(endSpy).toHaveBeenCalledTimes(1);
    expect(endBtn).toBeDisabled();

    endDeferred.resolve?.({
      id: 'sess-1',
      mode: 'TOPIC',
      status: 'COMPLETED',
      title: 'topic: go concurrency',
      maxTurns: 3,
      turnsAsked: 1,
      stateVersion: 2,
      createdAt: new Date().toISOString(),
    });
  });

  it('C20: rejects answers exceeding 32 KB UTF-8 before sending and keeps text', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;
    const submitSpy = vi.spyOn(api.interview, 'submitAnswer');

    await renderChat('/app/interview', testApi);
    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    const answerBox = await screen.findByLabelText(/your answer/i);
    const oversized = 'a'.repeat(32 * 1024 + 1);
    fireEvent.change(answerBox, { target: { value: oversized } });
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));

    expect(
      await screen.findByText('Câu trả lời quá dài (tối đa 32 KB). Vui lòng rút gọn rồi gửi lại.'),
    ).toBeInTheDocument();
    expect(answerBox).toHaveValue(oversized);
    expect(submitSpy).not.toHaveBeenCalled();
  });

  it('C22: ReportsPage links point to /app/interview', async () => {
    const testApi = createTestApi();
    const { api } = testApi;
    vi.spyOn(api.interview, 'listSessions').mockResolvedValue({ items: [], nextCursor: undefined });

    await renderChat('/app/reports', testApi);
    expect(await screen.findByRole('link', { name: 'Start New Interview' })).toHaveAttribute(
      'href',
      '/app/interview',
    );
    expect(screen.getByRole('link', { name: 'Go to Interview Chat' })).toHaveAttribute(
      'href',
      '/app/interview',
    );
  });

  it('C23: DashboardPage guide step 1 lists .pdf, .docx, .txt, .md', async () => {
    await renderChat('/app');
    expect(
      await screen.findByText(/tải CV \(\.pdf, \.docx, \.txt, \.md\)/i),
    ).toBeInTheDocument();
  });

  it('C24: listAllSessions follows nextCursor with pageSize 100 and stops on repeated cursor', async () => {
    const makeSession = (id: string): Session => ({
      id,
      mode: 'TOPIC',
      status: 'COMPLETED',
      title: `Session ${id}`,
      maxTurns: 3,
      turnsAsked: 3,
      stateVersion: 4,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const listSessions = vi
      .fn()
      .mockResolvedValueOnce({ items: [makeSession('s1')], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [makeSession('s2')], nextCursor: 'c3' })
      .mockResolvedValueOnce({ items: [makeSession('s3')], nextCursor: 'c3' });

    const all = await listAllSessions({ listSessions });
    expect(all.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(listSessions).toHaveBeenCalledTimes(3);
    expect(listSessions).toHaveBeenNthCalledWith(
      1,
      { pageSize: SESSIONS_PAGE_SIZE, cursor: undefined },
      { signal: undefined },
    );
    expect(listSessions).toHaveBeenNthCalledWith(
      2,
      { pageSize: SESSIONS_PAGE_SIZE, cursor: 'c2' },
      { signal: undefined },
    );
  });
});

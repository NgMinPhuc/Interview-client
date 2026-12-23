import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SessionDetail, TurnEvent } from '../../api/types';
import { createTestApi, renderSignedIn } from '../../test/utils';
import ChatPage from './index';

function renderChat(route = '/app/interview', testApi = createTestApi()) {
  return renderSignedIn(
    <Routes>
      <Route path="/app/*" element={<ChatPage />} />
    </Routes>,
    'dev',
    { route, api: testApi.api, tokens: testApi.tokens },
  );
}

describe('Round 9: server-driven completion on last turn', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('completes cleanly on the last turn when server returns stop without calling endSession', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;

    const firstCard = {
      cardId: 'card-1',
      skillId: 'go.concurrency',
      difficulty: 2,
      question: 'How do you stop a goroutine leak?',
    };
    const activeSession: Session = {
      id: 'ses-r9-1',
      mode: 'TOPIC',
      status: 'IN_PROGRESS',
      title: 'go concurrency',
      maxTurns: 1,
      turnsAsked: 0,
      stateVersion: 1,
      createdAt: '2026-12-24T00:00:00.000Z',
    };
    const completedSession: Session = {
      ...activeSession,
      status: 'COMPLETED',
      turnsAsked: 1,
      stateVersion: 2,
    };

    let completed = false;
    vi.spyOn(api.interview, 'createSession').mockResolvedValue(activeSession);
    vi.spyOn(api.interview, 'startSession').mockResolvedValue({ session: activeSession, firstCard });
    vi.spyOn(api.interview, 'getSession').mockImplementation(async (): Promise<SessionDetail> => ({
      session: completed ? completedSession : activeSession,
      turns: [],
      currentCard: completed ? undefined : firstCard,
    }));
    vi.spyOn(api.interview, 'submitAnswer').mockImplementation(async () => {
      completed = true;
      return { turnNo: 1 };
    });
    vi.spyOn(api.interview, 'streamTurn').mockImplementation(async function* (): AsyncIterable<TurnEvent> {
      yield { type: 'feedback_delta', text: '[COVERED] Context cancellation' };
      yield {
        type: 'next',
        action: 'stop',
        reason: 'Session completed.',
        card: undefined,
        stateVersion: 2,
        score: 85,
        sources: [],
        guardBlocked: false,
        repeat: false,
      };
    });
    const endSpy = vi.spyOn(api.interview, 'endSession');
    const reportSpy = vi.spyOn(api.interview, 'getReport').mockResolvedValue({
      sessionId: activeSession.id,
      skills: [],
    });
    vi.spyOn(api.interview, 'listSessions').mockImplementation(async () => ({
      items: [completed ? completedSession : activeSession],
    }));

    await renderChat('/app/interview', testApi);
    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    expect(await screen.findByText('How do you stop a goroutine leak?')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/your answer/i), 'Use context.WithCancel to signal exit.');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));

    expect(await screen.findByText('Interview session completed')).toBeInTheDocument();
    expect(screen.getByLabelText('Progress: 1 of 1 turns')).toBeInTheDocument();
    expect(screen.getByText('1/1')).toBeInTheDocument();
    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledTimes(1);
    });
    expect(endSpy).not.toHaveBeenCalled();

    // Return to hub and verify History shows COMPLETED.
    await user.click(screen.getByRole('button', { name: '← Quay lại' }));
    await user.click(screen.getByRole('tab', { name: /Lịch sử phỏng vấn/i }));
    expect(await screen.findByText('COMPLETED')).toBeInTheDocument();
  });

  it('ends cleanly when an answer is guard-blocked twice on the last turn', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;

    const firstCard = {
      cardId: 'card-1',
      skillId: 'go.concurrency',
      difficulty: 2,
      question: 'How do you stop a goroutine leak?',
    };
    const activeSession: Session = {
      id: 'ses-r9-2',
      mode: 'TOPIC',
      status: 'IN_PROGRESS',
      title: 'go concurrency',
      maxTurns: 1,
      turnsAsked: 0,
      stateVersion: 1,
      createdAt: '2026-12-24T00:00:00.000Z',
    };
    const completedSession: Session = {
      ...activeSession,
      status: 'COMPLETED',
      turnsAsked: 1,
      stateVersion: 3,
    };

    let attempt = 0;
    let completed = false;
    vi.spyOn(api.interview, 'createSession').mockResolvedValue(activeSession);
    vi.spyOn(api.interview, 'startSession').mockResolvedValue({ session: activeSession, firstCard });
    vi.spyOn(api.interview, 'getSession').mockImplementation(async (): Promise<SessionDetail> => ({
      session: completed ? completedSession : activeSession,
      turns: [],
      currentCard: completed ? undefined : firstCard,
    }));
    vi.spyOn(api.interview, 'submitAnswer').mockImplementation(async () => {
      attempt += 1;
      if (attempt >= 2) completed = true;
      return { turnNo: attempt };
    });
    vi.spyOn(api.interview, 'streamTurn').mockImplementation(async function* (): AsyncIterable<TurnEvent> {
      if (attempt === 1) {
        yield { type: 'feedback_delta', text: 'Answer was off-topic for the current question.' };
        yield {
          type: 'next',
          action: 'advance',
          reason: 'Next action: advance',
          card: firstCard,
          stateVersion: 2,
          sources: [],
          guardBlocked: true,
          repeat: true,
        };
      } else {
        yield { type: 'feedback_delta', text: 'Answer was off-topic for the current question.' };
        yield {
          type: 'next',
          action: 'stop',
          reason: 'Session completed.',
          card: undefined,
          stateVersion: 3,
          sources: [],
          guardBlocked: true,
          repeat: false,
        };
      }
    });
    const endSpy = vi.spyOn(api.interview, 'endSession');
    const reportSpy = vi.spyOn(api.interview, 'getReport').mockResolvedValue({
      sessionId: activeSession.id,
      skills: [],
    });
    vi.spyOn(api.interview, 'listSessions').mockImplementation(async () => ({
      items: [completed ? completedSession : activeSession],
    }));

    await renderChat('/app/interview', testApi);
    await user.type(await screen.findByLabelText(/topic/i), 'go concurrency');
    await user.click(screen.getByRole('button', { name: 'Start interview' }));

    // First blocked attempt: repeats same question, does not end session.
    await user.type(await screen.findByLabelText(/your answer/i), 'off topic 1');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByText('Please answer the current question again.')).toBeInTheDocument();
    expect(screen.getByText('0/1')).toBeInTheDocument();
    expect(endSpy).not.toHaveBeenCalled();

    // Second blocked attempt on the last turn: server completes session cleanly.
    await user.type(screen.getByLabelText(/your answer/i), 'off topic 2');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByText('Interview session completed')).toBeInTheDocument();
    expect(screen.getByText('1/1')).toBeInTheDocument();
    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledTimes(1);
    });
    expect(endSpy).not.toHaveBeenCalled();
  });

  it('continues turn numbering from session.turnsAsked after reload, including blocked attempts', async () => {
    const user = userEvent.setup();
    const testApi = createTestApi();
    const { api } = testApi;

    const card2 = {
      cardId: 'card-2',
      skillId: 'go.concurrency',
      difficulty: 2,
      question: 'How does select work?',
    };
    const card3 = {
      cardId: 'card-3',
      skillId: 'go.concurrency',
      difficulty: 3,
      question: 'Explain memory model happens-before.',
    };
    const resumedSession: Session = {
      id: 'ses-reloaded',
      mode: 'TOPIC',
      status: 'IN_PROGRESS',
      title: 'go concurrency',
      maxTurns: 3,
      turnsAsked: 1,
      stateVersion: 2,
      createdAt: '2026-12-24T00:00:00.000Z',
    };

    let submitCount = 0;
    let currentTurnsAsked = 1;
    vi.spyOn(api.interview, 'listSessions').mockResolvedValue({ items: [resumedSession] });
    vi.spyOn(api.interview, 'getSession').mockImplementation(async (): Promise<SessionDetail> => ({
      session: { ...resumedSession, turnsAsked: currentTurnsAsked, stateVersion: currentTurnsAsked + 1 },
      turns: [],
      currentCard: currentTurnsAsked === 1 ? card2 : card3,
    }));
    vi.spyOn(api.interview, 'submitAnswer').mockImplementation(async () => {
      submitCount += 1;
      if (submitCount === 2) currentTurnsAsked = 2;
      return { turnNo: submitCount + 1 };
    });
    vi.spyOn(api.interview, 'streamTurn').mockImplementation(async function* (): AsyncIterable<TurnEvent> {
      if (submitCount === 1) {
        yield { type: 'feedback_delta', text: 'Answer was off-topic for the current question.' };
        yield {
          type: 'next',
          action: 'advance',
          reason: 'Next action: advance',
          card: card2,
          stateVersion: 2,
          sources: [],
          guardBlocked: true,
          repeat: true,
        };
      } else {
        yield { type: 'feedback_delta', text: '[COVERED] Select multiplexes channels.' };
        yield {
          type: 'next',
          action: 'advance',
          reason: 'Next action: advance',
          card: card3,
          stateVersion: 3,
          score: 80,
          sources: [],
          guardBlocked: false,
          repeat: false,
        };
      }
    });

    await renderChat('/app/interview', testApi);
    await user.click(await screen.findByRole('tab', { name: /Lịch sử phỏng vấn/i }));
    await user.click(await screen.findByText('go concurrency'));
    expect(await screen.findByText('How does select work?')).toBeInTheDocument();

    // First answer is guard-blocked -> Turn 2, attempt 1.
    await user.type(screen.getByLabelText(/your answer/i), 'off topic');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByRole('article', { name: 'Turn 2, attempt 1' })).toBeInTheDocument();

    // Second answer succeeds -> Turn 2.
    await user.type(screen.getByLabelText(/your answer/i), 'select waits on multiple channel ops');
    await user.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByRole('article', { name: 'Turn 2' })).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ChatTurn } from './chatReducer';
import { TurnCard } from './TurnCard';

const baseCard = {
  cardId: 'card-2',
  skillId: 'go.concurrency',
  difficulty: 2,
  question: 'How do you cancel a goroutine?',
};

describe('TurnCard (J6b)', () => {
  it('uses distinct accessible name for a repeated attempt and hides score on blocked turns', () => {
    const repeatTurn: ChatTurn = {
      turnNo: 2,
      attempt: 1,
      guardBlocked: true,
      card: baseCard,
      answer: 'off-topic answer',
      feedback: 'Answer was off-topic for the current question.',
      score: 67,
      status: 'DONE',
      sources: [],
      next: { action: 'probe', reason: 'Please answer the current question again.' },
    };

    render(<TurnCard turn={repeatTurn} isStreaming={false} streamingFeedback="" />);

    expect(screen.getByRole('article', { name: 'Turn 2, attempt 1' })).toBeInTheDocument();
    expect(screen.queryByText(/Score/i)).not.toBeInTheDocument();
    expect(screen.getByText('Please answer the current question again.')).toBeInTheDocument();
  });

  it('keeps exact "Turn <n>" accessible name for counted blocked turn without score', () => {
    const countedBlockedTurn: ChatTurn = {
      turnNo: 2,
      guardBlocked: true,
      card: baseCard,
      answer: 'still off-topic',
      feedback: 'Answer was off-topic for the current question.',
      score: 67,
      status: 'DONE',
      sources: [],
      next: { action: 'advance', reason: 'Question skipped and counted as a turn.' },
    };

    render(<TurnCard turn={countedBlockedTurn} isStreaming={false} streamingFeedback="" />);

    expect(screen.getByRole('article', { name: 'Turn 2' })).toBeInTheDocument();
    expect(screen.queryByText(/Score/i)).not.toBeInTheDocument();
    expect(screen.getByText('Question skipped and counted as a turn.')).toBeInTheDocument();
  });
});

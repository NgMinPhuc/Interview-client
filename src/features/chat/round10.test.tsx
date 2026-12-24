import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Report } from '../../api/types';
import {
  clearAllAnswerDrafts,
  clearAnswerDraft,
  readAnswerDraft,
  writeAnswerDraft,
} from '../../auth/draftStorage';
import { ReportPanel } from './ReportPanel';

describe('Round 10 UI fixes (B21, B7/B22 draft storage)', () => {
  it('B21: truncates long citations around 400 chars with Xem thêm toggle and strips markdown/empty see', async () => {
    const user = userEvent.setup();
    const longSnippet =
      '```sql\nSELECT * FROM users;\n```\n[Postgres docs](https://example.com) (see ) ' +
      'index scan details '.repeat(40);
    const report: Report = {
      sessionId: 'sess-1',
      skills: [
        {
          skillId: 'postgres',
          score: 80,
          covered: ['B-tree'],
          missing: [],
          toReview: [],
          citations: [
            {
              chunkId: 'c1',
              title: 'Postgres Indexing',
              headingPath: 'indexes/btree',
              snippet: longSnippet,
            },
          ],
        },
      ],
    };

    render(<ReportPanel report={report} loading={false} error={null} />);

    const toggle = screen.getByRole('button', { name: 'Xem thêm' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/```/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(see\s*\)/i)).not.toBeInTheDocument();

    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Thu gọn' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('B7/B22: stores, isolates, and clears answer drafts per user and session', () => {
    sessionStorage.clear();
    writeAnswerDraft('user-a', 'sess-1', 'draft answer A');
    writeAnswerDraft('user-b', 'sess-1', 'draft answer B');

    expect(readAnswerDraft('user-a', 'sess-1')).toBe('draft answer A');
    expect(readAnswerDraft('user-b', 'sess-1')).toBe('draft answer B');

    clearAnswerDraft('user-a', 'sess-1');
    expect(readAnswerDraft('user-a', 'sess-1')).toBe('');
    expect(readAnswerDraft('user-b', 'sess-1')).toBe('draft answer B');

    clearAllAnswerDrafts();
    expect(readAnswerDraft('user-b', 'sess-1')).toBe('');
  });
});

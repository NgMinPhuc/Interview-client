import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Api } from '../../api/ports';
import type { CvSuggestion } from '../../api/types';
import { createTestApi, renderSignedIn } from '../../test/utils';
import { CvStudioPage } from './CvStudioPage';
import { formatRedactedTokens, stripBasicMarkdown } from './cvDisplay';

async function renderCvStudio(overrideCv: Partial<Api['cv']>) {
  const { tokens, api: base } = createTestApi();
  const api: Api = {
    ...base,
    cv: { ...base.cv, ...overrideCv },
  };
  return renderSignedIn(<CvStudioPage />, 'dev', { api, tokens, route: '/app/cv' });
}

describe('CvStudioPage helpers (B11c, B11d)', () => {
  it('B11c: replaces raw REDACTED_* tokens with friendly labels', () => {
    expect(
      formatRedactedTokens('See [REDACTED_URL], mail [REDACTED_EMAIL], call [REDACTED_PHONE], id [REDACTED_SSN]'),
    ).toBe('See [link hidden], mail [email hidden], call [phone hidden], id [redacted]');
  });

  it('B11d: strips basic markdown without interpreting HTML', () => {
    const raw = '## Heading\n- **Bold** and `code` with [docs](https://example.com) and <script>alert(1)</script>';
    const cleaned = stripBasicMarkdown(raw);
    expect(cleaned).toContain('Heading');
    expect(cleaned).toContain('Bold and code with docs');
    expect(cleaned).not.toContain('##');
    expect(cleaned).not.toContain('**');
    expect(cleaned).not.toContain('`');
    expect(cleaned).toContain('<script>alert(1)</script>');
  });

  it('B11d: keeps identifiers and arithmetic, strips emphasis around words', () => {
    expect(stripBasicMarkdown('call get_user_name and __init__ with a * b * c')).toBe(
      'call get_user_name and __init__ with a * b * c',
    );
    expect(stripBasicMarkdown('an *important* and _useful_ note')).toBe('an important and useful note');
  });
});

describe('CvStudioPage display fixes (B10, B11a, B11b, B11c, B11d)', () => {
  it('B11a: displays full skill names without truncate', async () => {
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [
          { skillId: 'android_development', level: 'STRONG' },
          { skillId: 'machine_learning_systems', level: 'PARTIAL' },
        ],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    });

    const skillEl = await screen.findByText('android_development');
    expect(skillEl).toBeInTheDocument();
    expect(skillEl.className).not.toContain('truncate');
    expect(screen.getByText('machine_learning_systems')).toBeInTheDocument();
  });

  it('B11b: shows clear empty-match message when Suggest improvements yields no suggestions', async () => {
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      createJd: async () => ({ jdId: 'jd-empty' }),
      async *suggestImprovements() {
        // Yields nothing when no skill in JD matches the question bank.
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Suggest improvements/i }));

    expect(
      await screen.findByText('Chưa có gợi ý nào cho mô tả công việc này'),
    ).toBeInTheDocument();
  });

  it('B10/B11c/B11d: formats redacted tokens, copies clean rewrite, wraps long text, and toggles long source snippets', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const longSnippet =
      '### Section\n**Important** details with `code` and https://example.com/' +
      'a'.repeat(280) +
      ' end.';

    const suggestion: CvSuggestion = {
      skillId: 'go.concurrency',
      kind: 'REWRITE',
      section: 'experience',
      original: 'Portfolio at [REDACTED_URL] and [REDACTED_EMAIL]',
      rewritten: 'Built Go services (see [REDACTED_URL])',
      rationale: 'Highlight measurable impact.',
      sources: [
        {
          chunkId: 'chunk-1',
          title: 'Go Guide',
          headingPath: 'Concurrency',
          snippet: longSnippet,
        },
      ],
      verdict: 'PASS',
    };

    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'go.concurrency', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      async *suggestImprovements() {
        yield suggestion;
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Suggest improvements/i }));

    const originalText = await screen.findByText('Portfolio at [link hidden] and [email hidden]');
    expect(originalText.className).toContain('break-words');
    expect(screen.queryByText(/REDACTED_URL/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copy rewrite/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('Built Go services (see [link hidden])');
    });

    fireEvent.click(screen.getByRole('button', { name: /Show sources \(1\)/i }));
    const showMoreBtn = await screen.findByRole('button', { name: 'Show more' });
    expect(showMoreBtn).toBeInTheDocument();
    expect(screen.queryByText(/###/)).not.toBeInTheDocument();

    fireEvent.click(showMoreBtn);
    expect(screen.getByRole('button', { name: 'Show less' })).toBeInTheDocument();
  });
});

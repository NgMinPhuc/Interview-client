import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Api } from '../../api/ports';
import type { CvSuggestion } from '../../api/types';
import { createTestApi, renderSignedIn } from '../../test/utils';
import { CvStudioPage } from './CvStudioPage';
import { cleanSourcePassage, formatRedactedTokens, stripBasicMarkdown } from './cvDisplay';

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

  it('B11d: keeps identifiers and arithmetic, strips emphasis and unclosed bold markers', () => {
    expect(stripBasicMarkdown('call get_user_name and __init__ with a * b * c')).toBe(
      'call get_user_name and __init__ with a * b * c',
    );
    expect(stripBasicMarkdown('an *important* and _useful_ note')).toBe('an important and useful note');
    expect(stripBasicMarkdown('  ### Experience\n**June 2026\nBuilt **core** API**')).toBe(
      'Experience\nJune 2026\nBuilt core API',
    );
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
    expect(skillEl.className).not.toContain('[overflow-wrap:anywhere]');
    expect(skillEl.className).toContain('break-words');
    expect(screen.getByText('machine_learning_systems')).toBeInTheDocument();
  });

  it('B11b: shows clear empty-match message when Suggest improvements yields no suggestions', async () => {
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
        activeJd: { id: 'jd-empty', title: 'Backend Engineer' },
      }),
      createJd: async () => ({ jdId: 'jd-empty' }),
      async *suggestImprovements() {
        // Yields nothing when no skill in JD matches the question bank.
      },
    });

    await screen.findByText(/Using saved JD:/i);
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));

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
        activeJd: { id: 'jd-1', title: 'Go Engineer' },
      }),
      async *suggestImprovements() {
        yield suggestion;
      },
    });

    await screen.findByText(/Using saved JD:/i);
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));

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

  it('N8: omits PASS badge on STUDY_RECOMMENDATION cards while showing it on REWRITE cards', async () => {
    const studyCard: CvSuggestion = {
      skillId: 'kubernetes',
      kind: 'STUDY_RECOMMENDATION',
      section: 'skills',
      original: 'Used Docker locally.',
      rewritten: '',
      rationale: 'Learn Kubernetes deployments.',
      sources: [],
      verdict: 'PASS',
    };
    const rewriteCard: CvSuggestion = {
      skillId: 'docker',
      kind: 'REWRITE',
      section: 'experience',
      original: 'Used Docker.',
      rewritten: 'Containerized services with Docker.',
      rationale: 'Clarify production usage.',
      sources: [],
      verdict: 'PASS',
    };

    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'docker', level: 'STRONG' }],
        gaps: ['kubernetes'],
        updatedAt: '2026-01-01T00:00:00.000Z',
        activeJd: { id: 'jd-1', title: 'Platform Engineer' },
      }),
      async *suggestImprovements() {
        yield studyCard;
        yield rewriteCard;
      },
    });

    await screen.findByText(/Using saved JD:/i);
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));

    expect(await screen.findByText('Study recommendation')).toBeInTheDocument();
    const passBadges = screen.getAllByText('PASS');
    expect(passBadges).toHaveLength(1);
  });

  it('B11/N8: strips raw markdown in passages and rewrites, preserves line breaks, and copies them', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const suggestion: CvSuggestion = {
      skillId: 'python',
      kind: 'REWRITE',
      section: 'experience',
      original: '### Backend\n- Built **API** service\n- Maintained get_user_name',
      rewritten: '**June 2026\n- Built REST API\n- Maintained __init__ and a * b',
      rationale: '### Note\nKeep **metrics** clear.',
      sources: [],
      verdict: 'PASS',
    };

    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'python', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
        activeJd: { id: 'jd-1', title: 'Python Engineer' },
      }),
      async *suggestImprovements() {
        yield suggestion;
      },
    });

    await screen.findByText(/Using saved JD:/i);
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));

    const originalEl = await screen.findByText(/Built API service/);
    expect(originalEl.className).toContain('whitespace-pre-wrap');
    expect(originalEl.textContent).toBe('Backend\n• Built API service\n• Maintained get_user_name');

    const rewrittenEl = screen.getByText(/Built REST API/);
    expect(rewrittenEl.className).toContain('whitespace-pre-wrap');
    expect(rewrittenEl.textContent).toBe('June 2026\n• Built REST API\n• Maintained __init__ and a * b');

    expect(screen.queryByText(/###/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copy rewrite/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('June 2026\n• Built REST API\n• Maintained __init__ and a * b');
    });
  });

  it('C7: saving a new CV clears old suggestions and shows gaps of the new CV without reload', async () => {
    let currentCv = 'cv-a';
    await renderCvStudio({
      getProfile: async () =>
        currentCv === 'cv-a'
          ? {
              id: 'cv-a',
              skills: [{ skillId: 'go', level: 'STRONG' }],
              gaps: ['kafka'],
              updatedAt: '2026-01-01T00:00:00.000Z',
              activeJd: { id: 'jd-1', title: 'Backend Engineer' },
            }
          : {
              id: 'cv-b',
              skills: [{ skillId: 'rust', level: 'STRONG' }],
              gaps: ['postgresql'],
              updatedAt: '2026-01-02T00:00:00.000Z',
              activeJd: { id: 'jd-1', title: 'Backend Engineer' },
            },
      uploadCv: async () => {
        currentCv = 'cv-b';
        return {
          id: 'cv-b',
          skills: [{ skillId: 'rust', level: 'STRONG' }],
          gaps: [],
          updatedAt: '2026-01-02T00:00:00.000Z',
        };
      },
      async *suggestImprovements() {
        yield {
          skillId: 'go',
          kind: 'REWRITE',
          section: 'Experience',
          original: 'Old CV bullet',
          rewritten: 'Old CV rewrite',
          sources: [],
          verdict: 'PASS',
        };
      },
    });

    await screen.findByText(/Using saved JD:/i);
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));
    expect(await screen.findByText('Old CV rewrite')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Update CV/i), { target: { value: 'New Rust CV' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save CV' }));

    await waitFor(() => {
      expect(screen.queryByText('Old CV rewrite')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('postgresql')).toBeInTheDocument();
  });

  it('C11: shows saved JD title clearly and never uses a JD silently when none exists', async () => {
    const suggestSpy = vi.fn();
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'go', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      suggestImprovements: suggestSpy,
    });

    expect(await screen.findByLabelText(/Target Job Description \(required for suggestions\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));
    expect(await screen.findByText(/chưa có mô tả công việc \(JD\)/i)).toBeInTheDocument();
    expect(suggestSpy).not.toHaveBeenCalled();
  });

  it('C11: displays saved JD title and updates label when a saved JD exists', async () => {
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'go', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
        activeJd: { id: 'jd-saved', title: 'Staff Go Engineer' },
      }),
    });

    expect(await screen.findByText(/Using saved JD:/i)).toBeInTheDocument();
    expect(screen.getByText('Staff Go Engineer')).toBeInTheDocument();
    expect(screen.getByLabelText(/optional — paste to replace saved JD/i)).toBeInTheDocument();
  });

  it('D3: deletes all stored CVs after confirm dialog and notes finished reports stay', async () => {
    const deleteAllCvs = vi.fn().mockResolvedValue({ deletedCount: 2, failedIds: [] });
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'go', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      deleteAllCvs,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Delete CV' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/finished interview reports will stay/i);

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete CV' })[1]!);
    await waitFor(() => {
      expect(deleteAllCvs).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('No CV uploaded')).toBeInTheDocument();
  });

  it('D3: reports partial delete failure honestly', async () => {
    const deleteAllCvs = vi.fn().mockResolvedValue({
      deletedCount: 1,
      failedIds: ['cv-2'],
      errorMessage: 'Server unreachable.',
    });
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'go', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      deleteAllCvs,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Delete CV' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete CV' })[1]!);
    expect(
      await screen.findByText(/Deleted 1 CV\(s\), but failed to delete 1 CV\(s\)/i),
    ).toBeInTheDocument();
  });

  it('keeps received suggestions visible and shows Retry when stream ends incomplete', async () => {
    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'go', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
        activeJd: { id: 'jd-1', title: 'Go Engineer' },
      }),
      async *suggestImprovements() {
        yield {
          skillId: 'go',
          kind: 'REWRITE',
          section: 'Experience',
          original: 'Partial original',
          rewritten: 'Partial rewrite',
          sources: [],
          verdict: 'PASS',
        };
        throw new Error('The suggestion stream ended before completing.');
      },
    });

    await screen.findByText(/Using saved JD:/i);
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));
    expect(await screen.findByText('Partial rewrite')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('cleanSourcePassage strips Hugo shortcodes and markdown while keeping code samples intact', () => {
    const raw = [
      '{{< note >}}',
      'Use {{< glossary_tooltip text="Pod" term_id="pod" >}} for **workloads**.',
      '{{< /note >}}',
      '```yaml',
      'containers:',
      '  - name: app',
      '    image: **keep**',
      '```',
    ].join('\n');
    const cleaned = cleanSourcePassage(raw);
    expect(cleaned).toContain('Use Pod for workloads.');
    expect(cleaned).not.toContain('{{<');
    expect(cleaned).not.toContain('**workloads**');
    expect(cleaned).toContain('  - name: app');
    expect(cleaned).toContain('    image: **keep**');
  });

  it('cleanSourcePassage strips ** spanning two lines but not across blank lines', () => {
    const raw = 'Use **multi-line\nbold text** in prose.\n\nKeep **separate\n\nparagraphs** untouched.';
    const cleaned = cleanSourcePassage(raw);
    expect(cleaned).toContain('Use multi-line\nbold text in prose.');
    expect(cleaned).not.toContain('**multi-line');
    expect(cleaned).not.toContain('bold text**');
    expect(cleaned).toContain('Keep **separate\n\nparagraphs** untouched.');
  });

  it('B3: rejects pasted CV text over 50,000 characters with exact count and limit without calling uploadCv', async () => {
    const uploadSpy = vi.fn();
    await renderCvStudio({
      getProfile: async () => null,
      uploadCv: uploadSpy,
    });

    const overLimit = 'a'.repeat(50_005);
    fireEvent.change(await screen.findByLabelText(/Upload CV/i), { target: { value: overLimit } });
    fireEvent.click(screen.getByRole('button', { name: 'Save CV' }));

    expect(await screen.findByText(/50\.005 ký tự.*50\.000 ký tự/)).toBeInTheDocument();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('B3: rejects .txt file over 50,000 characters with exact count and limit', async () => {
    const uploadSpy = vi.fn();
    await renderCvStudio({
      getProfile: async () => null,
      uploadCv: uploadSpy,
    });

    const input = await screen.findByLabelText(/CV file/i);
    const bigText = 'x'.repeat(50_123);
    const file = new File([bigText], 'resume.txt', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => bigText });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText(/50\.123 ký tự.*50\.000 ký tự/)).toBeInTheDocument();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('B12: blocks Suggest without saved CV in Vietnamese and clears message once CV is saved', async () => {
    const suggestSpy = vi.fn();
    const createJdSpy = vi.fn();
    await renderCvStudio({
      getProfile: async () => null,
      createJd: createJdSpy,
      suggestImprovements: suggestSpy,
      uploadCv: async () => ({
        id: 'cv-new',
        skills: [{ skillId: 'go', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    });

    fireEvent.change(await screen.findByLabelText(/Target Job Description/i), {
      target: { value: 'Senior Go Engineer' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));

    expect(await screen.findByText(/Bạn chưa lưu CV/i)).toBeInTheDocument();
    expect(createJdSpy).not.toHaveBeenCalled();
    expect(suggestSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Upload CV/i), { target: { value: 'Go backend developer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save CV' }));

    await waitFor(() => {
      expect(screen.queryByText(/Bạn chưa lưu CV/i)).not.toBeInTheDocument();
    });
  });

  it('B19: changing JD while suggestions are streaming ignores late result and unlocks button', async () => {
    let resolveStream!: () => void;
    const streamGate = new Promise<void>((resolve) => {
      resolveStream = resolve;
    });

    await renderCvStudio({
      getProfile: async () => ({
        id: 'cv-1',
        skills: [{ skillId: 'go', level: 'STRONG' }],
        gaps: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
        activeJd: { id: 'jd-1', title: 'Old JD' },
      }),
      createJd: async () => ({ jdId: 'jd-old', title: 'Old JD' }),
      async *suggestImprovements() {
        await streamGate;
        yield {
          skillId: 'go',
          kind: 'REWRITE',
          section: 'Experience',
          original: 'Old bullet',
          rewritten: 'STALE_REWRITE_SHOULD_NOT_SHOW',
          sources: [],
          verdict: 'PASS',
        };
      },
    });

    await screen.findByText(/Using saved JD:/i);
    const suggestBtn = screen.getByRole('button', { name: /Suggest improvements/i });
    fireEvent.click(suggestBtn);

    await waitFor(() => {
      expect(suggestBtn).toBeDisabled();
    });

    fireEvent.change(screen.getByLabelText(/Target Job Description/i), {
      target: { value: 'New Rust JD' },
    });

    await waitFor(() => {
      expect(suggestBtn).not.toBeDisabled();
    });

    resolveStream();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('STALE_REWRITE_SHOULD_NOT_SHOW')).not.toBeInTheDocument();
  });

  const savedCard = (rewritten: string): CvSuggestion => ({
    skillId: 'go',
    kind: 'REWRITE',
    section: 'Experience',
    original: 'Built Go services',
    rewritten,
    sources: [],
    verdict: 'PASS',
  });
  const profileWithJd = async () => ({
    id: 'cv-1',
    skills: [{ skillId: 'go', level: 'STRONG' as const }],
    gaps: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    activeJd: { id: 'jd-1', title: 'Go Engineer' },
  });

  it('P3-C11: shows the saved suggestions again after a reload without asking for new ones', async () => {
    const suggestSpy = vi.fn();
    const listSpy = vi.fn().mockResolvedValue([savedCard('SAVED_REWRITE')]);
    await renderCvStudio({
      getProfile: profileWithJd,
      listSuggestions: listSpy,
      suggestImprovements: suggestSpy,
    });

    expect(await screen.findByText('SAVED_REWRITE')).toBeInTheDocument();
    expect(listSpy.mock.calls[0]?.[0]).toEqual({ cvId: 'cv-1', jdId: 'jd-1' });
    expect(suggestSpy).not.toHaveBeenCalled();
  });

  it('P3-C11: a saved list that arrives late does not replace a newer run', async () => {
    let resolveSaved!: (items: CvSuggestion[]) => void;
    await renderCvStudio({
      getProfile: profileWithJd,
      listSuggestions: () => new Promise((resolve) => (resolveSaved = resolve)),
      async *suggestImprovements() {
        yield savedCard('NEW_REWRITE');
      },
    });

    await screen.findByText(/Using saved JD:/i);
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/i }));
    expect(await screen.findByText('NEW_REWRITE')).toBeInTheDocument();

    resolveSaved([savedCard('OLD_REWRITE')]);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('OLD_REWRITE')).not.toBeInTheDocument();
    expect(screen.getByText('NEW_REWRITE')).toBeInTheDocument();
  });

  it('P3-C11: failing to load saved suggestions leaves the page usable', async () => {
    await renderCvStudio({
      getProfile: profileWithJd,
      listSuggestions: async () => {
        throw new Error('offline');
      },
    });
    expect(await screen.findByText('Ready for review')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Suggest improvements/i })).toBeEnabled();
  });
});

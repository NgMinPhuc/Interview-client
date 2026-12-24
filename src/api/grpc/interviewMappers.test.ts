import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { describe, expect, it } from 'vitest';
import {
  ChunkRefSchema,
  CvPassageType,
  NuggetEvidenceSchema,
  NuggetLabel,
  PolicyAction,
  SkillReportSchema,
  SkillScoreSchema,
} from '../../gen/common/common_pb';
import { AdminCardSchema, AdminNuggetSchema, BuildJobStatus, GetBuildJobResponseSchema } from '../../gen/ai/admin_service_pb';
import { CvSuggestionSchema, SuggestionGuardStatus, SuggestionKind } from '../../gen/cv/cv_service_pb';
import {
  QuestionPromptSchema,
  SessionReportSchema,
  SessionStatus,
  SessionSummarySchema,
} from '../../gen/interview/interview_pb';
import {
  extractJdTitle,
  toBuildJob,
  toCard,
  toCvSuggestion,
  toKbCard,
  toNextAction,
  toReport,
  toSession,
  toSource,
  writeSessionMaxTurns,
  writeSessionMeta,
} from './interviewMappers';

const chunk = create(ChunkRefSchema, { chunkId: 'c1', documentTitle: 'Go Spec', headingPath: 'A > B', text: 'snippet' });

describe('interview mappers', () => {
  it.each([
    [PolicyAction.ADVANCE, 'advance'],
    [PolicyAction.PROBE, 'probe'],
    [PolicyAction.DIAGNOSE, 'diagnose'],
    [PolicyAction.SWITCH_SKILL, 'switch'],
    [PolicyAction.END_SESSION, 'stop'],
    [PolicyAction.REPEAT, 'probe'],
  ])('maps policy action %s to %s', (a, expected) => {
    expect(toNextAction(a)).toBe(expected);
  });

  it('maps a chunk to a source', () => {
    expect(toSource(chunk)).toEqual({ chunkId: 'c1', title: 'Go Spec', headingPath: 'A > B', snippet: 'snippet' });
  });

  it('maps a question prompt to a card', () => {
    const card = toCard(create(QuestionPromptSchema, { cardId: 'k1', skillId: 'go', questionText: 'Why?' }));
    expect(card).toEqual({ cardId: 'k1', skillId: 'go', difficulty: 0, question: 'Why?' });
  });

  it('uses fallback title and omits mode for unknown sessions, and restores saved metadata', () => {
    localStorage.clear();
    sessionStorage.clear();
    const unknown = toSession(
      create(SessionSummarySchema, {
        sessionId: 's-unknown',
        cvId: 'cv1',
        jdId: 'jd1',
        status: SessionStatus.ACTIVE,
        turnCount: 3,
        startedAt: timestampFromDate(new Date('2026-11-30T00:00:00.000Z')),
      }),
    );
    expect(unknown).toMatchObject({
      id: 's-unknown',
      mode: undefined,
      title: 'Phiên phỏng vấn 2026-11-30',
      status: 'IN_PROGRESS',
      turnsAsked: 3,
      maxTurns: 0,
      createdAt: '2026-11-30T00:00:00.000Z',
    });

    writeSessionMeta('s-known', { mode: 'TOPIC', title: 'go concurrency' });
    writeSessionMaxTurns('s-known', 5);
    const known = toSession(
      create(SessionSummarySchema, {
        sessionId: 's-known',
        cvId: 'cv1',
        jdId: 'jd1',
        status: SessionStatus.ACTIVE,
        turnCount: 2,
        startedAt: timestampFromDate(new Date('2026-11-30T00:00:00.000Z')),
      }),
    );
    expect(known).toMatchObject({
      id: 's-known',
      mode: 'TOPIC',
      title: 'go concurrency',
      maxTurns: 5,
      turnsAsked: 2,
    });
  });

  it('maps skillId, kind, and rationale on CvSuggestion', () => {
    const sug = toCvSuggestion(
      create(CvSuggestionSchema, {
        skillId: 'postgres.indexing',
        kind: SuggestionKind.STUDY_RECOMMENDATION,
        section: CvPassageType.EXPERIENCE,
        originalText: 'Used Postgres',
        suggestedText: '',
        rationale: 'Review B-tree composite index ordering.',
        studyMaterials: [chunk],
        guardStatus: SuggestionGuardStatus.PASSED,
      }),
    );
    expect(sug).toMatchObject({
      skillId: 'postgres.indexing',
      kind: 'STUDY_RECOMMENDATION',
      original: 'Used Postgres',
      rewritten: '',
      rationale: 'Review B-tree composite index ordering.',
      verdict: 'PASS',
    });
  });

  it('splits nuggets by label in a report', () => {
    const nugget = (label: NuggetLabel, nuggetText: string) => create(NuggetEvidenceSchema, { label, nuggetText });
    const report = toReport(
      create(SessionReportSchema, {
        sessionId: 's1',
        skills: [
          create(SkillReportSchema, {
            skillId: 'go',
            score: create(SkillScoreSchema, { mean: 0.7 }),
            nuggets: [
              nugget(NuggetLabel.COVERED, 'a'),
              nugget(NuggetLabel.MISSING, 'b'),
              nugget(NuggetLabel.PARTIAL, 'c'),
            ],
            studyMaterials: [chunk],
          }),
        ],
      }),
    );
    expect(report.skills[0]).toMatchObject({ skillId: 'go', score: 70, covered: ['a'], missing: ['b'], toReview: ['c'] });
    expect(report.skills[0]?.citations).toHaveLength(1);
  });

  it('maps cv suggestions and downgrades guarded ones', () => {
    const base = { section: CvPassageType.PROJECT, originalText: 'o', suggestedText: 'n' };
    expect(toCvSuggestion(create(CvSuggestionSchema, { ...base, guardStatus: SuggestionGuardStatus.PASSED }))).toMatchObject({
      section: 'project',
      verdict: 'PASS',
    });
    expect(
      toCvSuggestion(create(CvSuggestionSchema, { ...base, guardStatus: SuggestionGuardStatus.DOWNGRADED_METRICS })).verdict,
    ).toBe('DOWNGRADED');
  });
});

describe('ai admin mappers', () => {
  it('maps a card; verified only when every nugget is verified', () => {
    const nuggets = (...v: boolean[]) => v.map((verified) => create(AdminNuggetSchema, { text: 't', verified }));
    const card = (rejected: boolean, n: boolean[]) =>
      toKbCard(create(AdminCardSchema, { cardId: 'k', skillIds: ['go'], questionText: 'q', rejected, nuggets: nuggets(...n) }));
    expect(card(false, [true, true])).toMatchObject({ id: 'k', skillId: 'go', status: 'ACTIVE', verified: true });
    expect(card(true, [true, false])).toMatchObject({ status: 'REJECTED', verified: false });
    expect(card(false, []).verified).toBe(false);
  });

  it('maps build job status and progress', () => {
    const job = toBuildJob(
      create(GetBuildJobResponseSchema, { jobId: 'j', status: BuildJobStatus.COMPLETED, totalItems: 4, processedItems: 2 }),
    );
    expect(job).toMatchObject({ id: 'j', status: 'DONE', progress: 1 });
    const running = create(GetBuildJobResponseSchema, { status: BuildJobStatus.RUNNING, totalItems: 4, processedItems: 2 });
    expect(toBuildJob(running).progress).toBe(0.5);
    expect(toBuildJob(create(GetBuildJobResponseSchema, { status: BuildJobStatus.RUNNING })).progress).toBe(0);
  });
});

describe('extractJdTitle', () => {
  it('prefers explicitly labelled lines in English and Vietnamese', () => {
    const enJd = 'Who we are\nAcme builds cloud tools.\nPosition: Staff Platform Engineer\nRequirements:\n- Go';
    expect(extractJdTitle(enJd)).toBe('Staff Platform Engineer');

    const enTitle = 'About Us\nJob title: Frontend Architect\nWe build web apps.';
    expect(extractJdTitle(enTitle)).toBe('Frontend Architect');

    const vnJd = 'Mô tả công việc\nCông ty phát triển sản phẩm tài chính.\nVị trí: Kỹ sư Backend Go\nYêu cầu:';
    expect(extractJdTitle(vnJd)).toBe('Kỹ sư Backend Go');
  });

  it('skips section headings and company intro sentences to find a title line', () => {
    const jd = [
      'Who we are',
      'About Acme',
      'Acme is a global leader in distributed databases and analytics platforms.',
      'Senior Data Engineer',
      'Requirements:',
    ].join('\n');
    expect(extractJdTitle(jd)).toBe('Senior Data Engineer');

    const vnJd = ['Mô tả công việc', 'Kỹ sư Phần mềm Fullstack', 'Yêu cầu công việc:'].join('\n');
    expect(extractJdTitle(vnJd)).toBe('Kỹ sư Phần mềm Fullstack');
  });

  it('returns empty string when only headings and prose sentences exist', () => {
    const proseOnly = [
      'Who we are',
      'We are building the next generation of developer tools for modern teams.',
      'About the Role',
      'You will design scalable services in Go and PostgreSQL.',
    ].join('\n');
    expect(extractJdTitle(proseOnly)).toBe('');
    expect(extractJdTitle('')).toBe('');
    expect(extractJdTitle(undefined)).toBe('');
  });

  it.each([
    ['[Senior Java Developer]', 'Senior Java Developer'],
    ['Hiring Manager', 'Hiring Manager'],
    ['Chuyên viên tuyển dụng IT', 'Chuyên viên tuyển dụng IT'],
  ])('keeps the title %s', (line, title) => {
    expect(extractJdTitle(line)).toBe(title);
  });

  it('strips location tags, company hiring prefixes, and trailing salary parts', () => {
    expect(
      extractJdTitle('[Trung Kính-HN] HBLAB tìm kiếm Junior/Middle Golang - Offer up to $1500'),
    ).toBe('Junior/Middle Golang');
    expect(
      extractJdTitle('(HCM) FPT Software tuyển dụng Senior Java Developer | Lương 2000$'),
    ).toBe('Senior Java Developer');
    expect(
      extractJdTitle('[Remote] [US] Acme Corp is hiring Staff Backend Engineer - up to $200k'),
    ).toBe('Staff Backend Engineer');
    expect(
      extractJdTitle('Công ty ABC cần tuyển DevOps Engineer – Thu nhập hấp dẫn'),
    ).toBe('DevOps Engineer');
  });

  it('handles a 50 KB hostile line in under 50 ms', () => {
    const hostile = `[${'a'.repeat(25_000)} ${'b '.repeat(12_500)} - Offer up to $1500`;
    const start = performance.now();
    const result = extractJdTitle(hostile);
    const elapsed = performance.now() - start;
    expect(result).toBe('');
    expect(elapsed).toBeLessThan(50);
  });
});

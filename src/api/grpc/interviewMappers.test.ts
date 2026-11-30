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
import { CvSuggestionSchema, SuggestionGuardStatus } from '../../gen/cv/cv_service_pb';
import {
  QuestionPromptSchema,
  SessionReportSchema,
  SessionStatus,
  SessionSummarySchema,
} from '../../gen/interview/interview_pb';
import {
  toBuildJob,
  toCard,
  toCvSuggestion,
  toKbCard,
  toNextAction,
  toReport,
  toSession,
  toSource,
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

  it('derives mode and status from a session summary', () => {
    const s = toSession(
      create(SessionSummarySchema, {
        sessionId: 's1',
        cvId: 'cv1',
        jdId: 'jd1',
        status: SessionStatus.ACTIVE,
        turnCount: 3,
        startedAt: timestampFromDate(new Date('2026-11-30T00:00:00.000Z')),
      }),
    );
    expect(s).toMatchObject({ id: 's1', mode: 'JD', status: 'IN_PROGRESS', turnsAsked: 3, createdAt: '2026-11-30T00:00:00.000Z' });
    expect(toSession(create(SessionSummarySchema, { cvId: 'cv1' })).mode).toBe('PERSONALIZED');
    expect(toSession(create(SessionSummarySchema, {})).mode).toBe('TOPIC');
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
    expect(report.skills[0]).toMatchObject({ skillId: 'go', score: 0.7, covered: ['a'], missing: ['b'], toReview: ['c'] });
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
    expect(job).toMatchObject({ id: 'j', status: 'DONE', progress: 0.5 });
    expect(toBuildJob(create(GetBuildJobResponseSchema, { status: BuildJobStatus.RUNNING })).progress).toBe(0);
  });
});

import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { CvFileFormat, CvService } from '../../gen/cv/cv_service_pb';
import type { CvApi } from '../ports';
import type { CvProfile, CvSuggestion } from '../types';
import { call, toApiError } from './errors';
import { toCvSuggestion } from './interviewMappers';
import { pageRequest, timestampToIso } from './mappers';

function detectFormat(file: File): CvFileFormat {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return CvFileFormat.PDF;
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return CvFileFormat.DOCX;
  return CvFileFormat.TEXT;
}

/** CV & JD: `cv.CvService` over gRPC-web. */
export function createGrpcCv(transport: Transport): CvApi {
  const client: Client<typeof CvService> = createClient(CvService, transport);

  let latestCvId = '';
  let latestJdId = '';

  async function resolveLatestCvId(signal?: AbortSignal): Promise<string> {
    if (latestCvId) return latestCvId;
    const res = await client.listCvs({ page: pageRequest(1, '') }, { signal });
    const first = res.cvs[0];
    if (!first) return '';
    latestCvId = first.cvId;
    return latestCvId;
  }

  return {
    uploadCv: (input, opts) =>
      call(async () => {
        const signal = opts?.signal;
        const req =
          'text' in input
            ? { format: CvFileFormat.TEXT, rawText: input.text, label: 'pasted-cv' }
            : {
                format: detectFormat(input.file),
                fileContent: new Uint8Array(await input.file.arrayBuffer()),
                label: input.file.name,
              };
        const res = await client.uploadCv(req, { signal });
        latestCvId = res.cvId;
        return {
          id: res.cvId,
          skills: res.extractedSkills.map((s) => ({ skillId: s.skillId, level: 'STRONG' as const })),
          gaps: [],
          updatedAt: timestampToIso(res.createdAt),
        } satisfies CvProfile;
      }),

    createJd: (text, opts) =>
      call(async () => {
        const title = text.split('\n')[0]?.trim().slice(0, 80) || 'Job Description';
        const res = await client.createJd({ title, rawText: text }, { signal: opts?.signal });
        latestJdId = res.jdId;
        return { jdId: res.jdId };
      }),

    getProfile: (opts) =>
      call(async () => {
        const signal = opts?.signal;
        const cvId = await resolveLatestCvId(signal);
        if (!cvId) return null;
        const res = await client.getProfile({ cvId, jdId: latestJdId }, { signal });
        const profile = res.profile;
        if (!profile) return null;
        const gapSet = new Set(profile.gapSkillIds);
        const skills: CvProfile['skills'] = [
          ...profile.cvSkillIds.map((skillId) => ({
            skillId,
            level: (gapSet.has(skillId) ? 'PARTIAL' : 'STRONG') as 'STRONG' | 'PARTIAL' | 'GAP',
          })),
          ...profile.gapSkillIds
            .filter((s) => !profile.cvSkillIds.includes(s))
            .map((skillId) => ({ skillId, level: 'GAP' as const })),
        ];
        return {
          id: cvId,
          skills,
          gaps: [...profile.gapSkillIds],
          updatedAt: new Date().toISOString(),
        };
      }),

    async *suggestImprovements(input, opts): AsyncIterable<CvSuggestion> {
      try {
        const signal = opts?.signal;
        const cvId = await resolveLatestCvId(signal);
        const jdId = input.jdId || latestJdId;
        for await (const msg of client.suggestImprovements({ cvId, jdId }, { signal })) {
          if (msg.suggestion) {
            yield toCvSuggestion(msg.suggestion);
          }
        }
      } catch (err) {
        throw toApiError(err);
      }
    },
  };
}

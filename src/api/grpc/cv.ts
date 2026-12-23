import { Code, ConnectError, createClient, type Client, type Transport } from '@connectrpc/connect';
import { CvFileFormat, CvService } from '../../gen/cv/cv_service_pb';
import { ApiError } from '../errors';
import type { CvApi } from '../ports';
import type { CvProfile, CvSuggestion } from '../types';
import { call, toApiError } from './errors';
import { toCvSuggestion } from './interviewMappers';
import { nextPageToken, pageRequest, timestampToIso } from './mappers';

export const AUTO_PROFILE_LABEL = 'auto-profile';
export const TOPIC_JD_PREFIX = 'Topic: ';
const LIST_PAGE_SIZE = 20;
const MISSING_JD_MESSAGE = 'Vui lòng dán mô tả công việc (JD) trước khi phân tích.';

function mapUploadCvError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const connectErr = ConnectError.from(err);
  switch (connectErr.code) {
    case Code.InvalidArgument:
    case Code.FailedPrecondition:
    case Code.OutOfRange:
      return new ApiError(
        'INVALID_ARGUMENT',
        'Không thể đọc tệp CV. Hãy kiểm tra định dạng (.pdf, .docx, .txt, .md), dung lượng (tối đa 5 MB cho PDF/DOCX hoặc 100 KB cho tệp văn bản) và đảm bảo tệp không bị hỏng hoặc trống.',
      );
    case Code.Unauthenticated:
      return new ApiError(
        'UNAUTHENTICATED',
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi tải CV lên.',
      );
    case Code.PermissionDenied:
      return new ApiError('PERMISSION_DENIED', 'Bạn không có quyền tải CV lên.');
    default:
      return new ApiError(
        'UNAVAILABLE',
        'Không thể tải CV lên lúc này do lỗi tạm thời. Vui lòng thử lại sau ít phút.',
      );
  }
}

function detectFormat(file: File): CvFileFormat {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return CvFileFormat.PDF;
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return CvFileFormat.DOCX;
  return CvFileFormat.TEXT;
}

/** CV & JD: `cv.CvService` over gRPC-web. */
export function createGrpcCv(transport: Transport): CvApi {
  const client: Client<typeof CvService> = createClient(CvService, transport);

  // No caching here: this client outlives a logout, so a cached CV would leak to the next user.
  async function resolveLatestCv(signal?: AbortSignal): Promise<CvProfile | null> {
    let cursor = '';
    for (;;) {
      const res = await client.listCvs({ page: pageRequest(LIST_PAGE_SIZE, cursor) }, { signal });
      const match = res.cvs.find((cv) => cv.label !== AUTO_PROFILE_LABEL);
      if (match) {
        return {
          id: match.cvId,
          skills: (match.extractedSkills ?? []).map((s) => ({
            skillId: s.skillId,
            level: 'STRONG' as const,
          })),
          gaps: [],
          updatedAt: timestampToIso(match.createdAt),
        };
      }
      const next = nextPageToken(res.page);
      if (!next) return null;
      cursor = next;
    }
  }

  async function resolveLatestJdId(signal?: AbortSignal): Promise<string> {
    let cursor = '';
    for (;;) {
      const res = await client.listJds({ page: pageRequest(LIST_PAGE_SIZE, cursor) }, { signal });
      const match = res.jds.find((jd) => !jd.title.startsWith(TOPIC_JD_PREFIX));
      if (match) {
        return match.jdId;
      }
      const next = nextPageToken(res.page);
      if (!next) return '';
      cursor = next;
    }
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
        let res;
        try {
          res = await client.uploadCv(req, { signal });
        } catch (err) {
          throw mapUploadCvError(err);
        }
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
        return { jdId: res.jdId };
      }),

    getProfile: (opts) =>
      call(async () => {
        const signal = opts?.signal;
        const cv = await resolveLatestCv(signal);
        if (!cv) return null;
        const jdId = opts?.jdId || (await resolveLatestJdId(signal));
        if (!jdId) return cv;
        const res = await client.getProfile({ cvId: cv.id, jdId }, { signal });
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
          id: cv.id,
          skills,
          gaps: [...profile.gapSkillIds],
          updatedAt: new Date().toISOString(),
        };
      }),

    async *suggestImprovements(input, opts): AsyncIterable<CvSuggestion> {
      try {
        const signal = opts?.signal;
        const cv = await resolveLatestCv(signal);
        const cvId = cv?.id ?? '';
        const jdId = input.jdId || (await resolveLatestJdId(signal));
        if (!jdId) {
          throw new ApiError('INVALID_ARGUMENT', MISSING_JD_MESSAGE);
        }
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

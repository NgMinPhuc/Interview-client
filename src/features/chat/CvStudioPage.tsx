import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { CvProfile, CvSuggestion } from '../../api/types';
import { useAuth } from '../../auth';
import { AsciiSpinner, Badge, Button, EmptyState, ErrorBox, TextArea } from '../../ui';
import { CandidateLayout } from './CandidateLayout';
import { cleanSourcePassage, formatRedactedTokens, stripBasicMarkdown } from './cvDisplay';
import { isBinaryCvFile, validateCvFile, validateCvTextLength } from './cvValidation';
import { OnboardingGuide, type OnboardingStep } from './OnboardingGuide';

const SAMPLE_JD = `Senior Backend Engineer (Go / PostgreSQL)
- Design and maintain low-latency gRPC and REST microservices in Go.
- Optimize PostgreSQL schemas, indexes, and query execution plans.
- Build resilient distributed systems with Kafka/SQS, Redis caching, and OpenTelemetry.`;

const CV_GUIDE_STEPS: OnboardingStep[] = [
  {
    title: 'Bước 1: Tải tệp CV hoặc dán nội dung',
    description: 'Hỗ trợ tệp .pdf, .docx (tối đa 5 MB) hoặc .txt, .md (tối đa 50.000 ký tự), hoặc dán trực tiếp nội dung CV vào ô bên trái.',
  },
  {
    title: 'Bước 2: Dán JD mục tiêu (hoặc dùng JD mẫu)',
    description: 'Thêm mô tả công việc ở cột bên phải để hệ thống đối chiếu kỹ năng sát vai trò ứng tuyển.',
  },
  {
    title: 'Bước 3: Xem ma trận kỹ năng & gợi ý viết lại',
    description: 'Mọi gợi ý viết lại đều bám sát kinh nghiệm thật trong CV và kèm trích dẫn nguồn.',
  },
];

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

type SkillLevel = CvProfile['skills'][number]['level'];

const SKILL_CARD_STYLE: Record<SkillLevel, string> = {
  STRONG: 'border-green/50 bg-green/10 text-fg',
  PARTIAL: 'border-warn/50 bg-warn/10 text-fg',
  GAP: 'border-danger/50 bg-danger/10 text-fg',
};

const SKILL_BADGE_TONE: Record<SkillLevel, 'accent' | 'warn' | 'danger'> = {
  STRONG: 'accent',
  PARTIAL: 'warn',
  GAP: 'danger',
};

const SNIPPET_PREVIEW_CHARS = 240;

function SourceSnippet({ snippet }: { snippet: string }) {
  const [expanded, setExpanded] = useState(false);
  const cleaned = cleanSourcePassage(snippet);
  const isLong = cleaned.length > SNIPPET_PREVIEW_CHARS || cleaned.split('\n').length > 4;

  return (
    <div className="mt-1.5 space-y-1.5">
      <p
        className={`m-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-sans text-xs text-fg/90 ${
          !expanded && isLong ? 'line-clamp-4' : ''
        }`}
      >
        {cleaned}
      </p>
      {isLong ? (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="cursor-pointer border-0 bg-transparent p-0 font-sans text-[11px] font-medium text-accent hover:underline"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}

function SuggestionDiffCard({ suggestion }: { suggestion: CvSuggestion }) {
  const [copied, setCopied] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const isStudyCard =
    suggestion.kind === 'STUDY_RECOMMENDATION' || !suggestion.rewritten.trim();
  const displayOriginal = stripBasicMarkdown(formatRedactedTokens(suggestion.original));
  const displayRewritten = stripBasicMarkdown(formatRedactedTokens(suggestion.rewritten));
  const displayRationale = suggestion.rationale
    ? stripBasicMarkdown(formatRedactedTokens(suggestion.rationale))
    : '';

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(displayRewritten);
    if (!ok || !mountedRef.current) return;
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <article className="px-card min-w-0 space-y-4 p-5">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-border pb-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h3 className="m-0 break-words [overflow-wrap:anywhere] font-sans text-sm font-semibold text-fg">
            {isStudyCard ? (suggestion.skillId || suggestion.section) : suggestion.section}
          </h3>
          {!isStudyCard && suggestion.skillId ? (
            <Badge tone="neutral">{suggestion.skillId}</Badge>
          ) : null}
          {isStudyCard ? (
            <Badge tone="warn">Study recommendation</Badge>
          ) : (
            <Badge tone={suggestion.verdict === 'PASS' ? 'accent' : 'warn'}>
              {suggestion.verdict}
            </Badge>
          )}
        </div>
        {!isStudyCard ? (
          <Button
            type="button"
            variant="ghost"
            className="px-2.5 py-1 text-xs"
            onClick={() => void handleCopy()}
          >
            {copied ? 'Copied' : 'Copy rewrite'}
          </Button>
        ) : null}
      </header>

      {displayRationale ? (
        <p className="m-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-sans text-xs leading-relaxed text-fg/90">
          {displayRationale}
        </p>
      ) : null}

      {isStudyCard ? (
        displayOriginal.trim() ? (
          <div className="min-w-0 border-2 border-border bg-bg p-3.5">
            <p className="m-0 font-sans text-[11px] font-semibold uppercase tracking-wider text-muted">
              Related CV excerpt
            </p>
            <p className="m-0 mt-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-sans text-xs leading-relaxed text-fg/85">
              {displayOriginal}
            </p>
          </div>
        ) : null
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <div className="min-w-0 border-2 border-danger/40 bg-danger/10 p-3.5">
            <p className="m-0 font-sans text-[11px] font-semibold uppercase tracking-wider text-danger">
              Original (Before)
            </p>
            <p className="m-0 mt-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-sans text-xs leading-relaxed text-fg/85">
              {displayOriginal}
            </p>
          </div>

          <div className="min-w-0 border-2 border-green/40 bg-green/10 p-3.5">
            <p className="m-0 font-sans text-[11px] font-semibold uppercase tracking-wider text-green">
              Suggested Rewrite (After)
            </p>
            <p className="m-0 mt-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-sans text-xs leading-relaxed text-fg">
              {displayRewritten}
            </p>
          </div>
        </div>
      )}

      {suggestion.sources.length > 0 ? (
        <div className="min-w-0 border-t-2 border-border pt-3">
          <button
            type="button"
            aria-expanded={sourcesOpen}
            onClick={() => setSourcesOpen((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 font-sans text-xs font-medium text-muted hover:text-fg"
          >
            <span>{sourcesOpen ? 'Hide' : 'Show'} sources ({suggestion.sources.length})</span>
          </button>

          {sourcesOpen ? (
            <ul className="m-0 mt-2.5 flex list-none flex-col gap-2 p-0">
              {suggestion.sources.map((src, idx) => (
                <li
                  key={`${src.chunkId}-${idx}`}
                  className="min-w-0 border-2 border-border bg-bg p-3 text-xs"
                >
                  <p className="m-0 flex flex-wrap items-center gap-1.5 break-words [overflow-wrap:anywhere]">
                    <span className="font-semibold text-accent">{src.title}</span>
                    <span aria-hidden="true" className="text-muted">
                      /
                    </span>
                    <span className="font-mono text-[11px] text-muted">{src.headingPath}</span>
                  </p>
                  {src.snippet ? <SourceSnippet snippet={src.snippet} /> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function CvStudioPage() {
  const api = useApi();
  const { user, status: authStatus } = useAuth();
  const queryClient = useQueryClient();
  const fileInputId = useId();

  const profileQueryKey = ['cv', 'profile', user?.id] as const;

  const {
    data: profile = null,
    isLoading: loadingProfile,
    error: profileQueryError,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: profileQueryKey,
    queryFn: ({ signal }) => api.cv.getProfile({ signal }),
    enabled: authStatus === 'authenticated' && Boolean(user?.id),
  });

  const [cvText, setCvText] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [jdText, setJdText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingCv, setDeletingCv] = useState(false);
  const [deleteCvError, setDeleteCvError] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<CvSuggestion[]>([]);
  const [hasRequestedSuggestions, setHasRequestedSuggestions] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  const suggestAbortRef = useRef<AbortController | null>(null);
  const suggestSeqRef = useRef(0);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileReadSeqRef = useRef(0);

  const cancelPendingSuggestions = () => {
    suggestSeqRef.current += 1;
    if (suggestAbortRef.current) {
      suggestAbortRef.current.abort();
      suggestAbortRef.current = null;
    }
    setStreaming(false);
  };

  useEffect(() => {
    return () => {
      suggestSeqRef.current += 1;
      suggestAbortRef.current?.abort();
      uploadAbortRef.current?.abort();
      fileReadSeqRef.current += 1;
    };
  }, []);

  // A reload loses the page state, not the saved run: show it again unless a newer run took over.
  const savedCvId = profile?.id;
  const savedJdId = profile?.activeJd?.id;
  useEffect(() => {
    if (!savedCvId || !savedJdId) return;
    const seq = suggestSeqRef.current;
    const controller = new AbortController();
    api.cv
      .listSuggestions({ cvId: savedCvId, jdId: savedJdId }, { signal: controller.signal })
      .then((saved) => {
        if (controller.signal.aborted || suggestSeqRef.current !== seq) return;
        if (saved.length > 0) setSuggestions(saved);
      })
      .catch(() => {
        // Non-fatal: the user can still ask for new suggestions.
      });
    return () => controller.abort();
  }, [api, savedCvId, savedJdId]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const readSeq = ++fileReadSeqRef.current;
    cancelPendingSuggestions();
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setCvFile(null);
      return;
    }

    const validationError = validateCvFile(file);
    if (validationError) {
      setCvFile(null);
      setUploadError(validationError);
      e.target.value = '';
      return;
    }

    setUploadError(null);
    if (!isBinaryCvFile(file) && typeof file.text === 'function') {
      try {
        const text = await file.text();
        if (fileReadSeqRef.current !== readSeq) return;
        const lengthError = validateCvTextLength(text);
        if (lengthError) {
          setCvFile(null);
          setUploadError(lengthError);
          e.target.value = '';
          return;
        }
        setCvFile(file);
        if (text) {
          setCvText(text);
        }
      } catch {
        setCvFile(file);
      }
    } else if (isBinaryCvFile(file)) {
      setCvFile(file);
      setCvText('');
    } else {
      setCvFile(file);
    }
  };

  const handleUploadCv = async (e: FormEvent) => {
    e.preventDefault();
    if (cvFile && !isBinaryCvFile(cvFile) && typeof cvFile.text === 'function') {
      try {
        const fileText = await cvFile.text();
        const lengthError = validateCvTextLength(fileText);
        if (lengthError) {
          setUploadError(lengthError);
          return;
        }
      } catch {
        // Fall through to upload.
      }
    } else if (!cvFile) {
      const lengthError = validateCvTextLength(cvText);
      if (lengthError) {
        setUploadError(lengthError);
        return;
      }
    }

    uploadAbortRef.current?.abort();
    cancelPendingSuggestions();
    const controller = new AbortController();
    uploadAbortRef.current = controller;

    setUploading(true);
    setUploadError(null);
    setDeleteCvError(null);
    try {
      const payload = cvFile ? { file: cvFile } : { text: cvText };
      const updated = await api.cv.uploadCv(payload, { signal: controller.signal });
      if (!controller.signal.aborted) {
        // Suggestions belong to the previous CV; a failed upload keeps them.
        setSuggestions([]);
        setHasRequestedSuggestions(false);
        setSuggestError(null);
        queryClient.setQueryData(profileQueryKey, updated);
        setCvText('');
        setCvFile(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        try {
          const refreshed = await api.cv.getProfile({
            jdId: profile?.activeJd?.id,
            jdTitle: profile?.activeJd?.title,
            signal: controller.signal,
          });
          if (!controller.signal.aborted && refreshed) {
            queryClient.setQueryData(profileQueryKey, refreshed);
          }
        } catch {
          // Non-fatal: the newly uploaded CV profile is already shown.
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setUploadError(describeError(err));
      }
    } finally {
      if (!controller.signal.aborted) {
        setUploading(false);
      }
    }
  };

  const handleDeleteAllCvs = async () => {
    uploadAbortRef.current?.abort();
    cancelPendingSuggestions();
    setDeletingCv(true);
    setDeleteCvError(null);
    try {
      const result = await api.cv.deleteAllCvs();
      setSuggestions([]);
      setHasRequestedSuggestions(false);
      setSuggestError(null);
      if (result.failedIds.length > 0) {
        const prefix =
          result.deletedCount > 0
            ? `Deleted ${result.deletedCount} CV(s), but failed to delete ${result.failedIds.length} CV(s).`
            : `Failed to delete ${result.failedIds.length} CV(s).`;
        setDeleteCvError(result.errorMessage ? `${prefix} ${result.errorMessage}` : prefix);
        setDeleteDialogOpen(false);
        void refetchProfile();
        return;
      }
      queryClient.setQueryData(profileQueryKey, null);
      setCvText('');
      setCvFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setDeleteDialogOpen(false);
    } catch (err) {
      setDeleteCvError(describeError(err));
      setDeleteDialogOpen(false);
    } finally {
      setDeletingCv(false);
    }
  };

  const handleSuggest = async () => {
    const trimmedJd = jdText.trim();
    const savedJd = profile?.activeJd;
    const hasSavedCv = Boolean(profile?.id);
    const hasJd = Boolean(trimmedJd || savedJd);
    if (!hasSavedCv && !hasJd) {
      setSuggestError(
        'Bạn chưa lưu CV và chưa có mô tả công việc (JD). Hãy tải hoặc dán CV rồi bấm Save CV, sau đó dán JD trước khi yêu cầu gợi ý.',
      );
      return;
    }
    if (!hasSavedCv) {
      setSuggestError(
        'Bạn chưa lưu CV. Hãy tải tệp hoặc dán nội dung CV rồi bấm Save CV trước khi yêu cầu gợi ý.',
      );
      return;
    }
    if (!hasJd) {
      setSuggestError(
        'Bạn chưa có mô tả công việc (JD). Hãy dán JD (hoặc bấm Dùng JD mẫu) trước khi yêu cầu gợi ý.',
      );
      return;
    }

    const seq = ++suggestSeqRef.current;
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    const isStale = () => controller.signal.aborted || suggestSeqRef.current !== seq;

    setSuggestions([]);
    setHasRequestedSuggestions(false);
    setSuggestError(null);
    setStreaming(true);

    try {
      let jdId: string | undefined = savedJd?.id;
      let jdTitle: string | undefined = savedJd?.title;
      if (trimmedJd) {
        const created = await api.cv.createJd(trimmedJd, { signal: controller.signal });
        if (isStale()) return;
        jdId = created.jdId;
        jdTitle = created.title;
      }

      for await (const item of api.cv.suggestImprovements({ jdId }, { signal: controller.signal })) {
        if (isStale()) break;
        setSuggestions((prev) => [...prev, item]);
      }

      if (!isStale()) {
        setHasRequestedSuggestions(true);
      }

      if (jdId && !isStale()) {
        try {
          const updatedProfile = await api.cv.getProfile({ jdId, jdTitle, signal: controller.signal });
          if (!isStale()) {
            queryClient.setQueryData(profileQueryKey, updatedProfile);
          }
        } catch {
          // Non-fatal: suggestions already streamed.
        }
      }
    } catch (err) {
      if (!isStale()) {
        setSuggestError(describeError(err));
      }
    } finally {
      if (!isStale()) {
        setStreaming(false);
      }
    }
  };

  const profileError = profileQueryError ? describeError(profileQueryError) : null;
  const strongCount = profile?.skills.filter((s) => s.level === 'STRONG').length ?? 0;
  const gapCount = profile?.gaps.length ?? 0;
  const cvFormId = 'cv-studio-form';
  const hasCvInput = Boolean(cvFile || cvText.trim());
  const hasJdInput = Boolean(jdText.trim());
  const savedJd = profile?.activeJd ?? null;

  return (
    <CandidateLayout>
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 pb-24 sm:px-6 lg:py-8">
          <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
            <div className="space-y-1">
              <p className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-accent">
                CV Studio
              </p>
              <h1 className="m-0 font-sans text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                CV Review Studio
              </h1>
              <p className="m-0 font-sans text-sm text-muted">
                Tải CV và dán JD song song để phân tích khoảng trống kỹ năng và gợi ý viết lại không bịa đặt.
              </p>
            </div>

            {profile ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{strongCount} strong</Badge>
                <Badge tone={gapCount > 0 ? 'warn' : 'neutral'}>{gapCount} gaps</Badge>
                <Button
                  type="button"
                  variant="danger"
                  className="px-3 py-1 text-xs"
                  onClick={() => {
                    setDeleteCvError(null);
                    setDeleteDialogOpen(true);
                  }}
                >
                  Delete CV
                </Button>
              </div>
            ) : null}
          </header>

          {deleteCvError ? <ErrorBox message={deleteCvError} /> : null}

          <OnboardingGuide
            scope="cv"
            heading="Hướng dẫn CV Studio"
            steps={CV_GUIDE_STEPS}
          />

          {/* 3-step workflow strip for empty state */}
          {!profile ? (
            <ol
              aria-label="Quy trình tối ưu CV"
              className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-3"
            >
              {[
                { n: '1', title: 'Tải tệp hoặc dán CV', desc: 'Nhập nội dung CV hiện tại của bạn.' },
                { n: '2', title: 'Dán JD mục tiêu', desc: 'Tự dán JD hoặc bấm Dùng JD mẫu.' },
                { n: '3', title: 'Phân tích & chỉnh sửa', desc: 'Nhận ma trận kỹ năng và gợi ý viết lại.' },
              ].map((step) => (
                <li key={step.n} className="cand-card flex items-start gap-3 p-4">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent">
                    {step.n}
                  </span>
                  <div className="space-y-0.5">
                    <p className="m-0 text-xs font-semibold text-fg">{step.title}</p>
                    <p className="m-0 text-[11px] text-muted">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}

          {/* 2-column parallel CV & JD input form */}
          <form id={cvFormId} onSubmit={handleUploadCv} className="space-y-4">
            {uploadError ? <ErrorBox message={uploadError} /> : null}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Step 1: CV */}
              <div className="cand-card min-w-0 space-y-4 p-5">
                <div className="space-y-0.5 border-b border-border pb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                    Bước 1
                  </span>
                  <h2 className="m-0 font-sans text-base font-semibold text-fg">
                    CV của bạn
                  </h2>
                  <p className="m-0 font-sans text-xs text-muted">
                    Tải tệp .pdf / .docx (tối đa 5 MB) hoặc .txt / .md (tối đa 50.000 ký tự), hoặc dán trực tiếp nội dung CV.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor={fileInputId}
                    className="font-sans text-xs font-semibold text-muted"
                  >
                    CV file (.pdf, .docx, .txt, .md)
                  </label>
                  <input
                    ref={fileInputRef}
                    id={fileInputId}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.text"
                    onChange={handleFileChange}
                    className="font-sans text-xs text-fg file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-border file:bg-elevated file:px-3 file:py-1.5 file:font-sans file:text-xs file:font-medium file:text-fg hover:file:border-border-strong"
                  />
                  {cvFile ? (
                    <span className="font-mono text-xs text-muted">Selected: {cvFile.name}</span>
                  ) : null}
                </div>

                <TextArea
                  label={profile ? 'Update CV' : 'Upload CV'}
                  value={cvText}
                  onChange={(e) => {
                    cancelPendingSuggestions();
                    setCvText(e.target.value);
                    if (cvFile) setCvFile(null);
                  }}
                  rows={6}
                  placeholder="Paste your CV text here..."
                />
              </div>

              {/* Step 2: JD */}
              <div className="cand-card flex min-w-0 flex-col justify-between space-y-4 p-5">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                    <div className="space-y-0.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                        Bước 2
                      </span>
                      <h2 className="m-0 font-sans text-base font-semibold text-fg">
                        Mô tả công việc (JD)
                      </h2>
                      <p className="m-0 font-sans text-xs text-muted">
                        Dán JD mục tiêu để gợi ý viết lại sát yêu cầu tuyển dụng.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      className="shrink-0 px-2.5 py-1 text-xs"
                      onClick={() => {
                        cancelPendingSuggestions();
                        setJdText(SAMPLE_JD);
                        setSuggestError(null);
                      }}
                    >
                      Dùng JD mẫu
                    </Button>
                  </div>

                  {savedJd && !hasJdInput ? (
                    <div
                      role="status"
                      className="flex flex-wrap items-center justify-between gap-2 border-2 border-accent/40 bg-accent/10 px-3 py-2 text-xs text-fg"
                    >
                      <span>
                        Using saved JD: <strong className="font-semibold">{savedJd.title}</strong>
                      </span>
                      <span className="text-[11px] text-muted">
                        Paste a new JD below to replace it.
                      </span>
                    </div>
                  ) : null}

                  <TextArea
                    label={
                      savedJd && !hasJdInput
                        ? 'Target Job Description (optional — paste to replace saved JD)'
                        : 'Target Job Description (required for suggestions)'
                    }
                    value={jdText}
                    onChange={(e) => {
                      cancelPendingSuggestions();
                      setJdText(e.target.value);
                      if (suggestError) setSuggestError(null);
                    }}
                    rows={8}
                    placeholder="Paste a target job description to analyze gaps and generate rewrite suggestions..."
                  />
                </div>

                <p className="m-0 text-[11px] text-muted">
                  Minh bạch dữ liệu: hệ thống chỉ dùng nội dung bạn cung cấp để phân tích và không bịa thêm kinh nghiệm.
                </p>
              </div>
            </div>
          </form>

          <section
            aria-label="CV Review Studio workspace"
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            {/* Left pane: Skill Matrix + Missing Gaps */}
            <div className="min-w-0 space-y-6 lg:col-span-5">

              {/* Extracted Skill Matrix */}
              <section aria-label="Skill Matrix" className="px-card space-y-4 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="m-0 font-sans text-base font-semibold text-fg">Skill Matrix</h2>
                  {profile ? (
                    <span className="font-mono text-xs text-muted">
                      {profile.skills.length} detected
                    </span>
                  ) : null}
                </div>

                {loadingProfile ? (
                  <div className="py-6 text-center">
                    <AsciiSpinner label="Loading CV profile" />
                  </div>
                ) : profileError ? (
                  <ErrorBox message={profileError} onRetry={() => void refetchProfile()} />
                ) : profile ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {profile.skills.map((s) => (
                      <div
                        key={s.skillId}
                        className={`flex min-w-0 flex-wrap items-start justify-between gap-2 border-2 px-3 py-2.5 ${SKILL_CARD_STYLE[s.level]}`}
                      >
                        <span className="min-w-0 break-words font-mono text-xs font-medium text-fg">
                          {s.skillId}
                        </span>
                        <Badge tone={SKILL_BADGE_TONE[s.level]}>{s.level}</Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title="No CV uploaded"
                    hint="Upload or paste your CV above to generate your skill matrix."
                  />
                )}
              </section>

              {/* Missing Gaps Checklist */}
              {profile && profile.gaps.length > 0 ? (
                <section aria-label="Missing gaps checklist" className="px-card space-y-3 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="m-0 font-sans text-base font-semibold text-fg">Missing Gaps</h2>
                    <Badge tone="warn">{profile.gaps.length} to address</Badge>
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {profile.gaps.map((gap) => (
                      <li
                        key={gap}
                        className="flex items-center gap-2.5 border-2 border-border bg-bg px-3 py-2 text-xs text-fg"
                      >
                        <span
                          aria-hidden="true"
                          className="inline-block h-2 w-2 shrink-0 bg-warn"
                        />
                        <span className="min-w-0 break-words font-mono text-xs">{gap}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>

            {/* Right pane: Side-by-Side Diff Review Board */}
            <section
              aria-label="Side-by-side diff review board"
              className="min-w-0 space-y-4 lg:col-span-7"
            >
              <div className="px-card flex flex-wrap items-center justify-between gap-3 p-5">
                <div className="space-y-0.5">
                  <h2 className="m-0 font-sans text-base font-semibold text-fg">
                    Diff Review Board
                  </h2>
                  <p className="m-0 font-sans text-xs text-muted">
                    Stream RAG-grounded bullet rewrites comparing your original text against suggested improvements.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  loading={streaming}
                  onClick={() => void handleSuggest()}
                  className="text-xs"
                >
                  Suggest improvements
                </Button>
              </div>

              {suggestError ? (
                <ErrorBox message={suggestError} onRetry={() => void handleSuggest()} />
              ) : null}

              <div aria-live="polite" className="space-y-4">
                {suggestions.length > 0 ? (
                  suggestions.map((sug, idx) => (
                    <SuggestionDiffCard key={`${sug.section}-${idx}`} suggestion={sug} />
                  ))
                ) : streaming ? (
                  <div className="px-card py-12 text-center">
                    <AsciiSpinner label="Generating rewrite suggestions" />
                  </div>
                ) : hasRequestedSuggestions && !suggestError ? (
                  <div className="px-card p-8">
                    <EmptyState
                      title="Chưa có gợi ý nào cho mô tả công việc này"
                      hint="Có thể mô tả công việc chưa nêu kỹ năng nào có trong ngân hàng câu hỏi, hoặc CV chưa có đoạn nào phù hợp để viết lại. Hãy dán mô tả công việc nêu rõ các công nghệ cụ thể (ví dụ: Go, PostgreSQL, React) rồi thử lại."
                    />
                  </div>
                ) : (
                  <div className="px-card p-8">
                    <EmptyState
                      title="Ready for review"
                      hint="Click 'Suggest improvements' to stream side-by-side CV bullet rewrites with knowledge-base citations."
                    />
                  </div>
                )}
              </div>
            </section>
          </section>
        </div>
        {/* Sticky bottom readiness & action bar */}
        <div className="sticky bottom-0 z-10 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-muted">Trạng thái:</span>
              <Badge tone={hasCvInput || profile ? 'accent' : 'neutral'}>
                CV: {hasCvInput ? 'Sẵn sàng' : profile ? 'Đã lưu' : 'Chưa nhập'}
              </Badge>
              <Badge tone={hasJdInput || savedJd ? 'accent' : 'neutral'}>
                JD:{' '}
                {hasJdInput
                  ? 'Ready'
                  : savedJd
                    ? `Using saved (${savedJd.title})`
                    : 'Required for suggestions'}
              </Badge>
            </div>
            <Button
              type="submit"
              form={cvFormId}
              variant="primary"
              loading={uploading}
              className="px-4 py-2 text-xs"
            >
              Save CV
            </Button>
          </div>
        </div>
        {deleteDialogOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4 backdrop-blur-xs"
            role="presentation"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-cv-dialog-title"
              className="px-card w-full max-w-md space-y-4 border-danger/60 p-6"
            >
              <div className="space-y-1.5">
                <h2
                  id="delete-cv-dialog-title"
                  className="m-0 font-sans text-base font-semibold text-danger"
                >
                  Delete all stored CVs?
                </h2>
                <p className="m-0 font-sans text-xs leading-relaxed text-fg/90">
                  This permanently removes all of your uploaded CVs, extracted skills, and CV suggestions. Your finished interview reports will stay.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={deletingCv}
                  onClick={() => setDeleteDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  loading={deletingCv}
                  onClick={() => void handleDeleteAllCvs()}
                >
                  Delete CV
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </CandidateLayout>
  );
}

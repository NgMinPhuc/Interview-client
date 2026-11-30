import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { CvSuggestion } from '../../api/types';
import { useAuth } from '../../auth';
import { AsciiSpinner, Badge, Button, EmptyState, ErrorBox, TextArea } from '../../ui';

interface CvPanelProps {
  jdId?: string;
  profileRefreshKey?: number;
  onClose?: () => void;
}

export function CvPanel({ jdId, profileRefreshKey = 0, onClose }: CvPanelProps) {
  const api = useApi();
  const { user, status: authStatus } = useAuth();
  const queryClient = useQueryClient();

  const profileQueryKey = ['cv', 'profile', user?.id, profileRefreshKey] as const;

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
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<CvSuggestion[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      uploadAbortRef.current?.abort();
    };
  }, []);

  const handleUploadCv = async (e: FormEvent) => {
    e.preventDefault();
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;

    setUploading(true);
    setUploadError(null);
    try {
      const updated = await api.cv.uploadCv({ text: cvText }, { signal: controller.signal });
      if (!controller.signal.aborted) {
        queryClient.setQueryData(profileQueryKey, updated);
        setCvText('');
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

  const profileError = profileQueryError ? describeError(profileQueryError) : null;

  const handleSuggest = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSuggestions([]);
    setSuggestError(null);
    setStreaming(true);

    try {
      for await (const item of api.cv.suggestImprovements({ jdId }, { signal: controller.signal })) {
        if (controller.signal.aborted) break;
        setSuggestions((prev) => [...prev, item]);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setSuggestError(describeError(err));
      }
    } finally {
      if (!controller.signal.aborted) {
        setStreaming(false);
      }
    }
  };

  return (
    <section
      aria-label="CV profile and suggestions"
      className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-border pb-4">
        <div className="space-y-1">
          <h2 className="m-0 font-display text-2xl font-bold tracking-tight text-fg">CV Advisor</h2>
          <p className="m-0 font-sans text-sm text-muted">
            Analyze detected skills, track gaps, and stream RAG-backed bullet improvements.
          </p>
        </div>
        {onClose ? (
          <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={onClose}>
            Close
          </Button>
        ) : null}
      </header>

      {/* Detected skills & gaps */}
      <div className="px-card space-y-4 p-5">
        <p className="m-0 font-pixel text-[11px] uppercase tracking-widest text-muted">
          Detected Skills
        </p>

        {loadingProfile ? (
          <div className="py-4 text-center">
            <AsciiSpinner label="Loading CV profile" />
          </div>
        ) : profileError ? (
          <ErrorBox message={profileError} onRetry={() => void refetchProfile()} />
        ) : profile ? (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              {profile.skills.map((s) => (
                <Badge
                  key={s.skillId}
                  tone={s.level === 'STRONG' ? 'accent' : s.level === 'PARTIAL' ? 'warn' : 'danger'}
                >
                  {s.skillId}: {s.level}
                </Badge>
              ))}
            </div>
            {profile.gaps.length > 0 ? (
              <p className="m-0 border-2 border-border bg-bg px-3 py-2 font-sans text-xs text-muted">
                <span className="font-pixel text-[10px] uppercase tracking-wider text-warn">
                  Gaps:
                </span>{' '}
                {profile.gaps.join(', ')}
              </p>
            ) : null}
          </div>
        ) : (
          <EmptyState title="No CV uploaded" hint="Paste your CV below to analyze skills." />
        )}
      </div>

      {/* Upload / update CV */}
      <form onSubmit={handleUploadCv} className="px-card space-y-4 p-5">
        {uploadError ? <ErrorBox message={uploadError} /> : null}
        <TextArea
          label={profile ? 'update cv' : 'upload cv'}
          value={cvText}
          onChange={(e) => setCvText(e.target.value)}
          rows={4}
          placeholder="Paste CV text..."
        />
        <div className="flex justify-end">
          <Button type="submit" variant="ghost" loading={uploading} className="text-xs">
            Save CV
          </Button>
        </div>
      </form>

      {/* Streaming improvement suggestions */}
      <div className="px-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="m-0 font-pixel text-[11px] uppercase tracking-widest text-muted">
              Suggestions
            </p>
            <p className="m-0 font-sans text-xs text-muted">
              Review CV bullets against your target role and knowledge base.
            </p>
          </div>
          <Button
            variant="primary"
            loading={streaming}
            onClick={() => void handleSuggest()}
            className="text-xs"
          >
            Suggest improvements
          </Button>
        </div>

        {suggestError ? <ErrorBox message={suggestError} /> : null}

        <div aria-live="polite">
          {suggestions.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {suggestions.map((sug, idx) => (
                <li
                  key={`${sug.section}-${idx}`}
                  className="space-y-2.5 border-2 border-border bg-bg p-4 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-sm font-semibold text-fg">{sug.section}</span>
                    <Badge tone={sug.verdict === 'PASS' ? 'accent' : 'warn'}>{sug.verdict}</Badge>
                  </div>
                  <p className="m-0 font-sans text-muted line-through">{sug.original}</p>
                  <p className="m-0 font-sans text-sm text-fg">{sug.rewritten}</p>
                  {sug.sources.length > 0 ? (
                    <div className="space-y-1 border-t-2 border-border pt-2.5 text-[11px] text-muted">
                      {sug.sources.map((src, srcIdx) => (
                        <div key={`${src.chunkId}-${srcIdx}`}>
                          <span className="font-semibold text-accent">{src.title}</span>{' '}
                          <span aria-hidden="true">/</span>{' '}
                          <span className="font-mono">{src.headingPath}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : !streaming ? (
            <p className="m-0 font-sans text-xs text-muted">
              Run suggestions to review CV bullets against your target role.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

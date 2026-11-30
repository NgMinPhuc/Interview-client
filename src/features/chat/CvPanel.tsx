import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { CvSuggestion } from '../../api/types';
import { useAuth } from '../../auth';
import { AsciiSpinner, Badge, Button, EmptyState, ErrorBox, TerminalWindow, TextArea } from '../../ui';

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
    <aside aria-label="CV profile and suggestions" className="flex w-full flex-col gap-3 lg:w-80 lg:shrink-0">
      <TerminalWindow
        title="cv-advisor"
        as="h2"
        actions={
          onClose ? (
            <Button variant="ghost" className="px-2 py-0.5 text-xs" onClick={onClose}>
              close
            </Button>
          ) : null
        }
      >
        <div className="space-y-4">
          {loadingProfile ? (
            <div className="py-2 text-center">
              <AsciiSpinner label="Loading CV profile" />
            </div>
          ) : profileError ? (
            <ErrorBox message={profileError} onRetry={() => void refetchProfile()} />
          ) : profile ? (
            <div className="space-y-2 text-xs">
              <p className="m-0 font-bold uppercase text-muted">detected skills</p>
              <div className="flex flex-wrap gap-1">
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
                <p className="m-0 text-muted">Gaps: {profile.gaps.join(', ')}</p>
              ) : null}
            </div>
          ) : (
            <EmptyState title="no cv uploaded" hint="Paste your CV below to analyze skills." />
          )}

          <form onSubmit={handleUploadCv} className="space-y-2 border-t border-border pt-3">
            {uploadError ? <ErrorBox message={uploadError} /> : null}
            <TextArea
              label={profile ? 'update cv' : 'upload cv'}
              value={cvText}
              onChange={(e) => setCvText(e.target.value)}
              rows={3}
              placeholder="Paste CV text..."
            />
            <Button type="submit" variant="ghost" loading={uploading} className="w-full text-xs">
              Save CV
            </Button>
          </form>

          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-muted">suggestions</span>
              <Button
                variant="primary"
                loading={streaming}
                onClick={() => void handleSuggest()}
                className="px-2 py-0.5 text-xs"
              >
                Suggest improvements
              </Button>
            </div>

            {suggestError ? <ErrorBox message={suggestError} /> : null}

            <div aria-live="polite">
              {suggestions.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {suggestions.map((sug, idx) => (
                    <li key={`${sug.section}-${idx}`} className="border border-border bg-bg p-2 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-fg">{sug.section}</span>
                        <Badge tone={sug.verdict === 'PASS' ? 'accent' : 'warn'}>{sug.verdict}</Badge>
                      </div>
                      <p className="m-0 text-muted line-through">{sug.original}</p>
                      <p className="m-0 text-fg">{sug.rewritten}</p>
                      {sug.sources.length > 0 ? (
                        <div className="border-t border-border pt-1 text-muted">
                          {sug.sources.map((src, srcIdx) => (
                            <div key={`${src.chunkId}-${srcIdx}`}>
                              <span className="text-accent">{src.title}</span> — {src.headingPath}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : !streaming ? (
                <p className="m-0 text-xs text-muted">Run suggestions to review CV bullets against your target role.</p>
              ) : null}
            </div>
          </div>
        </div>
      </TerminalWindow>
    </aside>
  );
}

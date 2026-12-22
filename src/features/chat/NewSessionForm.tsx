import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { Card, Session, SessionMode } from '../../api/types';
import { Button, ErrorBox, Select, TextArea, TextField } from '../../ui';

interface NewSessionFormProps {
  onStarted: (session: Session, firstCard: Card) => void;
  onJdCreated?: (jdId: string) => void;
  onCvUploaded?: () => void;
}

const MAX_TEXT_CV_FILE_BYTES = 100 * 1024;
const MAX_BINARY_CV_FILE_BYTES = 5 * 1024 * 1024;
const TEXT_CV_EXTENSIONS = ['.txt', '.md', '.text'];
const BINARY_CV_EXTENSIONS = ['.pdf', '.docx'];
const ALLOWED_TEXT_MIME_TYPES = new Set(['', 'text/plain', 'text/markdown', 'text/x-markdown']);
const ALLOWED_BINARY_MIME_TYPES = new Set([
  '',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream',
]);

function isBinaryCvFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  return BINARY_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

function validateCvFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const isBinary = isBinaryCvFile(file);
  const isText = TEXT_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!isBinary && !isText) {
    return 'Unsupported file type. Choose a .pdf, .docx, .txt, .md, or .text file.';
  }
  const mime = file.type.toLowerCase();
  if (isBinary) {
    if (!ALLOWED_BINARY_MIME_TYPES.has(mime)) {
      return 'Unsupported file type. Choose a .pdf, .docx, .txt, .md, or .text file.';
    }
    if (file.size > MAX_BINARY_CV_FILE_BYTES) {
      return 'CV file is too large (max 5 MB for PDF/DOCX).';
    }
    return null;
  }
  if (!ALLOWED_TEXT_MIME_TYPES.has(mime)) {
    return 'Unsupported file type. Choose a .pdf, .docx, .txt, .md, or .text file.';
  }
  if (file.size > MAX_TEXT_CV_FILE_BYTES) {
    return 'CV file is too large (max 100 KB).';
  }
  return null;
}

const MODES: { value: SessionMode; label: string; hint: string }[] = [
  { value: 'TOPIC', label: 'TOPIC', hint: 'Focused skill drill' },
  { value: 'JD', label: 'JD', hint: 'Job description' },
  { value: 'PERSONALIZED', label: 'PERSONALIZED', hint: 'CV + Job description' },
];

const STARTER_TOPICS = [
  'go concurrency',
  'postgres indexing',
  'kubernetes networking',
  'react hooks & rendering',
];

const MAX_TURNS_OPTIONS = [1, 2, 3, 5, 7, 10].map((n) => ({
  value: String(n),
  label: `${n} ${n === 1 ? 'turn' : 'turns'}`,
}));

export function NewSessionForm({ onStarted, onJdCreated, onCvUploaded }: NewSessionFormProps) {
  const api = useApi();
  const fileInputId = useId();
  const [mode, setMode] = useState<SessionMode>('TOPIC');
  const [maxTurns, setMaxTurns] = useState('3');
  const [topic, setTopic] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [cvText, setCvText] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitAbortRef = useRef<AbortController | null>(null);
  const fileReadSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      submitAbortRef.current?.abort();
      fileReadSeqRef.current += 1;
    };
  }, []);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const readSeq = ++fileReadSeqRef.current;
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setCvFile(null);
      return;
    }

    const validationError = validateCvFile(file);
    if (validationError) {
      setCvFile(null);
      setError(validationError);
      e.target.value = '';
      return;
    }

    setError(null);
    setCvFile(file);
    if (!isBinaryCvFile(file) && typeof file.text === 'function') {
      try {
        const text = await file.text();
        if (fileReadSeqRef.current === readSeq && text) {
          setCvText(text);
        }
      } catch {
        // File will still be uploaded via { file } if text() fails.
      }
    } else if (isBinaryCvFile(file)) {
      setCvText('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'TOPIC' && !topic.trim()) {
      setError('Vui lòng nhập chủ đề phỏng vấn trước khi bắt đầu.');
      return;
    }
    if (mode !== 'TOPIC' && !jobDescription.trim()) {
      setError('Vui lòng nhập mô tả công việc (JD) trước khi bắt đầu.');
      return;
    }

    submitAbortRef.current?.abort();
    const controller = new AbortController();
    submitAbortRef.current = controller;

    setError(null);
    setSubmitting(true);
    try {
      let uploadedCvId: string | undefined;
      if (mode === 'PERSONALIZED') {
        if (cvFile) {
          const uploaded = await api.cv.uploadCv({ file: cvFile }, { signal: controller.signal });
          if (controller.signal.aborted) return;
          uploadedCvId = uploaded.id;
          onCvUploaded?.();
        } else if (cvText.trim()) {
          const uploaded = await api.cv.uploadCv({ text: cvText }, { signal: controller.signal });
          if (controller.signal.aborted) return;
          uploadedCvId = uploaded.id;
          onCvUploaded?.();
        } else {
          const existing = await api.cv.getProfile({ signal: controller.signal });
          if (controller.signal.aborted) return;
          if (!existing?.id) {
            setError(
              'Chế độ PERSONALIZED cần có CV. Vui lòng dán nội dung CV, tải tệp CV hoặc tải CV trong CV Studio trước.',
            );
            return;
          }
          uploadedCvId = existing.id;
        }
      }

      if (mode !== 'TOPIC' && jobDescription.trim()) {
        const { jdId } = await api.cv.createJd(jobDescription, { signal: controller.signal });
        if (controller.signal.aborted) return;
        onJdCreated?.(jdId);
      }

      const session = await api.interview.createSession(
        {
          mode,
          maxTurns: Number(maxTurns),
          topic: mode === 'TOPIC' ? topic.trim() : undefined,
          jobDescription: mode !== 'TOPIC' ? jobDescription.trim() : undefined,
          cvId: uploadedCvId,
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;

      const started = await api.interview.startSession(session.id, { signal: controller.signal });
      if (controller.signal.aborted) return;
      onStarted(started.session, started.firstCard);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(describeError(err));
      }
    } finally {
      if (!controller.signal.aborted) {
        setSubmitting(false);
      }
    }
  };

  return (
    <section
      aria-label="new-session"
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="cand-card space-y-6 p-6 lg:col-span-8">
          <div className="space-y-1.5 border-b border-border pb-4">
            <p className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-accent">
              Chuẩn bị phiên phỏng vấn
            </p>
            <h1 className="m-0 font-sans text-2xl font-bold tracking-tight text-fg">
              Start a Technical Interview
            </h1>
            <p className="m-0 font-sans text-sm text-muted">
              Chọn chế độ luyện tập, điền mục tiêu và thực hành hỏi–đáp nhiều lượt có chấm điểm trích dẫn nguồn.
            </p>
          </div>

        {/* Mode selector cards */}
        <div
          role="group"
          aria-label="Interview mode"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {MODES.map((item) => {
            const isSelected = mode === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setMode(item.value)}
                className={`cursor-pointer border-2 px-3.5 py-3 text-left transition-colors ${
                  isSelected
                    ? 'border-accent bg-elevated text-fg shadow-[3px_3px_0_0_#050507]'
                    : 'border-border bg-bg text-muted hover:border-border-strong hover:text-fg'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-sans text-xs font-semibold uppercase tracking-wider ${
                      isSelected ? 'text-accent' : 'text-fg'
                    }`}
                  >
                    {item.label}
                  </span>
                  {isSelected ? (
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 bg-accent" />
                  ) : null}
                </div>
                <p className="m-0 mt-1 truncate font-sans text-xs text-muted">{item.hint}</p>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {error ? <ErrorBox message={error} /> : null}

          {mode === 'TOPIC' ? (
            <div className="space-y-3">
              <TextField
                label="topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. go concurrency, postgres indexing"
                hint="Enter a technical topic or pick a quick starter below."
              />
              <div className="flex flex-wrap gap-2" role="group" aria-label="Quick starters">
                {STARTER_TOPICS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => setTopic(starter)}
                    className={`cursor-pointer border-2 px-2.5 py-1 font-mono text-xs transition-colors ${
                      topic === starter
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-border bg-bg text-muted hover:border-border-strong hover:text-fg'
                    }`}
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <TextArea
              label="job description"
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              rows={4}
              placeholder="Paste the role requirements or job description..."
            />
          )}

          {mode === 'PERSONALIZED' ? (
            <div className="space-y-3 border-2 border-border bg-bg p-4">
              <TextArea
                label="cv text"
                value={cvText}
                onChange={(e) => {
                  setCvText(e.target.value);
                  if (cvFile) setCvFile(null);
                }}
                rows={3}
                placeholder="Paste your CV text or upload a file below..."
              />
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={fileInputId}
                  className="font-sans text-xs font-semibold uppercase tracking-wider text-muted"
                >
                  cv file (.pdf, .docx ≤ 5 MB · .txt, .md ≤ 100 KB)
                </label>
                <input
                  id={fileInputId}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.text"
                  onChange={handleFileChange}
                  className="font-sans text-xs text-fg file:mr-3 file:cursor-pointer file:border-2 file:border-border file:bg-elevated file:px-3 file:py-1.5 file:font-sans file:text-xs file:font-medium file:text-fg hover:file:border-border-strong"
                />
                {cvFile ? (
                  <span className="font-mono text-xs text-muted">Selected: {cvFile.name}</span>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-end justify-between gap-3 border-t-2 border-border pt-4">
            <div className="w-44">
              <Select
                label="max turns"
                value={maxTurns}
                onChange={(e) => setMaxTurns(e.target.value)}
                options={MAX_TURNS_OPTIONS}
              />
            </div>
            <Button type="submit" loading={submitting} className="px-5 py-2.5">
              Start interview
            </Button>
          </div>
        </form>
        </div>

        {/* Right column: AI Interviewer & Rubric Summary Card */}
        <aside aria-label="Tóm tắt quy tắc chấm" className="cand-hero flex flex-col justify-between space-y-5 p-6 lg:col-span-4">
          <div className="space-y-4">
            <div className="space-y-1">
              <span className="inline-block rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white/90">
                AI Phỏng vấn viên
              </span>
              <h2 className="m-0 text-lg font-bold text-white">Quy tắc & Tiêu chí chấm</h2>
              <p className="m-0 text-xs leading-relaxed text-slate-300">
                Phỏng vấn bằng chat text thích ứng — không dùng giọng nói. Mỗi câu trả lời được chấm theo nugget kiến thức có trích dẫn nguồn tài liệu.
              </p>
            </div>

            <dl className="m-0 space-y-2.5 border-t border-white/10 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-300">Chế độ đang chọn</dt>
                <dd className="m-0 font-semibold text-white">{mode}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-300">Số lượt tối đa</dt>
                <dd className="m-0 font-semibold text-white">{maxTurns} lượt</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-300">Hình thức</dt>
                <dd className="m-0 font-semibold text-white">Chat text · RAG</dd>
              </div>
            </dl>

            <div className="space-y-2 border-t border-white/10 pt-4">
              <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Bạn sẽ nhận được
              </p>
              <ul className="m-0 space-y-1.5 pl-4 text-xs text-slate-200">
                <li>Nugget đạt / thiếu rõ ràng sau từng lượt</li>
                <li>Trích dẫn chunk tài liệu gốc để đối chiếu</li>
                <li>Câu hỏi đào sâu (follow-up) theo lỗ hổng kỹ năng</li>
                <li>Báo cáo 3 góc nhìn sau khi kết thúc phiên</li>
              </ul>
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-[11px] text-slate-300">
            Mẹo: Nhấn <span className="font-mono text-white">Ctrl+Enter</span> khi trả lời để gửi nhanh.
          </div>
        </aside>
      </div>
    </section>
  );
}

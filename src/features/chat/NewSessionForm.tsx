import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useApi } from '../../api/ApiProvider';
import { describeError } from '../../api/errors';
import type { Card, Session, SessionMode } from '../../api/types';
import { Button, ErrorBox, Prompt, Select, TerminalWindow, TextArea, TextField } from '../../ui';

interface NewSessionFormProps {
  onStarted: (session: Session, firstCard: Card) => void;
  onJdCreated?: (jdId: string) => void;
  onCvUploaded?: () => void;
}

const MAX_CV_FILE_BYTES = 100 * 1024;
const ALLOWED_CV_EXTENSIONS = ['.txt', '.md', '.text'];
const ALLOWED_CV_MIME_TYPES = new Set(['', 'text/plain', 'text/markdown', 'text/x-markdown']);

function validateCvFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = ALLOWED_CV_MIME_TYPES.has(file.type.toLowerCase());
  if (!hasAllowedExt || !hasAllowedMime) {
    return 'Unsupported file type. Choose a .txt, .md, or .text file.';
  }
  if (file.size > MAX_CV_FILE_BYTES) {
    return 'CV file is too large (max 100 KB).';
  }
  return null;
}

const MODE_OPTIONS = [
  { value: 'TOPIC', label: 'TOPIC — Focused skill topic' },
  { value: 'JD', label: 'JD — Job description' },
  { value: 'PERSONALIZED', label: 'PERSONALIZED — CV + Job description' },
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
    if (typeof file.text === 'function') {
      try {
        const text = await file.text();
        if (fileReadSeqRef.current === readSeq && text) {
          setCvText(text);
        }
      } catch {
        // File will still be uploaded via { file } if text() fails.
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    submitAbortRef.current?.abort();
    const controller = new AbortController();
    submitAbortRef.current = controller;

    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'PERSONALIZED') {
        if (cvFile) {
          await api.cv.uploadCv({ file: cvFile }, { signal: controller.signal });
          if (controller.signal.aborted) return;
          onCvUploaded?.();
        } else if (cvText.trim()) {
          await api.cv.uploadCv({ text: cvText }, { signal: controller.signal });
          if (controller.signal.aborted) return;
          onCvUploaded?.();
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
          topic: mode === 'TOPIC' ? topic : undefined,
          jobDescription: mode !== 'TOPIC' ? jobDescription : undefined,
          cvText: mode === 'PERSONALIZED' && cvText.trim() ? cvText : undefined,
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
    <TerminalWindow title="new-session" as="h2">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Prompt>configure interview parameters and launch</Prompt>

        {error ? <ErrorBox message={error} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as SessionMode)}
            options={MODE_OPTIONS}
          />
          <Select
            label="max turns"
            value={maxTurns}
            onChange={(e) => setMaxTurns(e.target.value)}
            options={MAX_TURNS_OPTIONS}
          />
        </div>

        {mode === 'TOPIC' ? (
          <TextField
            label="topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. go concurrency, postgres indexing"
            hint="Enter the technical topic you want to practice."
          />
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
          <div className="space-y-3 border border-border p-3">
            <TextArea
              label="cv text"
              value={cvText}
              onChange={(e) => {
                setCvText(e.target.value);
                if (cvFile) setCvFile(null);
              }}
              rows={4}
              placeholder="Paste your CV text or upload a file below..."
            />
            <div className="flex flex-col gap-1">
              <label htmlFor={fileInputId} className="text-sm text-muted">
                cv file
              </label>
              <input
                id={fileInputId}
                type="file"
                accept=".txt,.md,.text"
                onChange={handleFileChange}
                className="text-sm text-fg file:mr-3 file:cursor-pointer file:border file:border-border file:bg-bg file:px-2 file:py-1 file:text-xs file:font-bold file:text-fg hover:file:border-accent"
              />
              {cvFile ? <span className="text-xs text-muted">Selected: {cvFile.name}</span> : null}
            </div>
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" loading={submitting}>
            Start interview
          </Button>
        </div>
      </form>
    </TerminalWindow>
  );
}

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router';
import { describeError, type DocumentInput, type IngestDocumentsResult } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { Button, ErrorBox, TerminalWindow, TextArea, TextField } from '../../ui';
import { adminKeys } from './queries';

export const MAX_DOC_BYTES = 200 * 1024; // 200 KB

function parseSkillIds(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

/** Admin KB document ingestion page (`/admin/documents`). */
export function DocumentsPage() {
  const api = useApi();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [license, setLicense] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [attribution, setAttribution] = useState('');
  const [hintSkillsInput, setHintSkillsInput] = useState('');
  const [contentMarkdown, setContentMarkdown] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<IngestDocumentsResult | null>(null);

  const ingestMutation = useMutation({
    mutationFn: (docs: DocumentInput[]) => api.admin.ingestDocuments(docs),
    onSuccess: async (result) => {
      setLastResult(result);
      setTitle('');
      setLicense('');
      setSourceUrl('');
      setAttribution('');
      setHintSkillsInput('');
      setContentMarkdown('');
      setValidationError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.jobs }),
        queryClient.invalidateQueries({ queryKey: adminKeys.stats }),
      ]);
    },
  });

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setValidationError(null);
    ingestMutation.reset();

    if (file.size > MAX_DOC_BYTES) {
      setValidationError(`File "${file.name}" exceeds the ${Math.round(MAX_DOC_BYTES / 1024)} KB limit.`);
      event.target.value = '';
      return;
    }

    const text = await file.text();
    setContentMarkdown(text);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.md$/i, ''));
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    ingestMutation.reset();
    setLastResult(null);

    if (!title.trim()) {
      setValidationError('Document title is required.');
      return;
    }
    if (!license.trim()) {
      setValidationError('License is required (e.g. CC-BY-4.0, MIT).');
      return;
    }
    if (!sourceUrl.trim() && !attribution.trim()) {
      setValidationError('Source URL or attribution is required — unattributed documents cannot be ingested.');
      return;
    }
    if (!contentMarkdown.trim()) {
      setValidationError('Markdown content is required.');
      return;
    }
    if (new Blob([contentMarkdown]).size > MAX_DOC_BYTES) {
      setValidationError(`Markdown content exceeds the ${Math.round(MAX_DOC_BYTES / 1024)} KB limit.`);
      return;
    }

    setValidationError(null);
    const hintSkillIds = parseSkillIds(hintSkillsInput);
    ingestMutation.mutate([
      {
        title: title.trim(),
        contentMarkdown,
        sourceUrl: sourceUrl.trim() || undefined,
        license: license.trim(),
        attribution: attribution.trim(),
        hintSkillIds: hintSkillIds.length > 0 ? hintSkillIds : undefined,
      },
    ]);
  }

  return (
    <TerminalWindow title="Ingest Knowledge Base Document" as="h2">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="m-0 font-sans text-xs text-muted">
          Paste Markdown or upload a <code>.md</code> file (max {Math.round(MAX_DOC_BYTES / 1024)} KB). Title,
          license, and source URL or attribution are mandatory.
        </p>

        {validationError ? <ErrorBox title="Validation error" message={validationError} /> : null}
        {ingestMutation.error ? (
          <ErrorBox title="Ingest failed" message={describeError(ingestMutation.error)} />
        ) : null}

        {lastResult ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 border-2 border-green/50 bg-green/10 p-3 font-sans text-xs text-fg"
          >
            <div>
              <span className="font-semibold text-green">Ingest queued:</span>{' '}
              <span className="font-mono">{lastResult.jobId}</span> ({lastResult.status},{' '}
              {lastResult.documentsAccepted} document)
            </div>
            <Link
              to="/admin/jobs"
              className="font-semibold text-accent no-underline hover:underline"
            >
              View in Build Jobs
            </Link>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="Go Context Cancellation Patterns"
          />
          <TextField
            label="License"
            value={license}
            onChange={(e) => {
              setLicense(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="CC-BY-4.0 or MIT"
          />
          <TextField
            label="Source URL"
            value={sourceUrl}
            onChange={(e) => {
              setSourceUrl(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="https://go.dev/blog/context"
          />
          <TextField
            label="Attribution"
            value={attribution}
            onChange={(e) => {
              setAttribution(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="The Go Authors"
          />
        </div>

        <TextField
          label="Hint skill IDs (optional)"
          value={hintSkillsInput}
          onChange={(e) => setHintSkillsInput(e.target.value)}
          placeholder="go.concurrency, postgres.indexing"
          hint="Comma-separated skill IDs"
        />

        <div className="space-y-1.5">
          <label htmlFor="kb-md-file" className="block font-sans text-xs font-medium text-fg">
            Upload .md file (optional)
          </label>
          <input
            id="kb-md-file"
            type="file"
            accept=".md,text/markdown,text/plain"
            onChange={(e) => void handleFileChange(e)}
            className="block w-full border-2 border-border bg-elevated px-3 py-2 font-mono text-xs text-fg file:mr-3 file:border-0 file:bg-accent file:px-2.5 file:py-1 file:font-sans file:text-xs file:font-semibold file:text-on-accent"
          />
        </div>

        <TextArea
          label="Markdown content"
          rows={8}
          value={contentMarkdown}
          onChange={(e) => {
            setContentMarkdown(e.target.value);
            if (validationError) setValidationError(null);
          }}
          placeholder="# Heading&#10;&#10;Document body..."
        />

        <div className="flex items-center gap-3">
          <Button type="submit" loading={ingestMutation.isPending}>
            Ingest document
          </Button>
        </div>
      </form>
    </TerminalWindow>
  );
}

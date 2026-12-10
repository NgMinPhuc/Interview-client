import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { RequireRole } from '../../auth';
import { renderSignedIn } from '../../test/utils';
import { MAX_DOC_BYTES } from './DocumentsPage';
import AdminPage from './index';

function renderDocuments() {
  return renderSignedIn(
    <Routes>
      <Route element={<RequireRole role="ADMIN" />}>
        <Route path="/admin/*" element={<AdminPage />} />
      </Route>
    </Routes>,
    'admin',
    { route: '/admin/documents' },
  );
}

describe('Admin DocumentsPage', () => {
  it('blocks ingestion when license or source/attribution is missing', async () => {
    const user = userEvent.setup();
    await renderDocuments();

    await user.type(await screen.findByLabelText(/^title$/i), 'Go Context');
    await user.type(screen.getByLabelText(/markdown content/i), '# Context');
    await user.click(screen.getByRole('button', { name: /ingest document/i }));

    expect(await screen.findByText(/license is required/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^license$/i), 'CC-BY-4.0');
    await user.click(screen.getByRole('button', { name: /ingest document/i }));

    expect(await screen.findByText(/source url or attribution is required/i)).toBeInTheDocument();
  });

  it('rejects oversized markdown files above MAX_DOC_BYTES', async () => {
    const user = userEvent.setup();
    await renderDocuments();

    const fileInput = await screen.findByLabelText(/upload \.md file/i);
    const bigContent = 'a'.repeat(MAX_DOC_BYTES + 1);
    const bigFile = new File([bigContent], 'huge.md', { type: 'text/markdown' });
    await user.upload(fileInput, bigFile);

    expect(await screen.findByText(/exceeds the/i)).toBeInTheDocument();
  });

  it('ingests a valid document, shows queued job id, and lists the new job in Build Jobs', async () => {
    const user = userEvent.setup();
    await renderDocuments();

    await user.type(await screen.findByLabelText(/^title$/i), 'Go Concurrency');
    await user.type(screen.getByLabelText(/^license$/i), 'BSD-3-Clause');
    await user.type(screen.getByLabelText(/source url/i), 'https://go.dev/doc/effective_go');
    await user.type(screen.getByLabelText(/hint skill ids/i), 'rust.async');
    await user.type(screen.getByLabelText(/markdown content/i), '# Effective Go\nShare by communicating.');
    await user.click(screen.getByRole('button', { name: /ingest document/i }));

    expect(await screen.findByText(/ingest queued:/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /view in build jobs/i });
    await user.click(link);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: /build jobs/i })).toBeInTheDocument();
    });
    expect(await screen.findByText('rust.async')).toBeInTheDocument();
  });
});

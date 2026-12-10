import { Navigate, Route, Routes } from 'react-router';
import { AdminLayout } from './AdminLayout';
import { BuildJobsPanel } from './BuildJobsPanel';
import { DocumentsPage } from './DocumentsPage';
import { KbCardsPanel } from './KbCardsPanel';
import { OverviewPage } from './OverviewPage';
import { SandboxPage } from './SandboxPage';
import { SessionsPage } from './SessionsPage';
import { TelemetryPage } from './TelemetryPage';
import { UsersSection } from './UsersSection';

/** Admin console (`/admin/*`): dedicated shell with 6 distinct operational & AI-Ops pages. */
export default function AdminPage() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="users" element={<UsersSection />} />
        <Route path="sessions" element={<SessionsPage />} />
        <Route path="kb" element={<KbCardsPanel />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="jobs" element={<BuildJobsPanel />} />
        <Route path="telemetry" element={<TelemetryPage />} />
        <Route path="sandbox" element={<SandboxPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}

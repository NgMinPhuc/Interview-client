import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, describeError, type AdminReport, type AdminSessionStatus, type ReportView } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { Badge, Button, ErrorBox, Panel, Spinner } from '../../ui';
import { adminKeys } from './queries';

const DEFAULT_PRACTICE_DISCLAIMER =
  'Điểm luyện tập — kết quả chỉ dùng cho mục đích tự ôn tập, không phải đánh giá tuyển dụng chính thức.';

interface TabConfig {
  view: ReportView;
  label: string;
  description: string;
}

const VIEW_TABS: readonly TabConfig[] = [
  { view: 'USER', label: 'User', description: 'Góc nhìn ứng viên: lời khuyên ôn tập và kỹ năng chi tiết.' },
  { view: 'ADMIN', label: 'Admin', description: 'Góc nhìn quản trị: trace, chi phí, audit và toàn bộ ghi chú.' },
  { view: 'RECRUITER', label: 'Recruiter', description: 'Góc nhìn nhà tuyển dụng: tóm tắt năng lực và điểm luyện tập.' },
];

export interface ReportViewerProps {
  sessionId: string;
  sessionStatus?: AdminSessionStatus;
  statusLoading?: boolean;
  onBack?: () => void;
}

function isReportNotReadyError(error: unknown): boolean {
  if (error instanceof ApiError && error.code === 'FAILED_PRECONDITION') {
    return true;
  }
  const msg = describeError(error).toLowerCase();
  return msg.includes('report is not ready') || msg.includes('not ready');
}

function SkillBreakdown({ report, showStudyLinks }: { report: AdminReport; showStudyLinks: boolean }) {
  if (report.skills.length === 0) {
    return <p className="m-0 text-sm text-muted">Chưa có dữ liệu chấm điểm kỹ năng cho phiên này.</p>;
  }

  return (
    <div className="space-y-3">
      <h3 className="m-0 font-sans text-sm font-semibold text-fg">Đánh giá theo kỹ năng</h3>
      <div className="grid gap-3 md:grid-cols-2">
        {report.skills.map((skill) => (
          <div key={skill.skillId} className="rounded-lg border border-border bg-elevated/40 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-fg">{skill.skillId}</span>
              <Badge tone={skill.score >= 70 ? 'accent' : skill.score >= 50 ? 'warn' : 'danger'}>
                {skill.score}%
              </Badge>
            </div>
            {skill.covered.length > 0 ? (
              <div className="text-xs text-fg">
                <span className="font-medium text-accent">Đã đạt:</span> {skill.covered.join('; ')}
              </div>
            ) : null}
            {skill.toReview.length > 0 ? (
              <div className="text-xs text-fg">
                <span className="font-medium text-warn">Cần ôn thêm:</span> {skill.toReview.join('; ')}
              </div>
            ) : null}
            {skill.missing.length > 0 ? (
              <div className="text-xs text-fg">
                <span className="font-medium text-danger">Còn thiếu:</span> {skill.missing.join('; ')}
              </div>
            ) : null}
            {showStudyLinks && skill.citations.length > 0 ? (
              <div className="border-t border-border pt-2 text-[11px] text-muted">
                Tài liệu: {skill.citations.map((c) => `${c.title} (${c.headingPath})`).join(', ')}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function UserViewContent({ report }: { report: AdminReport }) {
  return (
    <div data-testid="report-view-USER" className="space-y-4">
      <div className="rounded-lg border border-border bg-surface p-4 space-y-1.5">
        <h3 className="m-0 font-sans text-sm font-semibold text-fg">Lời khuyên cho ứng viên</h3>
        <p className="m-0 text-sm text-fg">
          {report.userAdvice || 'Chưa có lời khuyên ôn tập cho phiên này.'}
        </p>
      </div>
      <SkillBreakdown report={report} showStudyLinks />
    </div>
  );
}

function AdminViewContent({ report }: { report: AdminReport }) {
  return (
    <div data-testid="report-view-ADMIN" className="space-y-4">
      <div className="rounded-lg border border-accent/40 bg-accent/5 p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 font-sans text-sm font-semibold text-fg">Trace &amp; Chi phí (Admin Notes)</h3>
          <Badge tone="accent">INTERNAL</Badge>
        </div>
        <pre className="m-0 whitespace-pre-wrap break-words font-mono text-xs text-fg">
          {report.adminNotes || 'Không có ghi chú trace/chi phí.'}
        </pre>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-4 space-y-1.5">
          <h3 className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-muted">User Advice</h3>
          <p className="m-0 text-sm text-fg">{report.userAdvice || '—'}</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4 space-y-1.5">
          <h3 className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-muted">Recruiter Summary</h3>
          <p className="m-0 text-sm text-fg">{report.recruiterSummary || '—'}</p>
        </div>
      </div>

      {report.outOfKbSkills.length > 0 ? (
        <div className="rounded-lg border border-border bg-elevated/30 p-3.5 space-y-1.5">
          <h3 className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-muted">
            Kỹ năng ngoài KB
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {report.outOfKbSkills.map((sk) => (
              <Badge key={sk.skillId} tone="neutral">
                {sk.name || sk.skillId}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      <SkillBreakdown report={report} showStudyLinks />
    </div>
  );
}

function RecruiterViewContent({ report }: { report: AdminReport }) {
  return (
    <div data-testid="report-view-RECRUITER" className="space-y-4">
      <div className="rounded-lg border border-border bg-surface p-4 space-y-1.5">
        <h3 className="m-0 font-sans text-sm font-semibold text-fg">Tóm tắt cho nhà tuyển dụng</h3>
        <p className="m-0 text-sm text-fg">
          {report.recruiterSummary || 'Chưa có tóm tắt cho nhà tuyển dụng.'}
        </p>
      </div>
      <SkillBreakdown report={report} showStudyLinks={false} />
    </div>
  );
}

/** Role-scoped report viewer with 3 distinct views: User, Admin (trace/cost), and Recruiter. */
export function ReportViewer({ sessionId, sessionStatus, statusLoading = false, onBack }: ReportViewerProps) {
  const api = useApi();
  const [activeView, setActiveView] = useState<ReportView>('USER');
  const isNotCompleted = !statusLoading && sessionStatus !== undefined && sessionStatus !== 'COMPLETED';

  const reportQuery = useQuery({
    queryKey: adminKeys.adminReport(sessionId, activeView),
    queryFn: ({ signal }) => api.admin.getAdminReport({ sessionId, view: activeView }, { signal }),
    enabled: !statusLoading && !isNotCompleted,
  });

  const activeTab = VIEW_TABS.find((t) => t.view === activeView) ?? VIEW_TABS[0]!;
  const report = reportQuery.data;
  const viewMatches = report?.view === activeView;

  return (
    <Panel
      title={`Report · ${sessionId}`}
      as="h2"
      actions={
        onBack ? (
          <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={onBack}>
            ← Quay lại danh sách
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {/* Practice score disclaimer */}
        <div
          role="note"
          className="rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-2.5 text-xs text-fg"
        >
          <span className="font-semibold">Lưu ý: </span>
          {report?.disclaimer || DEFAULT_PRACTICE_DISCLAIMER}
        </div>

        {/* 3-view tab bar */}
        <div className="space-y-1.5">
          <div role="tablist" aria-label="Report views" className="flex flex-wrap gap-2 border-b border-border pb-3">
            {VIEW_TABS.map((tab) => {
              const selected = tab.view === activeView;
              return (
                <button
                  key={tab.view}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveView(tab.view)}
                  className={`rounded-md border px-3 py-1.5 font-sans text-xs font-medium transition-colors ${
                    selected
                      ? 'border-accent bg-accent/15 text-fg'
                      : 'border-border bg-elevated/40 text-muted hover:border-border-strong hover:text-fg'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <p className="m-0 text-xs text-muted">{activeTab.description}</p>
        </div>

        {/* Report body */}
        {statusLoading ? (
          <Spinner label={`Loading ${activeTab.label} report`} />
        ) : isNotCompleted || (reportQuery.error && isReportNotReadyError(reportQuery.error)) ? (
          <div
            role="status"
            className="rounded-lg border border-border bg-elevated/40 px-4 py-3 text-sm text-fg"
          >
            Báo cáo chỉ có sau khi phiên phỏng vấn kết thúc.
            {sessionStatus ? ` Phiên này hiện chưa hoàn thành (${sessionStatus}).` : ' Phiên này hiện chưa hoàn thành.'}
          </div>
        ) : reportQuery.isPending ? (
          <Spinner label={`Loading ${activeTab.label} report`} />
        ) : reportQuery.error ? (
          <ErrorBox
            title="Không tải được report"
            message={describeError(reportQuery.error)}
            onRetry={() => void reportQuery.refetch()}
          />
        ) : !report || !viewMatches ? (
          <p className="m-0 text-sm text-muted">Không có dữ liệu report cho góc nhìn {activeTab.label}.</p>
        ) : (
          <div role="tabpanel" aria-label={`${activeTab.label} report`} className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-elevated/30 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted">Trạng thái:</span>
                <Badge tone={report.status === 'COMPLETED' ? 'accent' : 'warn'}>{report.status}</Badge>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted">Điểm luyện tập:</span>
                <span className="font-mono text-sm font-semibold text-fg">{report.overallScore}%</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted">View:</span>
                <Badge tone="neutral">{report.view}</Badge>
              </div>
            </div>

            {report.view === 'USER' ? <UserViewContent report={report} /> : null}
            {report.view === 'ADMIN' ? <AdminViewContent report={report} /> : null}
            {report.view === 'RECRUITER' ? <RecruiterViewContent report={report} /> : null}
          </div>
        )}
      </div>
    </Panel>
  );
}

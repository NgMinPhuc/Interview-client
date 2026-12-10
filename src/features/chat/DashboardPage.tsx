import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../../api/ApiProvider';
import { useAuth } from '../../auth';
import { Badge, Button } from '../../ui';
import { CandidateLayout } from './CandidateLayout';
import { OnboardingGuide, type OnboardingStep } from './OnboardingGuide';

const DASHBOARD_GUIDE_STEPS: OnboardingStep[] = [
  {
    title: 'Tải CV & dán mô tả công việc (JD)',
    description:
      'Vào CV Studio để tải CV (.txt/.md) và dán JD mục tiêu. Hệ thống chỉ gợi ý viết lại dựa trên kinh nghiệm thật của bạn.',
  },
  {
    title: 'Chọn chế độ phỏng vấn phù hợp',
    description:
      'Luyện theo chủ đề (TOPIC), theo JD, hoặc cá nhân hóa (PERSONALIZED) kết hợp CV và JD của bạn.',
  },
  {
    title: 'Trả lời theo từng lượt & xem chấm có nguồn',
    description:
      'Mỗi lượt trả lời được chấm theo nugget kiến thức kèm trích dẫn nguồn tài liệu RAG minh bạch.',
  },
  {
    title: 'Xem báo cáo 3 góc nhìn',
    description:
      'Kết thúc phiên để xem báo cáo kỹ năng, khoảng trống kiến thức và tài liệu nên ôn tập.',
  },
];

export function DashboardPage() {
  const { user, status } = useAuth();
  const api = useApi();
  const [guideOpen, setGuideOpen] = useState(false);

  const { data: cvProfile } = useQuery({
    queryKey: ['cv', 'profile', user?.id],
    queryFn: ({ signal }) => api.cv.getProfile({ signal }),
    enabled: status === 'authenticated' && Boolean(user?.id),
  });

  const { data: sessionsPage } = useQuery({
    queryKey: ['interview', 'sessions', user?.id],
    queryFn: ({ signal }) => api.interview.listSessions(undefined, { signal }),
    enabled: status === 'authenticated' && Boolean(user?.id),
  });

  const sessions = sessionsPage?.items ?? [];
  const completedCount = sessions.filter((s) => s.status === 'COMPLETED').length;
  const hasCv = Boolean(cvProfile);
  const hasSession = sessions.length > 0;
  const hasCompleted = completedCount > 0;

  const steps = [
    { label: 'Tải CV & JD', done: hasCv, to: '/app/cv' },
    { label: 'Bổ sung bằng chứng', done: hasCv && (cvProfile?.skills.length ?? 0) > 0, to: '/app/cv' },
    { label: 'Luyện phỏng vấn', done: hasSession, to: '/app/interview' },
    { label: 'Xem phản hồi', done: hasCompleted, to: '/app/reports' },
  ];

  const strongSkills = cvProfile?.skills.filter((s) => s.level === 'STRONG').length ?? 0;
  const totalSkills = cvProfile?.skills.length ?? 0;
  const cvCoveragePct = totalSkills > 0 ? Math.round((strongSkills / totalSkills) * 100) : null;

  return (
    <CandidateLayout>
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Welcome banner */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="m-0 text-2xl font-bold tracking-tight text-fg">
              Xin chào, {user?.fullName ?? 'Ứng viên'}
            </h1>
            <p className="m-0 text-sm text-muted">
              Theo dõi tiến độ luyện CV và phỏng vấn kỹ thuật có chấm điểm trích dẫn nguồn.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className="px-3 py-1.5 text-xs"
              onClick={() => setGuideOpen(true)}
            >
              Hướng dẫn
            </Button>
            <Link
              to="/app/interview"
              className="px-btn-press inline-flex items-center rounded-lg border border-accent bg-accent px-4 py-2 text-xs font-semibold text-on-accent no-underline hover:opacity-95"
            >
              Bắt đầu phỏng vấn
            </Link>
          </div>
        </header>

        {/* P5: Dismissible onboarding guide */}
        <OnboardingGuide
          scope="dashboard"
          heading="Hướng dẫn nhanh"
          steps={DASHBOARD_GUIDE_STEPS}
          forceOpen={guideOpen}
          onDismiss={() => setGuideOpen(false)}
        />

        {/* Dark hero card with CV readiness + 4-step progress stepper */}
        <section aria-label="Tiến độ luyện tập" className="cand-hero space-y-6 p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <span className="inline-block rounded-full bg-white/10 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white/90">
                Vòng luyện 4 bước
              </span>
              <h2 className="m-0 text-xl font-bold text-white sm:text-2xl">
                {hasCompleted
                  ? `Bạn đã hoàn thành ${completedCount} phiên phỏng vấn`
                  : hasCv
                    ? 'CV đã sẵn sàng — hãy bắt đầu phiên phỏng vấn đầu tiên'
                    : 'Bắt đầu bằng việc tải CV hoặc chọn chủ đề phỏng vấn'}
              </h2>
              <p className="m-0 text-xs text-slate-300">
                Chấm điểm minh bạch theo nugget kiến thức và trích dẫn chunk tài liệu RAG.
              </p>
            </div>

            <div className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-right">
              <p className="m-0 text-[11px] uppercase tracking-wider text-slate-300">
                Độ phủ kỹ năng CV
              </p>
              <p className="m-0 mt-1 text-2xl font-bold text-white">
                {cvCoveragePct !== null ? `${cvCoveragePct}%` : 'Chưa có'}
              </p>
              <p className="m-0 text-[11px] text-slate-300">
                {sessions.length} phiên đã lưu
              </p>
            </div>
          </div>

          {/* 4-step stepper */}
          <ol className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step.label}>
                <Link
                  to={step.to}
                  className={`flex items-center gap-3 rounded-xl border p-3.5 no-underline transition-colors ${
                    step.done
                      ? 'border-emerald-400/40 bg-emerald-500/10 text-white'
                      : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      step.done ? 'bg-emerald-400 text-slate-950' : 'bg-white/15 text-white'
                    }`}
                  >
                    {step.done ? '✓' : index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="m-0 truncate text-xs font-semibold">{step.label}</p>
                    <p className="m-0 text-[11px] text-slate-300">
                      {step.done ? 'Đã hoàn thành' : 'Chưa thực hiện'}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        {/* Action cards */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <section className="cand-card flex flex-col justify-between space-y-4 p-5 lg:col-span-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-base font-semibold text-fg">Phỏng vấn thử bằng chat</h2>
                <Badge tone="accent">Chấm có nguồn RAG</Badge>
              </div>
              <p className="m-0 text-xs leading-relaxed text-muted">
                Luyện trả lời câu hỏi kỹ thuật nhiều lượt theo chủ đề, theo JD, hoặc cá nhân hóa từ
                CV của bạn. Mỗi lượt đều hiển thị nugget đạt/thiếu và trích dẫn nguồn tài liệu.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/app/interview"
                className="px-btn-press inline-flex items-center rounded-lg border border-accent bg-accent px-4 py-2 text-xs font-semibold text-on-accent no-underline"
              >
                Tạo phiên phỏng vấn mới
              </Link>
              <Link
                to="/app/reports"
                className="inline-flex items-center rounded-lg border border-border bg-elevated px-4 py-2 text-xs font-medium text-fg no-underline hover:border-border-strong"
              >
                Xem lịch sử & báo cáo
              </Link>
            </div>
          </section>

          <section className="cand-card space-y-3 p-5">
            <h2 className="m-0 text-base font-semibold text-fg">Lối tắt & Minh bạch</h2>
            <ul className="m-0 space-y-2 p-0 text-xs text-muted list-none">
              <li>
                <Link to="/app/cv" className="font-medium text-accent hover:underline">
                  → Tối ưu CV theo JD
                </Link>
              </li>
              <li>
                <Link to="/app/reports" className="font-medium text-accent hover:underline">
                  → Báo cáo kỹ năng 3 góc nhìn
                </Link>
              </li>
              <li>
                <Link to="/app/profile" className="font-medium text-accent hover:underline">
                  → Quản lý hồ sơ & bảo mật
                </Link>
              </li>
            </ul>
            <p className="m-0 border-t border-border pt-3 text-[11px] leading-relaxed text-muted">
              Cam kết liêm chính: gợi ý CV không bịa đặt thành tích; bạn luôn toàn quyền duyệt và
              chỉnh sửa nội dung trước khi sử dụng.
            </p>
          </section>
        </div>
      </main>
    </CandidateLayout>
  );
}

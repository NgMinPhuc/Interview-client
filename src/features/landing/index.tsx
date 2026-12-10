import { useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../auth';
import { useCandidateTheme } from '../chat/useCandidateTheme';
import type { PipelineStage } from './Hero3DCanvas';
import { Hero3DStage } from './Hero3DStage';

type DemoTab = 'interview' | 'cv';

const FEATURES = [
  {
    title: 'Personalized, Topic & JD Modes',
    description:
      'Practice by technical topic, paste a real job description, or pair your CV with a JD for adaptive questioning.',
  },
  {
    title: 'Live Evaluation & Citations',
    description:
      'Every turn is graded on atomic knowledge nuggets with grounded chunk citations from curated technical references.',
  },
  {
    title: 'Skill Breakdown Reports',
    description:
      'Inspect 3-view reports (candidate, recruiter, admin) with per-skill scores, coverage gaps, and study links.',
  },
  {
    title: 'CV Improvement Advisor',
    description:
      'Compare your CV against target roles and review honest side-by-side rewrite suggestions without fabricated claims.',
  },
] as const;

const WORKFLOW_STEPS = [
  { n: '01', title: 'Tải CV & dán JD', desc: 'Nhập CV (.txt/.md) và mô tả công việc để phát hiện khoảng trống kỹ năng.' },
  { n: '02', title: 'Luyện phỏng vấn chat', desc: 'Trả lời câu hỏi kỹ thuật thích ứng nhiều lượt, không cần micro.' },
  { n: '03', title: 'Chấm nugget có nguồn', desc: 'Xem nugget đạt/thiếu kèm trích dẫn chunk tài liệu gốc ngay sau mỗi lượt.' },
  { n: '04', title: 'Ôn tập theo báo cáo', desc: 'Theo dõi điểm kỹ năng theo 3 góc nhìn và danh sách tài liệu cần ôn.' },
] as const;

const FAQS = [
  {
    q: 'Hệ thống có tự bịa thành tích khi gợi ý viết lại CV không?',
    a: 'Không. CV Studio chỉ tái cấu trúc và làm rõ kinh nghiệm có thật trong CV bạn cung cấp, đồng thời cho phép bạn kiểm duyệt trước khi sử dụng.',
  },
  {
    q: 'Điểm phỏng vấn được tính như thế nào?',
    a: 'Mỗi câu hỏi gắn với các nugget kiến thức chuẩn và trích dẫn chunk tài liệu RAG. Điểm phản ánh mức độ phủ nugget và được giải thích minh bạch.',
  },
  {
    q: 'Tôi có cần micro để luyện phỏng vấn không?',
    a: 'Không. MockTerm tập trung vào phỏng vấn kỹ thuật bằng chat text nhiều lượt để bạn diễn đạt chính xác cấu trúc, thuật toán và hệ thống.',
  },
] as const;

export default function LandingPage() {
  const { status, user } = useAuth();
  const { theme, toggleTheme } = useCandidateTheme();
  const [demoTab, setDemoTab] = useState<DemoTab>('interview');
  const [activeStage, setActiveStage] = useState<PipelineStage>('interview');
  const isAuthed = status === 'authenticated';
  const isAdmin = isAuthed && user?.role === 'ADMIN';

  const handleSelectStage = (stage: PipelineStage) => {
    setActiveStage(stage);
    setDemoTab(stage === 'cv' ? 'cv' : 'interview');
  };

  const handleSelectTab = (tab: DemoTab) => {
    setDemoTab(tab);
    setActiveStage(tab === 'cv' ? 'cv' : 'interview');
  };

  return (
    <div className="candidate-shell min-h-dvh bg-bg text-fg" data-theme={theme}>
      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link to="/" className="inline-flex items-center gap-2.5 text-fg no-underline">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-xs font-bold text-on-accent">
              MT
            </span>
            <span className="text-sm font-bold tracking-tight text-fg">MockTerm</span>
          </Link>

          <div className="hidden items-center gap-6 text-xs font-medium text-muted md:flex">
            <a href="#features" className="text-muted no-underline hover:text-fg">Tính năng</a>
            <a href="#workflow" className="text-muted no-underline hover:text-fg">Quy trình</a>
            <a href="#integrity" className="text-muted no-underline hover:text-fg">Minh bạch</a>
            <a href="#faq" className="text-muted no-underline hover:text-fg">FAQ</a>
          </div>

          <nav aria-label="Top navigation" className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="cursor-pointer rounded-lg border border-border bg-elevated px-2.5 py-1.5 text-xs text-muted hover:text-fg"
            >
              {theme === 'light' ? 'Tối' : 'Sáng'}
            </button>
            {isAuthed ? (
              <>
                {isAdmin ? (
                  <Link
                    to="/admin"
                    className="rounded-lg border border-border bg-elevated px-3 py-1.5 text-xs font-semibold text-fg no-underline hover:border-border-strong"
                  >
                    Admin
                  </Link>
                ) : null}
                <Link
                  to="/app"
                  className="px-btn-press rounded-lg border border-accent bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent no-underline"
                >
                  Open App
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg no-underline hover:border-border-strong"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="px-btn-press rounded-lg border border-accent bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent no-underline"
                >
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        {/* 2-Column Hero */}
        <section className="cand-hero-backdrop">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left column: headline & primary CTA */}
            <div className="space-y-6 lg:col-span-6">
              <span className="inline-block rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-accent">
                TECHNICAL INTERVIEW PLATFORM
              </span>

              <h1 className="m-0 text-3xl font-bold leading-tight tracking-tight text-fg sm:text-4xl lg:text-5xl">
                Practice technical interviews with real-time evaluation
              </h1>

              <p className="m-0 text-sm leading-relaxed text-muted sm:text-base">
                Luyện phỏng vấn IT bằng chat thích ứng theo chủ đề, JD hoặc CV của bạn. Nhận phản hồi chấm theo nugget kiến thức kèm trích dẫn nguồn tài liệu RAG minh bạch.
              </p>

              <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-3">
                {isAuthed ? (
                  <Link
                    to="/app"
                    className="px-btn-press rounded-lg border border-accent bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent no-underline"
                  >
                    Open App
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="px-btn-press rounded-lg border border-accent bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent no-underline"
                    >
                      Get started
                    </Link>
                    <Link
                      to="/login"
                      className="rounded-lg border border-border bg-surface px-5 py-2.5 text-sm font-semibold text-fg no-underline hover:border-border-strong"
                    >
                      Sign in
                    </Link>
                  </>
                )}
              </nav>
            </div>

            {/* Right column: 3D interactive pipeline stage + live evaluation preview */}
            <div className="lg:col-span-6">
              <div className="cand-hero space-y-4 p-4 sm:p-5">
                <Hero3DStage
                  theme={theme}
                  activeStage={activeStage}
                  onSelectStage={handleSelectStage}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    LIVE EVALUATION
                  </span>
                  <div
                    role="tablist"
                    aria-label="Demo preview"
                    className="inline-flex rounded-lg bg-white/10 p-0.5 text-xs"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={demoTab === 'interview'}
                      onClick={() => handleSelectTab('interview')}
                      className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors ${
                        demoTab === 'interview' ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Phỏng vấn
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={demoTab === 'cv'}
                      onClick={() => handleSelectTab('cv')}
                      className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors ${
                        demoTab === 'cv' ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Tối ưu CV
                    </button>
                  </div>
                </div>

                {demoTab === 'interview' ? (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-xl bg-white/5 p-3.5">
                      <p className="m-0 text-[11px] font-semibold text-slate-300">
                        Chủ đề: <span className="text-white">Context Cancellation</span>
                      </p>
                      <p className="m-0 mt-1.5 text-slate-100">
                        “Làm sao ngăn goroutine leak khi consumer thoát sớm trong pipeline Go?”
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-emerald-300">Nugget đạt: 2/2</span>
                        <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-mono text-[11px] text-emerald-200">
                          score 92%
                        </span>
                      </div>
                      <p className="m-0 mt-1.5 text-slate-200">
                        Đã nêu đúng truyền <code className="text-white">context.Context</code> và chọn nhánh <code className="text-white">ctx.Done()</code> khi gửi vào channel.
                      </p>
                      <p className="m-0 mt-2 border-t border-white/10 pt-2 text-[11px] text-slate-300">
                        Nguồn RAG: Go Concurrency Patterns · Cancellation &gt; Done channel
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3.5">
                      <p className="m-0 text-[11px] font-semibold uppercase text-rose-300">Trước khi tối ưu</p>
                      <p className="m-0 mt-1 text-slate-200">
                        “Làm backend với PostgreSQL và tối ưu truy vấn cho hệ thống.”
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5">
                      <p className="m-0 text-[11px] font-semibold uppercase text-emerald-300">Gợi ý viết lại (không bịa số liệu)</p>
                      <p className="m-0 mt-1 text-slate-100">
                        “Thiết kế chỉ mục composite trên PostgreSQL và phân tích kế hoạch thực thi (EXPLAIN ANALYZE) cho các truy vấn nghiệp vụ chính.”
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          </div>
        </section>

        {/* Key Features */}
        <section id="features" className="border-t border-border bg-surface py-14">
          <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
            <div className="space-y-1.5">
              <p className="m-0 text-xs font-semibold uppercase tracking-wider text-accent">Tính năng cốt lõi</p>
              <h2 className="m-0 text-2xl font-bold tracking-tight text-fg">
                Thiết kế cho phỏng vấn kỹ thuật có căn cứ
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <article key={f.title} className="cand-card cand-card-hover space-y-2 p-5">
                  <h3 className="m-0 text-sm font-semibold text-fg">{f.title}</h3>
                  <p className="m-0 text-xs leading-relaxed text-muted">{f.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4-Step Workflow */}
        <section id="workflow" className="border-t border-border py-14">
          <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
            <div className="space-y-1.5">
              <p className="m-0 text-xs font-semibold uppercase tracking-wider text-accent">Quy trình 4 bước</p>
              <h2 className="m-0 text-2xl font-bold tracking-tight text-fg">
                Từ CV đến báo cáo kỹ năng hoàn chỉnh
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((s) => (
                <div key={s.n} className="cand-card cand-card-hover space-y-2 p-5">
                  <span className="font-mono text-xs font-bold text-accent">{s.n}</span>
                  <h3 className="m-0 text-sm font-semibold text-fg">{s.title}</h3>
                  <p className="m-0 text-xs leading-relaxed text-muted">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Integrity & FAQ */}
        <section id="integrity" className="border-t border-border bg-surface py-14">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 sm:px-6 lg:grid-cols-12">
            <div className="cand-hero space-y-3 p-6 lg:col-span-5">
              <p className="m-0 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Cam kết minh bạch
              </p>
              <h2 className="m-0 text-xl font-bold text-white">
                Không bịa thành tích · Có trích dẫn nguồn
              </h2>
              <p className="m-0 text-xs leading-relaxed text-slate-300">
                Mọi gợi ý viết lại CV đều dựa trên bằng chứng bạn cung cấp. Mọi nhận xét trong phỏng vấn đều truy vết được về nugget và chunk tài liệu trong kho tri thức.
              </p>
            </div>

            <div id="faq" className="space-y-4 lg:col-span-7">
              <h2 className="m-0 text-xl font-bold text-fg">Câu hỏi thường gặp</h2>
              <div className="space-y-3">
                {FAQS.map((item) => (
                  <article key={item.q} className="cand-card space-y-1.5 p-4">
                    <h3 className="m-0 text-sm font-semibold text-fg">{item.q}</h3>
                    <p className="m-0 text-xs leading-relaxed text-muted">{item.a}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted">
        MockTerm · Nền tảng luyện CV & phỏng vấn kỹ thuật có chấm điểm trích dẫn nguồn
      </footer>
    </div>
  );
}

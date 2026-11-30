import { Link } from 'react-router';
import { useAuth } from '../../auth';
import { Badge } from '../../ui';

const CAPABILITIES = [
  {
    tag: '01 · MODES',
    title: 'Personalized, Topic & JD Modes',
    description:
      'Practice by engineering topic, paste a target job description, or adapt every question directly to your CV profile.',
  },
  {
    tag: '02 · STREAMING RAG',
    title: 'Live Evaluation & Citations',
    description:
      'Receive real-time structured feedback grounded in verified engineering docs, RFCs, and system design references.',
  },
  {
    tag: '03 · ANALYTICS',
    title: 'Skill Breakdown Reports',
    description:
      'Review per-skill scores, covered concepts, missing depth, and exact topics to sharpen before your next loop.',
  },
  {
    tag: '04 · RESUME',
    title: 'CV Improvement Advisor',
    description:
      'Detect skill gaps against a target JD and stream concrete, citation-backed rewrites for your resume bullets.',
  },
] as const;

const IT_TRACKS = [
  {
    name: 'Distributed Systems',
    topics: 'Consensus · Raft · Idempotency · Queues',
    icon: 'nodes',
  },
  {
    name: 'Database Internals',
    topics: 'PostgreSQL · B-Tree · MVCC · WAL',
    icon: 'db',
  },
  {
    name: 'Cloud & Kubernetes',
    topics: 'Containers · Service Mesh · CI/CD',
    icon: 'cloud',
  },
  {
    name: 'Backend & Concurrency',
    topics: 'Go · gRPC · Rate Limiting · Caching',
    icon: 'code',
  },
  {
    name: 'Frontend Architecture',
    topics: 'React · State · Rendering · Perf',
    icon: 'layers',
  },
  {
    name: 'Security & Auth',
    topics: 'OAuth2 · JWT · RBAC · Zero Trust',
    icon: 'shield',
  },
] as const;

const PREVIEW_SKILLS = [
  { name: 'Context Cancellation', score: 88, blocks: 9 },
  { name: 'Database Indexing', score: 74, blocks: 7 },
  { name: 'Distributed Locking', score: 92, blocks: 9 },
] as const;

function BrandLogo() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="14" height="14" stroke="currentColor" strokeWidth="2" className="text-border-strong" />
      <rect x="4" y="4" width="3" height="3" fill="currentColor" className="text-accent" />
      <rect x="9" y="4" width="3" height="3" fill="currentColor" className="text-fg" />
      <rect x="4" y="9" width="3" height="3" fill="currentColor" className="text-fg" />
      <rect x="9" y="9" width="3" height="3" fill="currentColor" className="text-green" />
    </svg>
  );
}

function TrackIcon({ kind }: { kind: (typeof IT_TRACKS)[number]['icon'] }) {
  switch (kind) {
    case 'nodes':
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-accent">
          <rect x="3" y="3" width="6" height="6" stroke="currentColor" strokeWidth="2" />
          <rect x="15" y="3" width="6" height="6" stroke="currentColor" strokeWidth="2" />
          <rect x="9" y="15" width="6" height="6" stroke="currentColor" strokeWidth="2" />
          <path d="M9 6h6M6 9v3h6v3M18 9v3h-6" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'db':
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-green">
          <rect x="4" y="4" width="16" height="5" stroke="currentColor" strokeWidth="2" />
          <rect x="4" y="9" width="16" height="5" stroke="currentColor" strokeWidth="2" />
          <rect x="4" y="14" width="16" height="6" stroke="currentColor" strokeWidth="2" />
          <rect x="7" y="6" width="2" height="1" fill="currentColor" />
          <rect x="7" y="11" width="2" height="1" fill="currentColor" />
          <rect x="7" y="16" width="2" height="2" fill="currentColor" />
        </svg>
      );
    case 'cloud':
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-accent">
          <path d="M7 18h11a3 3 0 0 0 0-6h-1V9a5 5 0 0 0-10 0v2H6a3 3 0 0 0 1 7Z" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'code':
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-warn">
          <path d="M8 7L3 12l5 5M16 7l5 5-5 5M14 5l-4 14" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'layers':
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-accent">
          <rect x="4" y="4" width="16" height="5" stroke="currentColor" strokeWidth="2" />
          <rect x="4" y="11" width="10" height="9" stroke="currentColor" strokeWidth="2" />
          <rect x="16" y="11" width="4" height="9" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case 'shield':
      return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-green">
          <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" stroke="currentColor" strokeWidth="2" />
          <path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
  }
}

export default function LandingPage() {
  const { status, user } = useAuth();
  const isAuthenticated = status === 'authenticated';
  const isAdmin = isAuthenticated && user?.role === 'ADMIN';

  return (
    <div className="min-h-dvh bg-bg px-grid-bg text-fg">
      <header className="sticky top-0 z-20 border-b-2 border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link to="/" className="inline-flex items-center gap-3 text-fg no-underline">
            <BrandLogo />
            <span className="text-lg font-bold tracking-tight text-fg">MockTerm</span>
          </Link>

          <nav aria-label="Top navigation" className="flex items-center gap-3">
            {isAuthenticated ? (
              <>
                {isAdmin ? (
                  <Link
                    to="/admin"
                    className="border-2 border-border bg-elevated px-4 py-2 text-sm font-semibold text-fg no-underline transition-colors hover:border-border-strong hover:bg-surface px-btn-press"
                  >
                    Admin
                  </Link>
                ) : null}
                <Link
                  to="/app"
                  className="border-2 border-accent bg-accent px-4 py-2 text-sm font-semibold text-on-accent no-underline transition-colors hover:bg-accent/90 px-btn-press"
                >
                  Open App
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="border-2 border-border bg-elevated px-4 py-2 text-sm font-semibold text-fg no-underline transition-colors hover:border-border-strong hover:bg-surface px-btn-press"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="border-2 border-accent bg-accent px-4 py-2 text-sm font-semibold text-on-accent no-underline transition-colors hover:bg-accent/90 px-btn-press"
                >
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-20 px-6 py-14 sm:py-20">
        {/* Hero Section with IT Workstation Illustration */}
        <section aria-labelledby="landing-hero-title" className="grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <div>
              <Badge tone="accent">TECHNICAL INTERVIEW PLATFORM</Badge>
            </div>

            <h1
              id="landing-hero-title"
              className="m-0 text-4xl font-bold leading-[1.12] tracking-tight text-fg sm:text-5xl"
            >
              Practice Technical Interviews With Real-Time Evaluation
            </h1>

            <p className="m-0 max-w-xl text-base leading-relaxed text-muted">
              Simulate senior software engineering interviews across distributed systems, databases, cloud architecture,
              and backend concurrency — with live RAG citations and actionable skill reports.
            </p>

            <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-3 pt-1">
              {isAuthenticated ? (
                <>
                  <Link
                    to="/app"
                    className="border-2 border-accent bg-accent px-6 py-3 text-base font-semibold text-on-accent no-underline transition-colors hover:bg-accent/90 px-btn-press"
                  >
                    Open App
                  </Link>
                  {isAdmin ? (
                    <Link
                      to="/admin"
                      className="border-2 border-border bg-elevated px-6 py-3 text-base font-semibold text-fg no-underline transition-colors hover:border-border-strong hover:bg-surface px-btn-press"
                    >
                      Admin Console
                    </Link>
                  ) : null}
                </>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="border-2 border-accent bg-accent px-6 py-3 text-base font-semibold text-on-accent no-underline transition-colors hover:bg-accent/90 px-btn-press"
                  >
                    Get started
                  </Link>
                  <Link
                    to="/login"
                    className="border-2 border-border bg-elevated px-6 py-3 text-base font-semibold text-fg no-underline transition-colors hover:border-border-strong hover:bg-surface px-btn-press"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </nav>

            <div className="grid grid-cols-3 gap-4 border-t-2 border-border pt-6">
              <div>
                <p className="m-0 text-2xl font-bold text-fg">3 Modes</p>
                <p className="m-0 text-sm text-muted">Topic, JD &amp; CV</p>
              </div>
              <div>
                <p className="m-0 text-2xl font-bold text-accent">RAG</p>
                <p className="m-0 text-sm text-muted">Cited feedback</p>
              </div>
              <div>
                <p className="m-0 text-2xl font-bold text-green">gRPC</p>
                <p className="m-0 text-sm text-muted">Live streaming</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="px-card overflow-hidden">
              <div className="relative aspect-video w-full overflow-hidden border-b-2 border-border bg-bg">
                <img
                  src="/images/hero-interview.jpg"
                  alt="Software engineer workstation with distributed systems, database clusters, and API gateway architecture diagrams"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 bg-surface px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="inline-block h-2.5 w-2.5 bg-green" />
                  <span className="text-sm font-semibold text-fg">Senior Backend &amp; System Design Track</span>
                </div>
                <Badge tone="accent">LIVE EVALUATION</Badge>
              </div>
            </div>
          </div>
        </section>

        {/* Engineering Tracks Grid */}
        <section aria-labelledby="tracks-heading" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="m-0 text-sm font-semibold uppercase tracking-wider text-accent">Engineering Tracks</p>
              <h2 id="tracks-heading" className="m-0 text-2xl font-bold text-fg sm:text-3xl">
                Built for real software engineering loops
              </h2>
            </div>
            <p className="m-0 max-w-md text-sm text-muted">
              From PostgreSQL query plans to distributed consensus and cloud resilience.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {IT_TRACKS.map((track) => (
              <div key={track.name} className="px-card-sm flex items-start gap-4 p-5 transition-colors hover:border-border-strong">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-border bg-elevated">
                  <TrackIcon kind={track.icon} />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="m-0 text-base font-semibold text-fg">{track.name}</h3>
                  <p className="m-0 text-sm text-muted">{track.topics}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Visual Showcase 1: RAG Knowledge & Live Citations */}
        <section aria-labelledby="rag-showcase-heading" className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="px-card overflow-hidden">
              <div className="aspect-video w-full overflow-hidden border-b-2 border-border bg-bg">
                <img
                  src="/images/feature-rag.jpg"
                  alt="Vector knowledge retrieval pipeline connecting document chunks, database clusters, and microservice nodes"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="bg-surface px-5 py-3 text-sm text-muted">
                Grounded against verified engineering docs, database manuals, and architecture RFCs.
              </div>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-6">
            <Badge tone="accent">GROUNDED RAG ENGINE</Badge>
            <h2 id="rag-showcase-heading" className="m-0 text-2xl font-bold text-fg sm:text-3xl">
              Every critique backed by verifiable engineering sources
            </h2>
            <p className="m-0 text-base leading-relaxed text-muted">
              No vague AI platitudes. Each turn streams targeted feedback linked directly to the underlying technical
              documentation chunks so you know exactly what concept you nailed and what you missed.
            </p>

            <div className="px-card-sm space-y-3 bg-surface p-5">
              <p className="m-0 text-xs font-semibold uppercase tracking-wider text-muted">Sample Interview Turn</p>
              <p className="m-0 text-base font-medium text-fg">
                &ldquo;How do you prevent goroutine leaks when a downstream RPC stalls past the caller deadline?&rdquo;
              </p>
              <div className="border-l-4 border-accent bg-elevated px-4 py-3 text-sm text-muted">
                Strong coverage of <span className="font-semibold text-fg">context.WithTimeout</span> and{' '}
                <span className="font-semibold text-fg">defer cancel()</span>. Follow-up: verify buffered channels on
                worker exit.
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="border-2 border-border bg-bg px-2.5 py-1 font-mono text-xs text-accent">
                  Go Concurrency › Context Cancellation
                </span>
                <span className="border-2 border-border bg-bg px-2.5 py-1 font-mono text-xs text-green">
                  gRPC Patterns › Deadlines
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Visual Showcase 2: Skill Analytics & Evaluation */}
        <section aria-labelledby="analytics-showcase-heading" className="grid items-center gap-10 lg:grid-cols-12">
          <div className="order-2 space-y-5 lg:order-1 lg:col-span-6">
            <Badge tone="warn">SKILL DIAGNOSTICS</Badge>
            <h2 id="analytics-showcase-heading" className="m-0 text-2xl font-bold text-fg sm:text-3xl">
              Pinpoint weak spots across your technical stack
            </h2>
            <p className="m-0 text-base leading-relaxed text-muted">
              End any session to generate a structured skill report highlighting strengths, missing depth, and exact
              review items — plus CV rewrite suggestions tailored to your target role.
            </p>

            <div className="px-card-sm space-y-4 bg-surface p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-fg">Session Skill Breakdown</span>
                <span className="font-mono text-xs text-muted">Turn 3 / 5</span>
              </div>
              <div className="space-y-3">
                {PREVIEW_SKILLS.map((skill) => (
                  <div key={skill.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-fg">{skill.name}</span>
                      <span className="font-mono font-semibold text-accent">{skill.score}%</span>
                    </div>
                    <div className="grid grid-cols-10 gap-1" aria-hidden="true">
                      {Array.from({ length: 10 }, (_, idx) => (
                        <span
                          key={idx}
                          className={`h-2.5 border ${
                            idx < skill.blocks ? 'border-accent bg-accent' : 'border-border bg-bg'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="order-1 lg:order-2 lg:col-span-6">
            <div className="px-card overflow-hidden">
              <div className="aspect-video w-full overflow-hidden border-b-2 border-border bg-bg">
                <img
                  src="/images/feature-analytics.jpg"
                  alt="Code evaluation workspace with algorithm node graphs, cloud containers, and skill mastery analytics panels"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="bg-surface px-5 py-3 text-sm text-muted">
                Track mastery across code quality, architecture trade-offs, and cloud infrastructure.
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities Grid */}
        <section aria-labelledby="capabilities-heading" className="space-y-6">
          <div className="space-y-1">
            <p className="m-0 text-sm font-semibold uppercase tracking-wider text-accent">Platform Capabilities</p>
            <h2 id="capabilities-heading" className="m-0 text-2xl font-bold text-fg sm:text-3xl">
              Everything you need to prepare for senior loops
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {CAPABILITIES.map((item) => (
              <article key={item.title} className="px-card space-y-2.5 p-6">
                <p className="m-0 font-mono text-xs font-semibold uppercase tracking-wider text-accent">{item.tag}</p>
                <h3 className="m-0 text-lg font-bold text-fg">{item.title}</h3>
                <p className="m-0 text-sm leading-relaxed text-muted">{item.description}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t-2 border-border bg-surface/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm text-muted">
          <div className="flex items-center gap-2.5">
            <BrandLogo />
            <span className="font-semibold text-fg">MockTerm</span>
            <span>· Technical Interview Platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/app" className="text-muted no-underline hover:text-fg">
              Workspace
            </Link>
            {isAdmin ? (
              <Link to="/admin" className="text-muted no-underline hover:text-fg">
                Admin
              </Link>
            ) : null}
          </div>
        </div>
      </footer>
    </div>
  );
}

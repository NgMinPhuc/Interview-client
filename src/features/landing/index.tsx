import { Link } from 'react-router';
import { useAuth } from '../../auth';
import { Badge, Cursor, Prompt, TerminalWindow } from '../../ui';

const ASCII_BANNER = `
 __  __  ___   ____ _  _______ _____ ____  __  __
|  \\/  |/ _ \\ / ___| |/ /_   _| ____|  _ \\|  \\/  |
| |\\/| | | | | |   | ' /  | | |  _| | |_) | |\\/| |
| |  | | |_| | |___| . \\  | | | |___|  _ <| |  | |
|_|  |_|\\___/ \\____|_|\\_\\ |_| |_____|_| \\_\\_|  |_|
`.trim();

const BOOT_LOG = [
  'Mounted knowledge-base RAG index (chunks: ready)',
  'Connected streaming evaluator (SSE/gRPC transport)',
  'Initialized CV parser & skill-gap analyzer',
];

interface FeatureSpec {
  tag: string;
  title: string;
  description: string;
}

const FEATURES: FeatureSpec[] = [
  {
    tag: 'MODES',
    title: 'PERSONALIZED / TOPIC / JD',
    description:
      'Practice interviews tailored to your uploaded CV, focused on a specific technical topic, or targeted to a job description.',
  },
  {
    tag: 'STREAM',
    title: 'Streaming feedback & RAG citations',
    description:
      'Receive real-time turn-by-turn evaluation grounded in verified documentation chunks and source citations.',
  },
  {
    tag: 'REPORT',
    title: 'Skill-by-skill report',
    description:
      'Inspect structured competency coverage, missed nuggets, and actionable next steps after every session.',
  },
  {
    tag: 'RESUME',
    title: 'CV gap & rewrite suggestions',
    description:
      'Compare your CV against target role requirements and get concrete bullet-point rewrite suggestions.',
  },
];

const CTA_PRIMARY =
  'inline-flex items-center justify-center border border-accent bg-accent px-3 py-1 font-bold text-on-accent hover:bg-transparent hover:text-accent';
const CTA_GHOST =
  'inline-flex items-center justify-center border border-border bg-transparent px-3 py-1 font-bold text-fg hover:border-accent hover:text-accent';

export default function LandingPage() {
  const { status, user } = useAuth();
  const isAuthenticated = status === 'authenticated';

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <TerminalWindow
        title="mockterm — technical interview simulator"
        as="h1"
        actions={<Badge tone="accent">ready</Badge>}
      >
        <div className="space-y-4">
          <div aria-hidden="true" className="space-y-1 text-sm text-muted">
            {BOOT_LOG.map((line) => (
              <p key={line} className="m-0">
                <span className="text-accent">[  OK  ]</span> {line}
              </p>
            ))}
          </div>

          <pre
            aria-hidden="true"
            className="m-0 overflow-x-auto border border-border bg-bg p-3 text-xs leading-tight text-accent sm:text-sm"
          >
            {ASCII_BANNER}
          </pre>

          <div className="space-y-2">
            <Prompt>
              <span>mockterm --interactive</span> <Cursor />
            </Prompt>
            <p className="m-0 text-fg">
              A focused terminal workspace for realistic technical interviews, streaming RAG-cited feedback, and
              skill-by-skill readiness reports.
            </p>
          </div>

          <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-3 pt-1">
            {isAuthenticated ? (
              <>
                <Link to="/app" className={CTA_PRIMARY}>
                  Open /app
                </Link>
                {user ? (
                  <span className="text-sm text-muted">
                    signed in as <span className="text-fg">{user.email}</span>
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <Link to="/register" className={CTA_PRIMARY}>
                  Get started
                </Link>
                <Link to="/login" className={CTA_GHOST}>
                  Sign in
                </Link>
              </>
            )}
          </nav>
        </div>
      </TerminalWindow>

      <TerminalWindow title="capabilities" as="h2">
        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <article key={feature.tag} className="border border-border bg-bg p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-bold text-accent">{feature.title}</h3>
                <Badge tone="neutral">{feature.tag}</Badge>
              </div>
              <p className="m-0 text-sm text-muted">{feature.description}</p>
            </article>
          ))}
        </div>
      </TerminalWindow>

      <TerminalWindow title="session.log" as="h2">
        <div className="space-y-2 text-sm">
          <Prompt>mockterm start --mode TOPIC --topic &quot;go.concurrency&quot;</Prompt>
          <p className="m-0 text-fg">
            <span className="text-muted">[q1]</span> How do you stop a goroutine leak when a consumer exits early?
          </p>
          <Prompt symbol=">">Pass a context and select on ctx.Done() in every worker.</Prompt>
          <p className="m-0 text-muted">
            <span className="text-accent">[feedback]</span> Covered: context cancellation. Missing: channel draining,
            WaitGroup join. <span className="text-fg">[cite: Go Concurrency Patterns: Context]</span>
          </p>
        </div>
      </TerminalWindow>
    </main>
  );
}

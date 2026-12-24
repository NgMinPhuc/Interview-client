import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { describeError, isApiError } from '../../api/errors';
import { useAuth } from '../../auth';
import { Button, ErrorBox, TextField } from '../../ui';
import { useCandidateTheme } from '../chat/useCandidateTheme';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_BYTES = 8;
const MAX_PASSWORD_BYTES = 72;
const PASSWORD_HINT = '8–72 bytes, no spaces, with uppercase, number, and symbol.';
const DEFAULT_REDIRECT = '/app';
const SAFE_ORIGIN = 'https://mockterm.invalid';

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates `?next=` so only same-origin relative paths are accepted.
 * Protocol-relative (`//evil.com`), backslash (`/\evil.com`), control-char (`/\t/evil.com`),
 * and absolute external URLs fall back to `/app`.
 */
function getSafeNext(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//') || rawNext.startsWith('/\\')) {
    return DEFAULT_REDIRECT;
  }
  if (hasControlChar(rawNext)) {
    return DEFAULT_REDIRECT;
  }
  try {
    const parsed = new URL(rawNext, SAFE_ORIGIN);
    if (parsed.origin !== SAFE_ORIGIN) {
      return DEFAULT_REDIRECT;
    }
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return DEFAULT_REDIRECT;
  }
}

function buildAuthLink(path: '/login' | '/register', rawNext: string | null): string {
  if (!rawNext) return path;
  return `${path}?next=${encodeURIComponent(getSafeNext(rawNext))}`;
}

function validateEmail(email: string): string | undefined {
  if (!EMAIL_PATTERN.test(email.trim())) {
    return 'Enter a valid email address.';
  }
  return undefined;
}

function validatePassword(password: string): string | undefined {
  const bytes = new TextEncoder().encode(password).byteLength;
  if (bytes < MIN_PASSWORD_BYTES) {
    return `Password needs at least ${MIN_PASSWORD_BYTES} bytes.`;
  }
  if (bytes > MAX_PASSWORD_BYTES) {
    return `Password must be at most ${MAX_PASSWORD_BYTES} bytes.`;
  }
  if (/\s/.test(password)) {
    return 'Password cannot contain spaces.';
  }
  if (!/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9\s]/.test(password)) {
    return 'Password needs an uppercase letter, a number, and a symbol.';
  }
  return undefined;
}

function PixelLogo() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className="shrink-0"
    >
      <rect x="0" y="0" width="16" height="16" fill="#1e2129" />
      <rect x="0" y="0" width="16" height="2" fill="#464c5e" />
      <rect x="0" y="14" width="16" height="2" fill="#464c5e" />
      <rect x="0" y="0" width="2" height="16" fill="#464c5e" />
      <rect x="14" y="0" width="2" height="16" fill="#464c5e" />
      <rect x="3" y="4" width="2" height="8" fill="#f3f4f6" />
      <rect x="5" y="6" width="2" height="2" fill="#818cf8" />
      <rect x="7" y="8" width="2" height="2" fill="#818cf8" />
      <rect x="9" y="6" width="2" height="2" fill="#818cf8" />
      <rect x="11" y="4" width="2" height="8" fill="#f3f4f6" />
    </svg>
  );
}

interface AuthShellProps {
  mode: 'login' | 'register';
  heading: string;
  subtitle: string;
  rawNext: string | null;
  children: ReactNode;
}

function AuthShell({ mode, heading, subtitle, rawNext, children }: AuthShellProps) {
  const loginHref = buildAuthLink('/login', rawNext);
  const registerHref = buildAuthLink('/register', rawNext);
  const { theme, toggleTheme } = useCandidateTheme();

  return (
    <div className="candidate-shell min-h-dvh bg-bg text-fg" data-theme={theme}>
      <main className="grid min-h-dvh grid-cols-1 lg:grid-cols-12">
        {/* Left brand panel */}
        <aside className="cand-hero hidden flex-col justify-between rounded-none p-10 lg:col-span-5 lg:flex">
          <div className="space-y-8">
            <Link to="/" className="inline-flex items-center gap-2.5 text-white no-underline">
              <PixelLogo />
              <span className="text-sm font-bold uppercase tracking-widest text-white">MockTerm</span>
            </Link>

            <div className="space-y-3">
              <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                Luyện CV & Phỏng vấn IT có trích dẫn nguồn
              </span>
              <h2 className="m-0 text-3xl font-bold leading-tight text-white">
                Luyện phỏng vấn kỹ thuật minh bạch theo từng nugget kiến thức.
              </h2>
              <p className="m-0 text-sm leading-relaxed text-slate-300">
                Phân tích CV theo JD không bịa đặt thành tích, hỏi–đáp thích ứng bằng chat và đối chiếu trích dẫn chunk tài liệu gốc.
              </p>
            </div>

            <ul className="m-0 space-y-3 p-0 text-xs text-slate-200 list-none">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 text-emerald-400">✓</span>
                <span>Chấm điểm theo nugget đạt / thiếu kèm trích dẫn nguồn RAG</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 text-emerald-400">✓</span>
                <span>Báo cáo 3 góc nhìn: Ứng viên, Nhà tuyển dụng và Quản trị</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 text-emerald-400">✓</span>
                <span>Gợi ý viết lại CV trung thực, dựa trên bằng chứng có sẵn</span>
              </li>
            </ul>
          </div>

          <p className="m-0 text-xs text-slate-400">
            MockTerm · Nền tảng luyện tập phỏng vấn kỹ thuật
          </p>
        </aside>

        {/* Right form panel */}
        <div className="flex flex-col items-center justify-center p-6 sm:p-10 lg:col-span-7">
          <div className="w-full max-w-md space-y-5">
            <div className="flex items-center justify-between">
              <Link to="/" className="inline-flex items-center gap-2 text-fg no-underline lg:hidden">
                <PixelLogo />
                <span className="text-xs font-bold uppercase tracking-widest text-fg">MockTerm</span>
              </Link>
              <button
                type="button"
                onClick={toggleTheme}
                className="ml-auto cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-muted hover:text-fg"
              >
                {theme === 'light' ? 'Chế độ tối' : 'Chế độ sáng'}
              </button>
            </div>

            <section aria-labelledby="auth-heading" className="cand-card overflow-hidden">
              <nav
                aria-label="Authentication mode"
                className="grid grid-cols-2 border-b border-border bg-elevated"
              >
                <Link
                  to={loginHref}
                  aria-current={mode === 'login' ? 'page' : undefined}
                  className={`px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider no-underline transition-colors ${
                    mode === 'login'
                      ? 'bg-surface text-accent shadow-[inset_0_-2px_0_0_var(--px-accent)]'
                      : 'text-muted hover:bg-surface/60 hover:text-fg'
                  }`}
                >
                  Sign in
                </Link>
                <Link
                  to={registerHref}
                  aria-current={mode === 'register' ? 'page' : undefined}
                  className={`border-l border-border px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider no-underline transition-colors ${
                    mode === 'register'
                      ? 'bg-surface text-accent shadow-[inset_0_-2px_0_0_var(--px-accent)]'
                      : 'text-muted hover:bg-surface/60 hover:text-fg'
                  }`}
                >
                  Create account
                </Link>
              </nav>

              <div className="space-y-5 p-6">
                <div className="space-y-1">
                  <h1 id="auth-heading" className="m-0 font-display text-2xl font-bold tracking-tight text-fg">
                    {heading}
                  </h1>
                  <p className="m-0 text-xs text-muted">{subtitle}</p>
                </div>

                {children}
              </div>
            </section>

            <p className="m-0 text-center text-xs text-muted">
              <Link to="/" className="text-muted transition-colors hover:text-fg">
                Back to home
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

interface LoginErrors {
  email?: string;
  password?: string;
}

interface LoginLocationState {
  notice?: string;
  email?: string;
}

export function LoginPage() {
  const { status, login, authNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as LoginLocationState | null) ?? null;
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const safeNext = getSafeNext(rawNext);

  const [email, setEmail] = useState(locationState?.email ?? '');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<LoginErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const notice = locationState?.notice ?? authNotice ?? null;

  if (status === 'authenticated') {
    return <Navigate to={safeNext} replace />;
  }

  const isMockMode = import.meta.env.VITE_API_MODE !== 'grpc';
  const allowQuickMockSubmit = import.meta.env.MODE !== 'test' && isMockMode;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (allowQuickMockSubmit && email.trim() === '' && password === '') {
      await handleQuickEnter('dev@example.com', 'dev12345', safeNext);
      return;
    }
    const errors: LoginErrors = {
      email: validateEmail(email),
      password: password.length === 0 ? 'Enter your password.' : undefined,
    };
    if (errors.email || errors.password) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setApiError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate(safeNext, { replace: true });
    } catch (err) {
      setApiError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickEnter(demoEmail = 'admin@example.com', demoPassword = 'admin123', target = '/app') {
    if (submitting) return;
    setFieldErrors({});
    setApiError(null);
    setSubmitting(true);
    try {
      await login(demoEmail, demoPassword);
      navigate(target, { replace: true });
    } catch (err) {
      setApiError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      mode="login"
      heading="Sign in to MockTerm"
      subtitle="Enter your credentials to continue your practice sessions."
      rawNext={rawNext}
    >
      {notice && !apiError ? (
        <div
          role="status"
          className="border-2 border-accent/60 bg-accent/10 px-3.5 py-2.5 text-xs text-fg"
        >
          {notice}
        </div>
      ) : null}
      {apiError ? <ErrorBox message={apiError} /> : null}

      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          error={fieldErrors.email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
        />

        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          error={fieldErrors.password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
        />

        <div className="pt-1">
          <Button type="submit" loading={submitting} className="w-full">
            Sign in
          </Button>
        </div>
      </form>

      {isMockMode ? (
        <aside
          aria-label="Demo access"
          className="space-y-3 border-2 border-border bg-bg p-3.5 text-xs text-muted"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-pixel text-[10px] uppercase tracking-wider text-fg">Demo Access</span>
            <span className="font-mono text-[10px] uppercase text-muted">Mock API</span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => void handleQuickEnter('dev@example.com', 'dev12345', '/app')}
              className="w-full"
            >
              Enter App (Mock)
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => void handleQuickEnter('admin@example.com', 'admin123', '/admin')}
              className="w-full"
            >
              Enter Admin
            </Button>
          </div>

          <div className="space-y-1 border-t border-border pt-2.5 font-mono text-[11px]">
            <p className="m-0">
              Candidate: <span className="text-fg">dev@example.com</span> /{' '}
              <span className="text-accent">dev12345</span>
            </p>
            <p className="m-0">
              Admin: <span className="text-fg">admin@example.com</span> /{' '}
              <span className="text-accent">admin123</span>
            </p>
          </div>
        </aside>
      ) : null}
    </AuthShell>
  );
}

interface RegisterErrors {
  fullName?: string;
  email?: string;
  password?: string;
}

export function RegisterPage() {
  const { status, register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const safeNext = getSafeNext(rawNext);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<RegisterErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={safeNext} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const errors: RegisterErrors = {
      fullName: fullName.trim().length === 0 ? 'Enter your full name.' : undefined,
      email: validateEmail(email),
      password: validatePassword(password),
    };
    if (errors.fullName || errors.email || errors.password) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setApiError(null);
    setSubmitting(true);
    try {
      await register({ fullName: fullName.trim(), email: email.trim(), password });
      navigate(safeNext, { replace: true });
    } catch (err) {
      if (isApiError(err) && err.reason === 'ACCOUNT_CREATED_LOGIN_FAILED') {
        navigate(buildAuthLink('/login', rawNext), {
          replace: true,
          state: {
            notice: 'Your account was created, but automatic sign-in failed. Please sign in below.',
            email: email.trim(),
          },
        });
        return;
      }
      setApiError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      mode="register"
      heading="Create your account"
      subtitle="Start practicing technical interviews with structured feedback."
      rawNext={rawNext}
    >
      {apiError ? <ErrorBox message={apiError} /> : null}

      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="Ada Lovelace"
          value={fullName}
          error={fieldErrors.fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            if (fieldErrors.fullName) setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
          }}
        />

        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          error={fieldErrors.email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
        />

        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="e.g. MockTerm1!"
          hint={PASSWORD_HINT}
          value={password}
          error={fieldErrors.password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
        />

        <div className="pt-1">
          <Button type="submit" loading={submitting} className="w-full">
            Create account
          </Button>
        </div>
      </form>
    </AuthShell>
  );
}

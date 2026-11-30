import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { describeError } from '../../api/errors';
import { useAuth } from '../../auth';
import { Button, ErrorBox, Prompt, TerminalWindow, TextField } from '../../ui';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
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

interface LoginErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const safeNext = getSafeNext(rawNext);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<LoginErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={safeNext} replace />;
  }

  const isMockMode = import.meta.env.VITE_API_MODE !== 'grpc';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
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

  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <TerminalWindow title="login" as="h1">
        <div className="space-y-4">
          <Prompt>ssh mockterm --auth</Prompt>

          {apiError ? <ErrorBox message={apiError} /> : null}

          <form noValidate onSubmit={handleSubmit} className="space-y-3">
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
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
              value={password}
              error={fieldErrors.password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
            />

            <div className="flex items-center justify-between gap-3 pt-1">
              <Button type="submit" loading={submitting}>
                Sign in
              </Button>
              <Link to={buildAuthLink('/register', rawNext)} className="text-sm text-accent underline">
                Create account
              </Link>
            </div>
          </form>

          {isMockMode ? (
            <aside aria-label="Demo credentials" className="border-t border-border pt-3 text-xs text-muted">
              <p className="m-0"># mock mode demo accounts:</p>
              <p className="m-0">
                candidate: <span className="text-fg">dev@example.com</span> / <span className="text-fg">dev12345</span>
              </p>
              <p className="m-0">
                admin: <span className="text-fg">admin@example.com</span> / <span className="text-fg">admin123</span>
              </p>
            </aside>
          ) : null}
        </div>
      </TerminalWindow>

      <p className="m-0 text-sm text-muted">
        <Link to="/" className="text-accent underline">
          cd ~
        </Link>
      </p>
    </main>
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
      password:
        password.length < MIN_PASSWORD_LENGTH
          ? `Password needs at least ${MIN_PASSWORD_LENGTH} characters.`
          : undefined,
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
      setApiError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <TerminalWindow title="register" as="h1">
        <div className="space-y-4">
          <Prompt>useradd --candidate</Prompt>

          {apiError ? <ErrorBox message={apiError} /> : null}

          <form noValidate onSubmit={handleSubmit} className="space-y-3">
            <TextField
              label="Full name"
              type="text"
              autoComplete="name"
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
              hint="At least 8 characters."
              value={password}
              error={fieldErrors.password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
            />

            <div className="flex items-center justify-between gap-3 pt-1">
              <Button type="submit" loading={submitting}>
                Create account
              </Button>
              <Link to={buildAuthLink('/login', rawNext)} className="text-sm text-accent underline">
                Sign in
              </Link>
            </div>
          </form>
        </div>
      </TerminalWindow>

      <p className="m-0 text-sm text-muted">
        <Link to="/" className="text-accent underline">
          cd ~
        </Link>
      </p>
    </main>
  );
}

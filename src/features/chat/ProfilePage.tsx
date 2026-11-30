import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApi } from '../../api/ApiProvider';
import { describeError, isApiError } from '../../api/errors';
import { useAuth } from '../../auth';
import { AsciiSpinner, Badge, Button, EmptyState, ErrorBox, TextField } from '../../ui';
import { UserTopNav } from './UserTopNav';

function formatMemberSince(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function getInitials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

const QUICK_ACTIONS = [
  {
    to: '/app',
    title: 'Start Topic Interview',
    description: 'Practice technical questions with live streaming RAG-grounded feedback.',
    cta: 'Open Interview Chat',
  },
  {
    to: '/app/cv',
    title: 'Open CV Review Studio',
    description: 'Inspect your skill matrix and stream side-by-side resume bullet rewrites.',
    cta: 'Launch CV Studio',
  },
  {
    to: '/app/reports',
    title: 'View Reports',
    description: 'Explore completed session scores, coverage gaps, and review topics.',
    cta: 'Explore Reports',
  },
] as const;

export function ProfilePage() {
  const api = useApi();
  const navigate = useNavigate();
  const { user, status: authStatus, logout, updateProfile, deleteAccount } = useAuth();

  const [draftDisplayName, setDraftDisplayName] = useState<string | null>(null);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);

  const [confirmEmail, setConfirmEmail] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const displayName = draftDisplayName ?? user?.fullName ?? '';

  async function handleSaveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNameError(null);
    setNameSaved(false);
    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameError('Display name is required.');
      return;
    }
    setNameSaving(true);
    try {
      await updateProfile(trimmed);
      setDraftDisplayName(null);
      setNameSaved(true);
    } catch (err) {
      setNameError(describeError(err));
    } finally {
      setNameSaving(false);
    }
  }

  async function performDelete() {
    if (!user) return;
    setDeleteError(null);
    if (confirmEmail.trim() !== user.email) {
      setDeleteError(new Error('Type your email address exactly to confirm account deletion.'));
      return;
    }
    if (!deletePassword) {
      setDeleteError(new Error('Enter your current password to delete your account.'));
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount(deletePassword, () => {
        void navigate('/', { replace: true });
      });
    } catch (err) {
      setDeleteError(err);
    } finally {
      setDeleting(false);
    }
  }

  function handleDeleteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void performDelete();
  }

  const {
    data: profile = null,
    isLoading: profileLoading,
    error: profileQueryError,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ['cv', 'profile', user?.id],
    queryFn: ({ signal }) => api.cv.getProfile({ signal }),
    enabled: authStatus === 'authenticated' && Boolean(user?.id),
  });

  const profileError = profileQueryError ? describeError(profileQueryError) : null;
  const strongCount = profile?.skills.filter((s) => s.level === 'STRONG').length ?? 0;
  const partialCount = profile?.skills.filter((s) => s.level === 'PARTIAL').length ?? 0;
  const gapCount = profile?.skills.filter((s) => s.level === 'GAP').length ?? 0;

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <UserTopNav />

      <main className="px-grid-bg flex-1">
        <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
          <header className="space-y-1 border-b-2 border-border pb-5">
            <p className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-accent">
              Account & Readiness
            </p>
            <h1 className="m-0 font-sans text-2xl font-bold tracking-tight text-fg sm:text-3xl">
              Candidate Profile
            </h1>
            <p className="m-0 font-sans text-sm text-muted">
              Manage your account details, review CV skill readiness, and jump into practice workflows.
            </p>
          </header>

          {/* Account Identity Card */}
          <section aria-label="Account identity" className="px-card space-y-5 p-6">
            {user ? (
              <>
                <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-4">
                    <div
                      aria-hidden="true"
                      className="flex h-14 w-14 shrink-0 items-center justify-center border-2 border-accent bg-accent/15 font-sans text-lg font-bold text-accent"
                    >
                      {getInitials(user.fullName) || 'U'}
                    </div>
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="m-0 font-sans text-xl font-bold text-fg">{user.fullName}</h2>
                        <Badge tone={user.role === 'ADMIN' ? 'warn' : 'accent'}>{user.role}</Badge>
                        <Badge tone={user.status === 'ACTIVE' ? 'accent' : 'danger'}>
                          {user.status}
                        </Badge>
                      </div>
                      <p className="m-0 font-mono text-xs text-muted">{user.email}</p>
                      <p className="m-0 font-sans text-xs text-muted">
                        Member since{' '}
                        <span className="font-medium text-fg">
                          {formatMemberSince(user.createdAt)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <Link
                      to="/app/payment"
                      className="px-btn-press inline-flex items-center border-2 border-border bg-elevated px-3.5 py-2 font-sans text-xs font-semibold text-fg no-underline hover:border-border-strong hover:text-accent"
                    >
                      Manage Billing
                    </Link>
                    <Button
                      variant="danger"
                      className="px-3.5 py-2 text-xs"
                      onClick={() => void logout()}
                    >
                      Sign out
                    </Button>
                  </div>
                </div>

                <form
                  onSubmit={(e) => void handleSaveName(e)}
                  className="border-t-2 border-border pt-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1 sm:max-w-sm">
                      <TextField
                        label="Display name"
                        value={displayName}
                        onChange={(e) => {
                          setDraftDisplayName(e.target.value);
                          if (nameError) setNameError(null);
                          if (nameSaved) setNameSaved(false);
                        }}
                        placeholder="Your display name"
                        error={nameError ?? undefined}
                      />
                    </div>
                    <Button type="submit" loading={nameSaving} className="px-4 py-2 text-xs">
                      Save name
                    </Button>
                  </div>
                  {nameSaved ? (
                    <p role="status" className="m-0 mt-2 font-sans text-xs font-medium text-green">
                      Display name updated.
                    </p>
                  ) : null}
                </form>
              </>
            ) : (
              <EmptyState title="Not signed in" hint="Sign in to view your account details." />
            )}
          </section>

          {/* CV Skill Readiness Summary */}
          <section aria-label="CV Skill Readiness" className="px-card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-border pb-3">
              <div>
                <h2 className="m-0 font-sans text-base font-semibold text-fg">
                  CV Skill Readiness
                </h2>
                <p className="m-0 font-sans text-xs text-muted">
                  Summary of skills extracted from your latest uploaded resume.
                </p>
              </div>
              <Link
                to="/app/cv"
                className="font-sans text-xs font-semibold text-accent no-underline hover:underline"
              >
                Update in CV Studio
              </Link>
            </div>

            {profileLoading ? (
              <div className="py-6 text-center">
                <AsciiSpinner label="Loading CV readiness" />
              </div>
            ) : profileError ? (
              <ErrorBox message={profileError} onRetry={() => void refetchProfile()} />
            ) : profile ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="border-2 border-green/40 bg-green/10 p-3">
                    <p className="m-0 font-sans text-xs text-muted">Strong</p>
                    <p className="m-0 mt-1 font-mono text-xl font-bold text-green">
                      {strongCount}
                    </p>
                  </div>
                  <div className="border-2 border-warn/40 bg-warn/10 p-3">
                    <p className="m-0 font-sans text-xs text-muted">Partial</p>
                    <p className="m-0 mt-1 font-mono text-xl font-bold text-warn">
                      {partialCount}
                    </p>
                  </div>
                  <div className="border-2 border-danger/40 bg-danger/10 p-3">
                    <p className="m-0 font-sans text-xs text-muted">Gaps</p>
                    <p className="m-0 mt-1 font-mono text-xl font-bold text-danger">
                      {gapCount}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {profile.skills.map((s) => (
                    <Badge
                      key={s.skillId}
                      tone={
                        s.level === 'STRONG' ? 'accent' : s.level === 'PARTIAL' ? 'warn' : 'danger'
                      }
                    >
                      {s.skillId}: {s.level}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState
                title="No CV analyzed yet"
                hint="Upload your CV in the CV Review Studio to see your skill readiness summary."
                action={
                  <Link
                    to="/app/cv"
                    className="px-btn-press inline-flex items-center border-2 border-accent bg-accent px-4 py-2 font-sans text-xs font-semibold text-on-accent no-underline"
                  >
                    Open CV Review Studio
                  </Link>
                }
              />
            )}
          </section>

          {/* Quick Action Cards */}
          <section aria-label="Quick actions" className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {QUICK_ACTIONS.map((action) => (
              <div key={action.to} className="px-card flex flex-col justify-between gap-4 p-5">
                <div className="space-y-1.5">
                  <h3 className="m-0 font-sans text-base font-semibold text-fg">{action.title}</h3>
                  <p className="m-0 font-sans text-xs leading-relaxed text-muted">
                    {action.description}
                  </p>
                </div>
                <div>
                  <Link
                    to={action.to}
                    className="px-btn-press inline-flex items-center border-2 border-border bg-elevated px-3.5 py-2 font-sans text-xs font-semibold text-fg no-underline transition-colors hover:border-accent hover:text-accent"
                  >
                    {action.cta}
                  </Link>
                </div>
              </div>
            ))}
          </section>

          {/* Delete Account Danger Zone */}
          {user ? (
            <section
              aria-label="Delete account"
              className="px-card space-y-4 border-danger/60 p-6"
            >
              <div className="space-y-1 border-b-2 border-border pb-3">
                <h2 className="m-0 font-sans text-base font-semibold text-danger">
                  Delete Account
                </h2>
                <p className="m-0 font-sans text-xs text-muted">
                  Permanently delete your account, interview sessions, and CV data. This action cannot be undone.
                </p>
              </div>

              {deleteError ? (
                <ErrorBox
                  title="Delete failed"
                  message={
                    isApiError(deleteError)
                      ? deleteError.message
                      : deleteError instanceof Error
                        ? deleteError.message
                        : describeError(deleteError)
                  }
                  onRetry={
                    isApiError(deleteError) && deleteError.code === 'UNAVAILABLE'
                      ? () => void performDelete()
                      : undefined
                  }
                />
              ) : null}

              <form onSubmit={handleDeleteSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TextField
                  label="Confirm email"
                  value={confirmEmail}
                  onChange={(e) => {
                    setConfirmEmail(e.target.value);
                    if (deleteError) setDeleteError(null);
                  }}
                  placeholder={user.email}
                  hint={`Type ${user.email} to confirm`}
                />
                <TextField
                  label="Current password"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    if (deleteError) setDeleteError(null);
                  }}
                  placeholder="Enter your password"
                />
                <div className="sm:col-span-2">
                  <Button
                    type="submit"
                    variant="danger"
                    loading={deleting}
                    disabled={confirmEmail.trim() !== user.email || !deletePassword}
                  >
                    Delete account
                  </Button>
                </div>
              </form>
            </section>
          ) : null}
        </div>
      </main>
    </div>
  );
}

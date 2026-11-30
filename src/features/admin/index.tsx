import { useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../auth';
import { Badge, Button, Prompt, TerminalWindow } from '../../ui';
import { BuildJobsPanel } from './BuildJobsPanel';
import { KbCardsPanel } from './KbCardsPanel';
import { StatsCards } from './StatsCards';
import { UsersSection } from './UsersSection';

type AdminTab = 'users' | 'kb';

const TABS: { id: AdminTab; label: string }[] = [
  { id: 'users', label: 'Users Management' },
  { id: 'kb', label: 'KB Cards & Build Jobs' },
];

/** Admin dashboard (`/admin/*`): stats, user management, KB cards, and build jobs. */
export default function AdminPage() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [loggingOut, setLoggingOut] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;

    if (nextIndex !== null) {
      const nextTab = TABS[nextIndex];
      if (!nextTab) return;
      event.preventDefault();
      setActiveTab(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <TerminalWindow
        title="admin console"
        as="h1"
        actions={
          <div className="flex items-center gap-3">
            <Link
              to="/app"
              className="border border-border px-2 py-0.5 text-sm font-bold text-fg hover:border-accent hover:text-accent"
            >
              cd /app
            </Link>
            <Button
              variant="ghost"
              className="px-2 py-0.5 text-sm"
              loading={loggingOut}
              onClick={() => void handleLogout()}
            >
              logout
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Prompt>
            signed in as <span className="font-bold text-fg">{user?.fullName ?? 'admin'}</span>
            {user?.email ? <span className="ml-1 text-muted">({user.email})</span> : null}
          </Prompt>
          <Badge tone="accent">{user?.role ?? 'ADMIN'}</Badge>
        </div>
      </TerminalWindow>

      <StatsCards />

      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2 border-b border-border pb-2">
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={`cursor-pointer border px-3 py-1 font-bold ${
                selected
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-border bg-surface text-fg hover:border-accent hover:text-accent'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`} className="space-y-6">
        {activeTab === 'users' ? (
          <UsersSection />
        ) : (
          <>
            <KbCardsPanel />
            <BuildJobsPanel />
          </>
        )}
      </div>
    </main>
  );
}

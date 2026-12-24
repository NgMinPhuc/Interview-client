import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { describeError, type AdminSessionStatus, type AdminSessionSummary } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { Badge, Button, DataTable, ErrorBox, Panel, Spinner, type Column } from '../../ui';
import { adminKeys } from './queries';
import { ReportViewer } from './ReportViewer';

type StatusFilter = 'ALL' | AdminSessionStatus;

/** Admin sessions inspection page: filter by user and status, then inspect 3-view reports. */
export function SessionsPage() {
  const api = useApi();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedUserId = searchParams.get('userId') ?? '';
  const selectedSessionId = searchParams.get('sessionId') ?? '';
  const rawStatus = searchParams.get('status');
  const statusFilter: StatusFilter =
    rawStatus === 'ACTIVE' || rawStatus === 'COMPLETED' ? rawStatus : 'ALL';

  const usersQuery = useQuery({
    queryKey: adminKeys.users(''),
    queryFn: ({ signal }) => api.admin.listUsers(undefined, { signal }),
  });

  const users = usersQuery.data ?? [];
  const userNotFound =
    Boolean(selectedUserId) &&
    !usersQuery.isPending &&
    !usersQuery.error &&
    !users.some((u) => u.id === selectedUserId);
  const effectiveUserId =
    usersQuery.isPending || usersQuery.error
      ? ''
      : selectedUserId
        ? userNotFound
          ? ''
          : selectedUserId
        : (users[0]?.id ?? '');

  const sessionsQuery = useQuery({
    queryKey: adminKeys.userSessions(
      effectiveUserId,
      statusFilter === 'ALL' ? undefined : statusFilter,
    ),
    queryFn: ({ signal }) =>
      api.admin.listUserSessions(
        {
          userId: effectiveUserId,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
        },
        { signal },
      ),
    enabled: Boolean(effectiveUserId),
  });

  const selectedSession = sessionsQuery.data?.items.find((s) => s.sessionId === selectedSessionId);

  function updateParams(patch: Record<string, string | undefined>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setSearchParams(next, { replace: true });
  }

  const columns: Column<AdminSessionSummary>[] = [
    {
      key: 'sessionId',
      header: 'Session ID',
      render: (row) => <span className="font-mono text-xs text-fg">{row.sessionId}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={row.status === 'COMPLETED' ? 'accent' : 'warn'}>{row.status}</Badge>
      ),
    },
    {
      key: 'turnCount',
      header: 'Turns',
      render: (row) => <span className="font-mono text-xs text-fg">{row.turnCount}</span>,
    },
    {
      key: 'overallScore',
      header: 'Practice Score',
      render: (row) => (
        <span className="font-mono text-xs text-fg">
          {row.status === 'COMPLETED' ? `${row.overallScore}%` : '—'}
        </span>
      ),
    },
    {
      key: 'startedAt',
      header: 'Started',
      render: (row) => (
        <time dateTime={row.startedAt} title={row.startedAt} className="whitespace-nowrap font-mono text-xs text-muted">
          {row.startedAt.slice(0, 10)}
        </time>
      ),
    },
    {
      key: 'actions',
      header: 'Report',
      render: (row) => (
        <Button
          variant="ghost"
          className="px-2.5 py-1 text-[11px]"
          aria-label={`View report for ${row.sessionId}`}
          onClick={() => updateParams({ userId: effectiveUserId, sessionId: row.sessionId })}
        >
          View Report
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Panel title="User Sessions" as="h2">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex min-w-[220px] flex-col gap-1 font-sans text-xs text-muted">
              <span>User</span>
              <select
                aria-label="Filter by user"
                value={effectiveUserId}
                onChange={(e) => updateParams({ userId: e.target.value, sessionId: undefined })}
                disabled={usersQuery.isPending || !usersQuery.data?.length}
                className="rounded-md border border-border bg-elevated px-3 py-2 font-sans text-sm text-fg focus:border-accent focus:outline-none"
              >
                {userNotFound ? (
                  <option value="">Không tìm thấy người dùng</option>
                ) : null}
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.email})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex min-w-[160px] flex-col gap-1 font-sans text-xs text-muted">
              <span>Status</span>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) =>
                  updateParams({
                    userId: effectiveUserId || undefined,
                    status: e.target.value === 'ALL' ? undefined : e.target.value,
                    sessionId: undefined,
                  })
                }
                className="rounded-md border border-border bg-elevated px-3 py-2 font-sans text-sm text-fg focus:border-accent focus:outline-none"
              >
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </label>
          </div>

          {usersQuery.isPending ? (
            <Spinner label="Loading users" />
          ) : usersQuery.error ? (
            <ErrorBox
              title="Failed to load users"
              message={describeError(usersQuery.error)}
              onRetry={() => void usersQuery.refetch()}
            />
          ) : userNotFound ? (
            <p role="status" className="m-0 text-sm text-muted">
              Không tìm thấy người dùng <span className="font-mono text-fg">{selectedUserId}</span>.
            </p>
          ) : !effectiveUserId ? (
            <p className="m-0 text-sm text-muted">Không có người dùng nào để hiển thị phiên.</p>
          ) : sessionsQuery.isPending ? (
            <Spinner label="Loading sessions" />
          ) : sessionsQuery.error ? (
            <ErrorBox
              title="Failed to load sessions"
              message={describeError(sessionsQuery.error)}
              onRetry={() => void sessionsQuery.refetch()}
            />
          ) : (
            <DataTable
              caption="User interview sessions"
              columns={columns}
              rows={sessionsQuery.data.items}
              getRowKey={(row) => row.sessionId}
              emptyMessage="No sessions found for this filter"
            />
          )}
        </div>
      </Panel>

      {selectedSessionId && !userNotFound ? (
        <ReportViewer
          sessionId={selectedSessionId}
          sessionStatus={selectedSession?.status}
          statusLoading={usersQuery.isPending || (Boolean(effectiveUserId) && sessionsQuery.isPending)}
          onBack={() => updateParams({ sessionId: undefined })}
        />
      ) : null}
    </div>
  );
}

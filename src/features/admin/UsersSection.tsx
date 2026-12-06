import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { describeError, type Role, type User, type UserStatus } from '../../api';
import { useApi } from '../../api/ApiProvider';
import { useAuth } from '../../auth';
import {
  Spinner,
  Badge,
  Button,
  DataTable,
  ErrorBox,
  Panel,
  TextField,
  type Column,
} from '../../ui';
import { adminKeys } from './queries';

/** Users management panel with search, role toggling, and status toggling. */
export function UsersSection() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(() => new Set());
  const trimmedSearch = search.trim();

  const usersQuery = useQuery({
    queryKey: adminKeys.users(trimmedSearch),
    queryFn: ({ signal }) => api.admin.listUsers({ search: trimmedSearch || undefined }, { signal }),
    placeholderData: keepPreviousData,
  });

  function addPending(key: string) {
    setPendingKeys((prev) => new Set(prev).add(key));
  }

  function removePending(key: string) {
    setPendingKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) => api.admin.setRole(userId, role),
    onMutate: ({ userId }) => {
      statusMutation.reset();
      addPending(`role:${userId}`);
    },
    onSettled: (_data, _error, { userId }) => removePending(`role:${userId}`),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.usersRoot }),
        queryClient.invalidateQueries({ queryKey: adminKeys.stats }),
      ]);
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: UserStatus }) => api.admin.setStatus(userId, status),
    onMutate: ({ userId }) => {
      roleMutation.reset();
      addPending(`status:${userId}`);
    },
    onSettled: (_data, _error, { userId }) => removePending(`status:${userId}`),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.usersRoot }),
        queryClient.invalidateQueries({ queryKey: adminKeys.stats }),
      ]);
    },
  });

  const mutationError = roleMutation.error ?? statusMutation.error;

  const columns: Column<User>[] = [
    {
      key: 'email',
      header: 'Email',
      render: (row) => (
        <span className="whitespace-nowrap font-mono text-xs text-fg">
          {row.email}
          {row.id === currentUser?.id ? <span className="ml-2 font-sans text-xs text-muted">(you)</span> : null}
        </span>
      ),
    },
    {
      key: 'fullName',
      header: 'Name',
      render: (row) => <span className="text-sm text-fg">{row.fullName}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => {
        const nextRole: Role = row.role === 'ADMIN' ? 'CANDIDATE' : 'ADMIN';
        const isSelf = row.id === currentUser?.id;
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={row.role === 'ADMIN' ? 'accent' : 'neutral'}>{row.role}</Badge>
            <Button
              variant="ghost"
              className="px-2 py-1 text-[10px]"
              disabled={isSelf}
              loading={pendingKeys.has(`role:${row.id}`)}
              aria-label={`Change role for ${row.email} to ${nextRole}`}
              onClick={() => roleMutation.mutate({ userId: row.id, role: nextRole })}
            >
              Set {nextRole}
            </Button>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const nextStatus: UserStatus = row.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
        const isSelf = row.id === currentUser?.id;
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={row.status === 'ACTIVE' ? 'accent' : 'danger'}>{row.status}</Badge>
            <Button
              variant={row.status === 'ACTIVE' ? 'danger' : 'ghost'}
              className="px-2 py-1 text-[10px]"
              disabled={isSelf}
              loading={pendingKeys.has(`status:${row.id}`)}
              aria-label={`${row.status === 'ACTIVE' ? 'Disable' : 'Activate'} ${row.email}`}
              onClick={() => statusMutation.mutate({ userId: row.id, status: nextStatus })}
            >
              {row.status === 'ACTIVE' ? 'Disable' : 'Activate'}
            </Button>
          </div>
        );
      },
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (row) => (
        <time dateTime={row.createdAt} title={row.createdAt} className="whitespace-nowrap font-mono text-xs text-muted">
          {row.createdAt.slice(0, 10)}
        </time>
      ),
    },
    {
      key: 'sessions',
      header: 'Sessions',
      render: (row) => (
        <Link
          to={`/admin/sessions?userId=${encodeURIComponent(row.id)}`}
          aria-label={`View sessions for ${row.email}`}
          className="inline-flex items-center rounded-md border border-border bg-elevated px-2.5 py-1 font-sans text-[11px] font-medium text-fg transition-colors hover:border-accent hover:text-accent"
        >
          Sessions
        </Link>
      ),
    },
  ];

  return (
    <Panel title="Users" as="h2">
      <div className="space-y-4">
        <div className="max-w-sm">
          <TextField
            label="Search users"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by email or name"
          />
        </div>

        {mutationError ? <ErrorBox title="Update failed" message={describeError(mutationError)} /> : null}

        {usersQuery.isPending ? (
          <Spinner label="Loading users" />
        ) : usersQuery.error ? (
          <ErrorBox message={describeError(usersQuery.error)} onRetry={() => void usersQuery.refetch()} />
        ) : (
          <DataTable
            caption="Registered users"
            columns={columns}
            rows={usersQuery.data}
            getRowKey={(row) => row.id}
            emptyMessage="No matching users"
          />
        )}
      </div>
    </Panel>
  );
}

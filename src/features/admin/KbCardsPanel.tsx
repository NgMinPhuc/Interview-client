import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { describeError, type KbCard } from '../../api';
import { useApi } from '../../api/ApiProvider';
import {
  Spinner,
  Badge,
  Button,
  DataTable,
  ErrorBox,
  Select,
  Panel,
  TextField,
  type Column,
} from '../../ui';
import { adminKeys } from './queries';

type StatusFilter = '' | KbCard['status'];

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'REJECTED', label: 'Rejected' },
];

/** Filterable Knowledge Base cards table with reject action. */
export function KbCardsPanel() {
  const api = useApi();
  const queryClient = useQueryClient();
  const [skillId, setSkillId] = useState('');
  const [status, setStatus] = useState<StatusFilter>('');
  const [rejectingIds, setRejectingIds] = useState<Set<string>>(() => new Set());

  const filter = {
    skillId: skillId.trim() || undefined,
    status: status || undefined,
  };

  const cardsQuery = useInfiniteQuery({
    queryKey: adminKeys.cards(filter),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api.admin.listCards({ ...filter, cursor: pageParam }, { signal }),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    placeholderData: keepPreviousData,
  });

  const rows = cardsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const lastPage = cardsQuery.data?.pages[cardsQuery.data.pages.length - 1];
  const totalSize = lastPage?.totalSize;
  const isPartial = cardsQuery.data?.pages.some((page) => page.partial) ?? false;

  const rejectMutation = useMutation({
    mutationFn: (cardId: string) => api.admin.rejectCard(cardId),
    onMutate: (cardId) => setRejectingIds((prev) => new Set(prev).add(cardId)),
    onSettled: (_data, _error, cardId) =>
      setRejectingIds((prev) => {
        const next = new Set(prev);
        next.delete(cardId);
        return next;
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.cardsRoot }),
        queryClient.invalidateQueries({ queryKey: adminKeys.stats }),
      ]);
    },
  });

  const columns: Column<KbCard>[] = [
    {
      key: 'id',
      header: 'ID',
      render: (row) => <span className="whitespace-nowrap font-mono text-xs text-muted">{row.id}</span>,
    },
    {
      key: 'skillId',
      header: 'Skill',
      render: (row) => <span className="whitespace-nowrap font-mono text-xs text-accent">{row.skillId}</span>,
    },
    {
      key: 'question',
      header: 'Question',
      render: (row) => <span className="block max-w-md text-sm text-fg">{row.question}</span>,
    },
    {
      key: 'nuggets',
      header: 'Key Points',
      render: (row) => (
        <ul className="m-0 list-disc pl-4 text-xs text-muted">
          {row.nuggets.map((nugget, index) => (
            <li key={`${row.id}-nugget-${index}`}>{nugget}</li>
          ))}
        </ul>
      ),
    },
    {
      key: 'verified',
      header: 'Verified',
      render: (row) => (
        <Badge tone={row.verified ? 'accent' : 'warn'}>{row.verified ? 'Verified' : 'Unverified'}</Badge>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge tone={row.status === 'ACTIVE' ? 'accent' : 'danger'}>{row.status}</Badge>,
    },
    {
      key: 'actions',
      header: 'Action',
      render: (row) => (
        <Button
          variant="danger"
          className="px-2 py-1 text-[10px]"
          disabled={row.status === 'REJECTED'}
          loading={rejectingIds.has(row.id)}
          aria-label={`Reject card ${row.id}`}
          onClick={() => rejectMutation.mutate(row.id)}
        >
          Reject
        </Button>
      ),
    },
  ];

  return (
    <Panel title="Knowledge Base Cards" as="h2">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 md:max-w-xl">
          <TextField
            label="Filter by skill ID"
            value={skillId}
            onChange={(e) => setSkillId(e.target.value)}
            placeholder="e.g. go.concurrency"
          />
          <Select
            label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            options={STATUS_OPTIONS}
          />
        </div>

        {rejectMutation.error ? <ErrorBox title="Reject failed" message={describeError(rejectMutation.error)} /> : null}

        {cardsQuery.isPending ? (
          <Spinner label="Loading KB cards" />
        ) : cardsQuery.error ? (
          <ErrorBox message={describeError(cardsQuery.error)} onRetry={() => void cardsQuery.refetch()} />
        ) : (
          <div className="space-y-3">
            <p className="m-0 font-mono text-xs text-muted">
              {totalSize !== undefined
                ? `Showing ${rows.length} of ${totalSize}`
                : `Showing ${rows.length}`}
              {isPartial ? ' (partial results — scan limit reached; load more to continue)' : ''}
            </p>
            <DataTable
              caption="Knowledge base cards"
              columns={columns}
              rows={rows}
              getRowKey={(row) => row.id}
              emptyMessage="No matching cards"
            />
            {cardsQuery.hasNextPage ? (
              <div className="flex justify-center">
                <Button
                  variant="ghost"
                  loading={cardsQuery.isFetchingNextPage}
                  onClick={() => void cardsQuery.fetchNextPage()}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </Panel>
  );
}

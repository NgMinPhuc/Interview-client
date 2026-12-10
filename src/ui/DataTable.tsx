import type { ReactNode } from 'react';
import { EmptyState } from './EmptyState';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  emptyMessage?: string;
}

export function DataTable<T>({ caption, columns, rows, getRowKey, emptyMessage = 'No records found' }: DataTableProps<T>) {
  if (rows.length === 0) return <EmptyState title={emptyMessage} />;
  return (
    <div className="overflow-x-auto border-2 border-border bg-bg">
      <table className="w-full border-collapse text-left text-base">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-elevated">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className="border-b-2 border-border px-4 py-3 font-pixel text-xs uppercase tracking-wider text-muted"
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)} className="transition-colors hover:bg-surface">
              {columns.map((c) => (
                <td key={c.key} className="border-b border-border px-4 py-3 align-middle">
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

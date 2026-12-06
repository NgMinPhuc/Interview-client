import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, DataTable, ErrorBox, Panel, Spinner, TerminalWindow, TextField } from './index';

describe('Button', () => {
  it('is disabled and busy while loading, and does not fire clicks', async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>save</Button>);
    const button = screen.getByRole('button', { name: /save/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('fires clicks when idle', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>go</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('TextField', () => {
  it('links label, hint and error to the input', () => {
    render(<TextField label="Email" hint="work address" error="Enter a valid email." />);
    const input = screen.getByLabelText(/Email/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('work address Enter a valid email.');
  });

  it('has no invalid state without an error', () => {
    render(<TextField label="Name" />);
    expect(screen.getByLabelText(/Name/)).not.toHaveAttribute('aria-invalid');
  });
});

describe('ErrorBox', () => {
  it('announces the message and offers retry', async () => {
    const onRetry = vi.fn();
    render(<ErrorBox message="Server unreachable. Check your connection and retry." onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Server unreachable');
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('TerminalWindow and DataTable', () => {
  it('labels the panel by its title', () => {
    render(<TerminalWindow title="session">body</TerminalWindow>);
    expect(screen.getByRole('region', { name: 'session' })).toHaveTextContent('body');
  });

  it('renders rows, and an empty state when there are none', () => {
    const columns = [{ key: 'n', header: 'name', render: (r: { n: string }) => r.n }];
    const { rerender } = render(<DataTable caption="people" columns={columns} rows={[{ n: 'ada' }]} getRowKey={(r) => r.n} />);
    expect(screen.getByRole('table', { name: 'people' })).toHaveTextContent('ada');
    rerender(<DataTable caption="people" columns={columns} rows={[]} getRowKey={(r) => r.n} emptyMessage="nobody here" />);
    expect(screen.getByText(/nobody here/)).toBeInTheDocument();
  });

  it('renders Panel with accessible region and Spinner with status role', () => {
    render(
      <Panel title="Overview" subtitle="Live metrics">
        <Spinner label="Fetching metrics" />
      </Panel>,
    );
    const region = screen.getByRole('region', { name: 'Overview' });
    expect(region).toHaveTextContent('Live metrics');
    expect(screen.getByRole('status')).toHaveTextContent('Fetching metrics');
  });
});

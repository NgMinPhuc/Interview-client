import { useRouteError } from 'react-router';
import { describeError } from '../api';
import { ErrorBox, TerminalWindow } from '../ui';

/** Last-resort boundary for render and lazy-load failures. */
export function RouteError() {
  const error = useRouteError();
  return (
    <main className="mx-auto max-w-xl p-6">
      <TerminalWindow title="fatal" as="h1">
        <ErrorBox message={describeError(error)} onRetry={() => window.location.reload()} />
      </TerminalWindow>
    </main>
  );
}

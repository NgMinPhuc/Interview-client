import { Link, useLocation } from 'react-router';
import { Cursor, Prompt, TerminalWindow } from '../ui';

export function NotFound() {
  const { pathname } = useLocation();
  return (
    <main className="mx-auto max-w-xl p-6">
      <TerminalWindow title="404" as="h1">
        <Prompt>{pathname}</Prompt>
        <p className="m-0 text-warn">bash: {pathname}: command not found</p>
        <p className="mt-3">
          <Link to="/" className="text-accent underline">
            cd ~
          </Link>{' '}
          <Cursor />
        </p>
      </TerminalWindow>
    </main>
  );
}

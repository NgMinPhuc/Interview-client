import { Button } from './Button';

interface ErrorBoxProps {
  /** What went wrong and what the user can do about it. */
  message: string;
  title?: string;
  onRetry?: () => void;
}

export function ErrorBox({ message, title = 'Error', onRetry }: ErrorBoxProps) {
  return (
    <div role="alert" className="border-2 border-danger/80 bg-danger/10 p-3.5 text-danger">
      <p className="m-0 font-pixel text-xs uppercase tracking-wider">{title}</p>
      <p className="m-0 mt-1 text-sm text-fg">{message}</p>
      {onRetry ? (
        <Button variant="ghost" className="mt-3" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

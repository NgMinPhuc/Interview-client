import { Button } from './Button';

interface ErrorBoxProps {
  /** What went wrong and what the user can do about it. */
  message: string;
  title?: string;
  onRetry?: () => void;
}

export function ErrorBox({ message, title = 'error', onRetry }: ErrorBoxProps) {
  return (
    <div role="alert" className="border border-danger p-3 text-danger">
      <p className="m-0 font-bold">
        <span aria-hidden="true">{'! '}</span>
        {title}
      </p>
      <p className="m-0 mt-1 text-fg">{message}</p>
      {onRetry ? (
        <Button variant="ghost" className="mt-2" onClick={onRetry}>
          retry
        </Button>
      ) : null}
    </div>
  );
}

import type { ReactNode } from 'react';

interface PromptProps {
  symbol?: '$' | '>' | '#';
  children?: ReactNode;
  className?: string;
}

/** A shell-style line: `$ command`. */
export function Prompt({ symbol = '$', children, className = '' }: PromptProps) {
  return (
    <p className={`m-0 break-words ${className}`}>
      <span aria-hidden="true" className="select-none text-accent">
        {symbol}{' '}
      </span>
      {children}
    </p>
  );
}

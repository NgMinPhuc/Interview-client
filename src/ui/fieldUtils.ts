export const errorIdOf = (id: string) => `${id}-error`;
export const hintIdOf = (id: string) => `${id}-hint`;

/** Describes the control by hint and error ids; shared by TextField, TextArea and Select. */
export function describedBy(id: string, error?: string, hint?: string): string | undefined {
  const ids = [hint ? hintIdOf(id) : null, error ? errorIdOf(id) : null].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

export const CONTROL_CLASS =
  'w-full border-2 border-border bg-bg px-3.5 py-2.5 text-base text-fg placeholder:text-muted/70 transition-colors focus:border-accent focus:outline-none aria-[invalid=true]:border-danger';

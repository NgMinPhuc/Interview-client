export const errorIdOf = (id: string) => `${id}-error`;
export const hintIdOf = (id: string) => `${id}-hint`;

/** Describes the control by hint and error ids; shared by TextField, TextArea and Select. */
export function describedBy(id: string, error?: string, hint?: string): string | undefined {
  const ids = [hint ? hintIdOf(id) : null, error ? errorIdOf(id) : null].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

export const CONTROL_CLASS =
  'w-full border border-border bg-bg px-2 py-1 text-fg placeholder:text-muted aria-[invalid=true]:border-danger';

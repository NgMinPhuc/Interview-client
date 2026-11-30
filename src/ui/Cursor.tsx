/** Blinking block cursor. Decorative; blink stops under prefers-reduced-motion. */
export function Cursor({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`term-cursor ${className}`} />;
}

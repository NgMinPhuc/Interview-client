import { useEffect, useState } from 'react';

const FRAMES = ['|', '/', '-', '\\'];
const FRAME_INTERVAL_MS = 120;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** ASCII spinner. Announces `label` to screen readers; static when motion is reduced. */
export function AsciiSpinner({ label = 'Loading' }: { label?: string }) {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const id = setInterval(() => setFrame((f) => (f + 1) % FRAMES.length), FRAME_INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  return (
    <span role="status" className="inline-flex items-center gap-2 text-muted">
      <span aria-hidden="true" className="inline-block w-[1ch] text-accent">
        {prefersReducedMotion() ? '*' : FRAMES[frame]}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

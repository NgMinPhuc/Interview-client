import { useState } from 'react';
import { Button } from '../../ui';

export interface OnboardingStep {
  title: string;
  description: string;
}

interface OnboardingGuideProps {
  scope: 'dashboard' | 'cv';
  heading: string;
  steps: OnboardingStep[];
  forceOpen?: boolean;
  onDismiss?: () => void;
}

function storageKey(scope: string): string {
  return `mockterm.onboarding.dismissed.${scope}`;
}

function isDismissed(scope: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(scope)) === '1';
  } catch {
    return false;
  }
}

export function OnboardingGuide({
  scope,
  heading,
  steps,
  forceOpen = false,
  onDismiss,
}: OnboardingGuideProps) {
  const [dismissed, setDismissed] = useState(() => isDismissed(scope));
  const [activeStep, setActiveStep] = useState(0);

  if (dismissed && !forceOpen) return null;

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(storageKey(scope), '1');
    } catch {
      // Ignore storage errors.
    }
    setDismissed(true);
    onDismiss?.();
  };

  const current = steps[activeStep] ?? steps[0];
  if (!current) return null;
  const isLast = activeStep >= steps.length - 1;

  return (
    <aside
      aria-label={heading}
      className="cand-card border-accent/30 bg-accent/5 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="m-0 text-xs font-semibold uppercase tracking-wider text-accent">
            {heading} · Bước {activeStep + 1}/{steps.length}
          </p>
          <h2 className="m-0 text-sm font-semibold text-fg">{current.title}</h2>
          <p className="m-0 text-xs leading-relaxed text-muted">{current.description}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            className="px-2.5 py-1 text-xs"
            onClick={handleDismiss}
          >
            Bỏ qua
          </Button>
          {isLast ? (
            <Button
              type="button"
              variant="primary"
              className="px-3 py-1 text-xs"
              onClick={handleDismiss}
            >
              Hoàn tất
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              className="px-3 py-1 text-xs"
              onClick={() => setActiveStep((prev) => Math.min(prev + 1, steps.length - 1))}
            >
              Tiếp theo
            </Button>
          )}
        </div>
      </div>

      <div className="mt-3 flex gap-1.5" role="group" aria-label="Các bước hướng dẫn">
        {steps.map((step, idx) => (
          <button
            key={step.title}
            type="button"
            aria-label={`Chuyển đến bước ${idx + 1}/${steps.length}`}
            aria-current={idx === activeStep ? 'step' : undefined}
            onClick={() => setActiveStep(idx)}
            className={`h-1.5 flex-1 cursor-pointer rounded-full transition-colors ${
              idx <= activeStep ? 'bg-accent' : 'bg-border'
            }`}
          />
        ))}
      </div>
    </aside>
  );
}

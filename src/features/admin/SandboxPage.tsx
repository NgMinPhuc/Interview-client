import { useId, useMemo, useState } from 'react';
import { Badge, Button, TerminalWindow, type BadgeTone } from '../../ui';

type PolicyDecision = 'ADVANCE' | 'PROBE' | 'DIAGNOSE' | 'SWITCH';

interface DecisionResult {
  action: PolicyDecision;
  tone: BadgeTone;
  headline: string;
  explanation: string;
}

interface FeatureFlag {
  id: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
}

const FEATURE_FLAGS: FeatureFlag[] = [
  {
    id: 'g1_off_topic',
    label: 'G1 Off-Topic Guard',
    description: 'Detects off-topic tangents and prompt-injection attempts before L1 rubric grading.',
    defaultEnabled: true,
  },
  {
    id: 'g2_cv_grounding',
    label: 'G2 CV Grounding Guard',
    description: 'Cross-checks candidate claims against parsed CV experience to calibrate follow-up depth.',
    defaultEnabled: true,
  },
  {
    id: 'l3_verifier',
    label: 'L3 Cross-Family Entailment Verifier',
    description: 'Validates drafted KB question cards with a separate model family before publishing.',
    defaultEnabled: true,
  },
  {
    id: 'auto_revise',
    label: 'Auto-Revise Unsupported Nuggets',
    description: 'Automatically runs one corrective rewrite pass on cards that fail initial L3 entailment.',
    defaultEnabled: true,
  },
  {
    id: 'strict_citation',
    label: 'Strict Citation Mode',
    description: 'Requires verbatim ParadeDB chunk IDs on every rubric criterion before serving a card.',
    defaultEnabled: false,
  },
];

function buildDefaultFlagState(): Record<string, boolean> {
  return Object.fromEntries(FEATURE_FLAGS.map((flag) => [flag.id, flag.defaultEnabled]));
}

/** Compute unnormalized Beta kernel f(x) = x^(a-1) * (1-x)^(b-1) safely in log-space. */
function betaCurvePoints(alpha: number, beta: number, samples = 80): Array<{ x: number; yNorm: number }> {
  const raw: Array<{ x: number; logVal: number }> = [];
  for (let i = 0; i <= samples; i++) {
    const x = 0.01 + (i / samples) * 0.98;
    const logVal = (alpha - 1) * Math.log(x) + (beta - 1) * Math.log(1 - x);
    raw.push({ x, logVal });
  }
  const maxLog = Math.max(...raw.map((p) => p.logVal));
  return raw.map((p) => ({
    x: p.x,
    yNorm: Math.exp(p.logVal - maxLog),
  }));
}

function computePolicyDecision(posteriorMean: number, tau: number, turnScore: number): DecisionResult {
  if (posteriorMean >= Math.max(0.72, tau) && turnScore >= 75) {
    return {
      action: 'ADVANCE',
      tone: 'accent',
      headline: 'Promote difficulty or advance to next skill node',
      explanation: `Posterior mastery (${(posteriorMean * 100).toFixed(1)}%) clears rerank threshold τ (${tau.toFixed(2)}) with strong turn score (${turnScore}/100).`,
    };
  }
  if (turnScore < 35 && posteriorMean < 0.42) {
    return {
      action: 'SWITCH',
      tone: 'danger',
      headline: 'Pivot to an adjacent foundational skill',
      explanation: `Low turn score (${turnScore}/100) and depressed posterior (${(posteriorMean * 100).toFixed(1)}%) indicate high frustration risk; switch topic to preserve signal.`,
    };
  }
  if (turnScore < 60 || posteriorMean < tau) {
    return {
      action: 'DIAGNOSE',
      tone: 'warn',
      headline: 'Issue a targeted diagnostic follow-up',
      explanation: `Mastery confidence (${(posteriorMean * 100).toFixed(1)}%) or turn score (${turnScore}/100) sits below τ (${tau.toFixed(2)}); narrow scope to isolate the knowledge gap.`,
    };
  }
  return {
    action: 'PROBE',
    tone: 'accent',
    headline: 'Deepen current topic with a production constraint',
    explanation: `Candidate shows solid progress (${turnScore}/100) near posterior mean ${(posteriorMean * 100).toFixed(1)}%; probe edge cases before advancing.`,
  };
}

function BetaDistributionSvg({
  alphaPost,
  betaPost,
  posteriorMean,
  tau,
}: {
  alphaPost: number;
  betaPost: number;
  posteriorMean: number;
  tau: number;
}) {
  const gradId = useId();
  const width = 560;
  const height = 210;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const { linePath, areaPath } = useMemo(() => {
    const pts = betaCurvePoints(alphaPost, betaPost, 80);
    const coords = pts.map((p) => ({
      x: padLeft + p.x * plotW,
      y: baselineY - p.yNorm * (plotH - 8),
    }));
    const first = coords[0]!;
    const last = coords[coords.length - 1]!;
    const line = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
    return { linePath: line, areaPath: area };
  }, [alphaPost, betaPost, baselineY, plotH, plotW]);

  const meanX = padLeft + posteriorMean * plotW;
  const tauX = padLeft + tau * plotW;
  const xTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <svg
      role="img"
      aria-label={`Beta posterior distribution curve with alpha ${alphaPost.toFixed(2)}, beta ${betaPost.toFixed(2)}, posterior mean ${(posteriorMean * 100).toFixed(1)} percent`}
      viewBox={`0 0 ${width} ${height}`}
      className="h-52 w-full overflow-visible"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#818cf8" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#818cf8" stopOpacity="0.03" />
        </linearGradient>
      </defs>

      {/* Gridlines */}
      {[0, 0.5, 1].map((ratio) => {
        const y = baselineY - ratio * (plotH - 8);
        return (
          <line
            key={ratio}
            x1={padLeft}
            y1={y}
            x2={width - padRight}
            y2={y}
            stroke="#2c303b"
            strokeDasharray={ratio === 0 ? undefined : '3 3'}
            strokeWidth="1"
          />
        );
      })}

      {/* Curve fill + stroke */}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke="#818cf8" strokeWidth="2.5" strokeLinejoin="round" />

      {/* Rerank threshold τ marker */}
      <line
        x1={tauX}
        y1={padTop}
        x2={tauX}
        y2={baselineY}
        stroke="#fbbf24"
        strokeDasharray="4 3"
        strokeWidth="1.5"
      />
      <text
        x={Math.min(width - padRight - 14, Math.max(padLeft + 14, tauX))}
        y={padTop - 5}
        textAnchor="middle"
        fill="#fbbf24"
        fontSize="10"
        fontFamily="var(--font-mono)"
      >
        τ={tau.toFixed(2)}
      </text>

      {/* Posterior mean μ marker */}
      <line
        x1={meanX}
        y1={padTop + 10}
        x2={meanX}
        y2={baselineY}
        stroke="#34d399"
        strokeWidth="2"
      />
      <circle cx={meanX} cy={padTop + 10} r="4" fill="#34d399" />
      <text
        x={Math.min(width - padRight - 28, Math.max(padLeft + 28, meanX))}
        y={padTop + 26}
        textAnchor="middle"
        fill="#34d399"
        fontSize="10"
        fontWeight="600"
        fontFamily="var(--font-mono)"
      >
        μ={posteriorMean.toFixed(2)}
      </text>

      {/* X-axis ticks */}
      {xTicks.map((tick) => {
        const x = padLeft + tick * plotW;
        return (
          <text
            key={tick}
            x={x}
            y={height - 8}
            textAnchor="middle"
            fill="#8b91a1"
            fontSize="10"
            fontFamily="var(--font-mono)"
          >
            {tick.toFixed(2)}
          </text>
        );
      })}
    </svg>
  );
}

/** Policy & Guardrail Lab (`/admin/sandbox`): interactive Beta-policy simulator and local guardrail feature toggles. */
export function SandboxPage() {
  const [alpha, setAlpha] = useState(3);
  const [beta, setBeta] = useState(2);
  const [tau, setTau] = useState(0.65);
  const [turnScore, setTurnScore] = useState(72);
  const [flags, setFlags] = useState<Record<string, boolean>>(buildDefaultFlagState);

  const alphaPost = alpha + turnScore / 100;
  const betaPost = beta + (1 - turnScore / 100);
  const posteriorMean = alphaPost / (alphaPost + betaPost);
  const posteriorStd = Math.sqrt(
    (alphaPost * betaPost) / (Math.pow(alphaPost + betaPost, 2) * (alphaPost + betaPost + 1)),
  );
  const decision = computePolicyDecision(posteriorMean, tau, turnScore);

  const enabledCount = Object.values(flags).filter(Boolean).length;

  function toggleFlag(id: string) {
    setFlags((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleResetFlags() {
    setFlags(buildDefaultFlagState());
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge tone="warn">FE Preview</Badge>
          <p className="m-0 font-sans text-xs text-muted">
            Interactive sandbox for testing Beta-policy adaptive questioning and toggling local guardrail controls.
          </p>
        </div>
        <span className="font-mono text-xs text-accent">Beta-Binomial Policy v2</span>
      </div>

      {/* Beta-Policy & Rerank Threshold Simulator */}
      <TerminalWindow
        title="Beta-Policy & Rerank Threshold Simulator"
        as="h2"
        actions={<span className="font-mono text-xs text-muted">f(x) ∝ x^(α&apos;-1)(1-x)^(β&apos;-1)</span>}
      >
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-4 lg:col-span-5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-alpha" className="font-sans font-medium text-fg">
                  Mastery Prior α
                </label>
                <span className="font-mono font-semibold text-accent tabular-nums">{alpha.toFixed(1)}</span>
              </div>
              <input
                id="slider-alpha"
                type="range"
                min={1}
                max={10}
                step={0.5}
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                className="w-full accent-accent cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-beta" className="font-sans font-medium text-fg">
                  Failure Prior β
                </label>
                <span className="font-mono font-semibold text-accent tabular-nums">{beta.toFixed(1)}</span>
              </div>
              <input
                id="slider-beta"
                type="range"
                min={1}
                max={10}
                step={0.5}
                value={beta}
                onChange={(e) => setBeta(Number(e.target.value))}
                className="w-full accent-accent cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-tau" className="font-sans font-medium text-fg">
                  Rerank Threshold τ
                </label>
                <span className="font-mono font-semibold text-warn tabular-nums">{tau.toFixed(2)}</span>
              </div>
              <input
                id="slider-tau"
                type="range"
                min={0.3}
                max={0.95}
                step={0.05}
                value={tau}
                onChange={(e) => setTau(Number(e.target.value))}
                className="w-full accent-warn cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-score" className="font-sans font-medium text-fg">
                  Current Turn Score
                </label>
                <span className="font-mono font-semibold text-green tabular-nums">{turnScore} / 100</span>
              </div>
              <input
                id="slider-score"
                type="range"
                min={0}
                max={100}
                step={1}
                value={turnScore}
                onChange={(e) => setTurnScore(Number(e.target.value))}
                className="w-full accent-green cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="border-2 border-border bg-bg p-2.5">
                <span className="block font-sans text-[11px] uppercase tracking-wider text-muted">
                  Posterior Mean μ
                </span>
                <span className="mt-1 block font-mono text-base font-bold text-green tabular-nums">
                  {(posteriorMean * 100).toFixed(1)}%
                </span>
              </div>
              <div className="border-2 border-border bg-bg p-2.5">
                <span className="block font-sans text-[11px] uppercase tracking-wider text-muted">
                  Uncertainty σ
                </span>
                <span className="mt-1 block font-mono text-base font-bold text-fg tabular-nums">
                  ±{(posteriorStd * 100).toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          {/* Live Curve + Decision */}
          <div className="space-y-4 lg:col-span-7">
            <div className="border-2 border-border bg-bg p-4">
              <BetaDistributionSvg
                alphaPost={alphaPost}
                betaPost={betaPost}
                posteriorMean={posteriorMean}
                tau={tau}
              />
            </div>

            <div
              aria-live="polite"
              aria-label="Next policy decision"
              className="space-y-2 border-2 border-border bg-bg p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-sans text-xs font-semibold uppercase tracking-wider text-muted">
                  Next Policy Decision
                </span>
                <Badge tone={decision.tone}>{decision.action}</Badge>
              </div>
              <p className="m-0 font-sans text-sm font-semibold text-fg">{decision.headline}</p>
              <p className="m-0 font-sans text-xs text-muted">{decision.explanation}</p>
            </div>
          </div>
        </div>
      </TerminalWindow>

      {/* System Feature Flags & Guardrail Controls */}
      <TerminalWindow
        title="System Feature Flags & Guardrail Controls"
        as="h2"
        actions={
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-muted tabular-nums">
              {enabledCount}/{FEATURE_FLAGS.length} active
            </span>
            <Button variant="ghost" className="px-3 py-1 text-xs" onClick={handleResetFlags}>
              Reset defaults
            </Button>
          </div>
        }
      >
        <ul className="m-0 list-none space-y-3 p-0">
          {FEATURE_FLAGS.map((flag) => {
            const enabled = Boolean(flags[flag.id]);
            return (
              <li
                key={flag.id}
                className="flex flex-wrap items-center justify-between gap-4 border-2 border-border bg-bg p-3.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="m-0 font-sans text-sm font-semibold text-fg">{flag.label}</p>
                  <p className="m-0 font-sans text-xs text-muted">{flag.description}</p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={flag.label}
                  onClick={() => toggleFlag(flag.id)}
                  className={`inline-flex cursor-pointer items-center gap-2 border-2 px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                    enabled
                      ? 'border-green bg-green/15 text-green'
                      : 'border-border bg-elevated text-muted hover:border-border-strong'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-2 w-2 ${enabled ? 'bg-green' : 'bg-border-strong'}`}
                  />
                  <span>{enabled ? 'ENABLED' : 'DISABLED'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </TerminalWindow>
    </div>
  );
}

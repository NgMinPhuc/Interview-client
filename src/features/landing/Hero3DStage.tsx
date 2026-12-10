import { Suspense, lazy, useState } from 'react';
import type { PipelineStage } from './Hero3DCanvas';

const Hero3DCanvas = lazy(() => import('./Hero3DCanvas'));

interface Hero3DStageProps {
  theme: 'light' | 'dark';
  activeStage: PipelineStage;
  onSelectStage: (stage: PipelineStage) => void;
}

const STAGE_ITEMS: Array<{ id: PipelineStage; code: string; label: string }> = [
  { id: 'cv', code: '01', label: 'CV & JD' },
  { id: 'interview', code: '02', label: 'Phỏng vấn' },
  { id: 'rag', code: '03', label: 'Chấm RAG' },
];

function canRunWebGL3D(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;

  const cores = navigator.hardwareConcurrency;
  if (typeof cores === 'number' && cores > 0 && cores <= 2) return false;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function Hero3DStaticFallback({ activeStage }: { activeStage: PipelineStage }) {
  return (
    <div
      data-testid="hero-3d-fallback"
      className="flex h-full w-full items-center justify-center px-4"
      aria-hidden="true"
    >
      <svg viewBox="0 0 460 180" className="h-full max-h-44 w-full max-w-md" fill="none">
        <defs>
          <linearGradient id="mt-pipe-grad" x1="60" y1="90" x2="400" y2="90" gradientUnits="userSpaceOnUse">
            <stop stopColor="#60a5fa" stopOpacity="0.8" />
            <stop offset="0.5" stopColor="#818cf8" stopOpacity="0.9" />
            <stop offset="1" stopColor="#34d399" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        {/* Connecting pipeline arcs */}
        <path
          d="M115 90 Q172 42 230 90 T345 90"
          stroke="url(#mt-pipe-grad)"
          strokeWidth="2.5"
          strokeDasharray="6 5"
        />

        {/* Node 1: CV & JD */}
        <g opacity={activeStage === 'cv' ? 1 : 0.72}>
          <rect
            x="48"
            y="50"
            width="64"
            height="80"
            rx="10"
            fill="#1e3a8a"
            fillOpacity="0.55"
            stroke="#60a5fa"
            strokeWidth={activeStage === 'cv' ? 2.5 : 1.5}
          />
          <line x1="62" y1="74" x2="98" y2="74" stroke="#bfdbfe" strokeWidth="3" strokeLinecap="round" />
          <line x1="62" y1="90" x2="92" y2="90" stroke="#93c5fd" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="62" y1="106" x2="86" y2="106" stroke="#60a5fa" strokeWidth="2.5" strokeLinecap="round" />
        </g>

        {/* Node 2: Adaptive Interview Core */}
        <g opacity={activeStage === 'interview' ? 1 : 0.78}>
          <circle
            cx="230"
            cy="90"
            r="44"
            stroke="#818cf8"
            strokeOpacity="0.45"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <polygon
            points="230,52 263,71 263,109 230,128 197,109 197,71"
            fill="#3730a3"
            fillOpacity="0.7"
            stroke="#a5b4fc"
            strokeWidth={activeStage === 'interview' ? 2.5 : 1.5}
          />
          <circle cx="230" cy="90" r="10" fill="#c7d2fe" />
        </g>

        {/* Node 3: Grounded RAG Citation */}
        <g opacity={activeStage === 'rag' ? 1 : 0.72}>
          <polygon
            points="380,50 412,90 380,130 348,90"
            fill="#065f46"
            fillOpacity="0.7"
            stroke="#34d399"
            strokeWidth={activeStage === 'rag' ? 2.5 : 1.5}
          />
          <path
            d="M368 90 L377 99 L394 81"
            stroke="#a7f3d0"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    </div>
  );
}

export function Hero3DStage({ theme, activeStage, onSelectStage }: Hero3DStageProps) {
  const [enable3D, setEnable3D] = useState<boolean>(() => canRunWebGL3D());

  return (
    <div className="relative overflow-hidden rounded-xl border border-white/10 bg-slate-950/60">
      <div className="h-44 w-full sm:h-52">
        {enable3D ? (
          <Suspense fallback={<Hero3DStaticFallback activeStage={activeStage} />}>
            <Hero3DCanvas
              theme={theme}
              activeStage={activeStage}
              onFallback={() => setEnable3D(false)}
            />
          </Suspense>
        ) : (
          <Hero3DStaticFallback activeStage={activeStage} />
        )}
      </div>

      {/* Stage selector overlay */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-950/75 px-3 py-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
          {enable3D ? '3D PIPELINE · INTERACTIVE' : 'PIPELINE OVERVIEW'}
        </span>
        <div className="flex items-center gap-1" role="group" aria-label="Pipeline stages">
          {STAGE_ITEMS.map((item) => {
            const isActive = activeStage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectStage(item.id)}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors ${
                  isActive
                    ? 'bg-blue-500/25 text-blue-200 ring-1 ring-blue-400/50'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                {item.code} {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

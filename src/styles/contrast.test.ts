import { describe, expect, it } from 'vitest';

type Rgb = [number, number, number];

function parseThemeTokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) {
    throw new Error(`Selector not found in index.css: ${selector}`);
  }
  const end = css.indexOf('}', start);
  const block = css.slice(start, end);
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/(--[a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    tokens[match[1]!] = match[2]!;
  }
  return tokens;
}

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blend(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return [
    Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
    Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
    Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
  ];
}

function relativeLuminance([r, g, b]: Rgb): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(c1: Rgb, c2: Rgb): number {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const fsModule = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
  readFileSync: (path: string, encoding: 'utf8') => string;
};
const css = readFileSync('src/styles/index.css', 'utf8');
const THEME_SELECTORS = [
  ':root',
  '.candidate-shell',
  ".candidate-shell[data-theme='dark']",
  '.admin-shell',
] as const;

const TEXT_TOKENS = ['--px-fg', '--px-muted', '--px-accent', '--px-green', '--px-warn', '--px-danger'] as const;
const SURFACE_TOKENS = ['--px-bg', '--px-surface', '--px-elevated'] as const;
const TINT_TOKENS = ['--px-accent', '--px-green', '--px-warn', '--px-danger'] as const;

describe('B14: theme token contrast ratios (>= 4.5:1)', () => {
  for (const selector of THEME_SELECTORS) {
    it(`${selector} meets 4.5:1 for all text tokens on surfaces, tints, and on-accent`, () => {
      const tokens = parseThemeTokens(css, selector);

      for (const fg of TEXT_TOKENS) {
        for (const bg of SURFACE_TOKENS) {
          const ratio = contrastRatio(hexToRgb(tokens[fg]!), hexToRgb(tokens[bg]!));
          expect(ratio, `${selector}: ${fg} (${tokens[fg]}) on ${bg} (${tokens[bg]})`).toBeGreaterThanOrEqual(4.5);
        }
      }

      const onAccentRatio = contrastRatio(
        hexToRgb(tokens['--px-on-accent']!),
        hexToRgb(tokens['--px-accent']!),
      );
      expect(
        onAccentRatio,
        `${selector}: --px-on-accent (${tokens['--px-on-accent']}) on --px-accent (${tokens['--px-accent']})`,
      ).toBeGreaterThanOrEqual(4.5);

      for (const tok of TINT_TOKENS) {
        const tintedBg = blend(hexToRgb(tokens[tok]!), hexToRgb(tokens['--px-surface']!), 0.12);
        const ratio = contrastRatio(hexToRgb(tokens[tok]!), tintedBg);
        expect(ratio, `${selector}: ${tok} on ${tok}/12 over surface`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

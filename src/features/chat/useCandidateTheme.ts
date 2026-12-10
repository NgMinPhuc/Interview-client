import { useCallback, useState } from 'react';

export type CandidateTheme = 'light' | 'dark';

const STORAGE_KEY = 'mockterm.candidate.theme';

function readInitialTheme(): CandidateTheme {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors in restricted environments.
  }
  return 'light';
}

export function useCandidateTheme() {
  const [theme, setTheme] = useState<CandidateTheme>(readInitialTheme);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: CandidateTheme = prev === 'light' ? 'dark' : 'light';
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  return { theme, toggleTheme };
}

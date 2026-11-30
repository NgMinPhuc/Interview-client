import { ApiError } from '../errors';

/** Injectable sources of time, ids and latency so mocks are deterministic in tests. */
export interface MockRuntime {
  latencyMs: number;
  now: () => Date;
  newId: (prefix: string) => string;
  /** When true (or returns true), mock deleteAccount fails with UNAVAILABLE to exercise retry UI. */
  simulateDeleteUnavailable?: boolean | (() => boolean);
}

export const DEFAULT_MOCK_LATENCY_MS = 300;

export function createRuntime(overrides: Partial<MockRuntime> = {}): MockRuntime {
  let counter = 0;
  return {
    latencyMs: DEFAULT_MOCK_LATENCY_MS,
    now: () => new Date(),
    newId: (prefix) => `${prefix}_${(++counter).toString().padStart(4, '0')}`,
    ...overrides,
  };
}

function abortError(): ApiError {
  return new ApiError('UNAVAILABLE', 'Request cancelled.');
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/** Resolves after `ms` (immediately when 0); rejects when the signal aborts. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

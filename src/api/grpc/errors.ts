import { Code, ConnectError } from '@connectrpc/connect';
import { ApiError, type ApiErrorCode } from '../errors';

const CODE_MAP: Partial<Record<Code, ApiErrorCode>> = {
  [Code.Unauthenticated]: 'UNAUTHENTICATED',
  [Code.PermissionDenied]: 'PERMISSION_DENIED',
  [Code.NotFound]: 'NOT_FOUND',
  [Code.InvalidArgument]: 'INVALID_ARGUMENT',
  [Code.FailedPrecondition]: 'INVALID_ARGUMENT',
  [Code.AlreadyExists]: 'ALREADY_EXISTS',
  [Code.Unavailable]: 'UNAVAILABLE',
  [Code.ResourceExhausted]: 'UNAVAILABLE',
  [Code.DeadlineExceeded]: 'UNAVAILABLE',
  [Code.Canceled]: 'UNAVAILABLE',
  [Code.Unimplemented]: 'UNIMPLEMENTED',
};

const FALLBACK_MESSAGES: Record<ApiErrorCode, string> = {
  UNAUTHENTICATED: 'Session expired. Sign in again.',
  PERMISSION_DENIED: 'You do not have access to this.',
  NOT_FOUND: 'Not found.',
  INVALID_ARGUMENT: 'The request was rejected. Check your input.',
  ALREADY_EXISTS: 'That already exists.',
  UNAVAILABLE: 'Server unreachable. Check your connection and retry.',
  UNIMPLEMENTED: 'chưa nối BE',
  INTERNAL: 'Server error. Try again in a moment.',
};

const NETWORK_ERROR_PATTERNS = [
  /failed to fetch/i,
  /load failed/i,
  /network ?error/i,
  /network request failed/i,
  /fetch failed/i,
];

function isNetworkError(e: unknown): boolean {
  const candidates: unknown[] = [e];
  if (e instanceof Error && 'cause' in e && e.cause) {
    candidates.push(e.cause);
  }
  for (const item of candidates) {
    if (item instanceof TypeError && NETWORK_ERROR_PATTERNS.some((re) => re.test(item.message))) {
      return true;
    }
    if (item instanceof ConnectError && (item.code === Code.Internal || item.code === Code.Unknown)) {
      if (NETWORK_ERROR_PATTERNS.some((re) => re.test(item.rawMessage))) {
        return true;
      }
    }
  }
  return false;
}

/** Map any thrown value to ApiError. Internal server detail is never surfaced. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (isNetworkError(e)) {
    return new ApiError('UNAVAILABLE', FALLBACK_MESSAGES.UNAVAILABLE);
  }
  const err = ConnectError.from(e);
  if (err.code === Code.ResourceExhausted) {
    return new ApiError('UNAVAILABLE', 'Too many requests. Please wait a minute and try again.');
  }
  const code = CODE_MAP[err.code] ?? 'INTERNAL';
  const detail = err.rawMessage.trim();
  const userSafe = code === 'INTERNAL' || code === 'UNAVAILABLE' || !detail;
  return new ApiError(code, userSafe ? FALLBACK_MESSAGES[code] : detail);
}

export async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw toApiError(e);
  }
}

export async function* callStream<T>(source: () => AsyncIterable<T>): AsyncIterable<T> {
  try {
    yield* source();
  } catch (e) {
    throw toApiError(e);
  }
}

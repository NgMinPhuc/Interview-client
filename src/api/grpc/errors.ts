import { Code, ConnectError } from '@connectrpc/connect';
import { ApiError, type ApiErrorCode } from '../errors';

const CODE_MAP: Partial<Record<Code, ApiErrorCode>> = {
  [Code.Unauthenticated]: 'UNAUTHENTICATED',
  [Code.PermissionDenied]: 'PERMISSION_DENIED',
  [Code.NotFound]: 'NOT_FOUND',
  [Code.InvalidArgument]: 'INVALID_ARGUMENT',
  [Code.FailedPrecondition]: 'FAILED_PRECONDITION',
  [Code.Aborted]: 'ABORTED',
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
  FAILED_PRECONDITION: 'This action cannot be completed right now because a required step is not ready.',
  ABORTED: 'Another request is already in progress. Please wait and try again.',
  ALREADY_EXISTS: 'That already exists.',
  UNAVAILABLE: 'Server unreachable. Check your connection and retry.',
  UNIMPLEMENTED: 'Not connected to backend.',
  INTERNAL: 'Server error. Try again in a moment.',
};

const DAILY_CAP_PATTERN = /\b(daily|today|tomorrow|cap|quota|24\s*h(?:ours?)?)\b/i;

function hasErrorReason(err: ConnectError, reason: string): boolean {
  if (err.rawMessage.includes(reason)) return true;
  if (err.metadata.get('reason') === reason) return true;
  const decoder = new TextDecoder();
  for (const detail of err.details) {
    if ('value' in detail && detail.value instanceof Uint8Array) {
      if (decoder.decode(detail.value).includes(reason)) return true;
    }
  }
  return false;
}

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
  if (hasErrorReason(err, 'ACCOUNT_CREATED_LOGIN_FAILED')) {
    return new ApiError(
      CODE_MAP[err.code] ?? 'INTERNAL',
      'Your account was created, but automatic sign-in failed. Please sign in on the login page.',
      'ACCOUNT_CREATED_LOGIN_FAILED',
    );
  }
  if (err.code === Code.ResourceExhausted) {
    if (DAILY_CAP_PATTERN.test(err.rawMessage)) {
      return new ApiError('UNAVAILABLE', 'You have reached the daily limit. Please try again tomorrow.');
    }
    return new ApiError('UNAVAILABLE', 'Too many requests. Please wait a minute and try again.');
  }
  if (err.code === Code.Aborted) {
    const detail = err.rawMessage.trim();
    if (/suggest/i.test(detail)) {
      return new ApiError(
        'ABORTED',
        'Suggestions are already being prepared. Please wait for the current run to finish.',
      );
    }
    return new ApiError('ABORTED', detail || FALLBACK_MESSAGES.ABORTED);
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

export type ApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'INVALID_ARGUMENT'
  | 'FAILED_PRECONDITION'
  | 'ABORTED'
  | 'ALREADY_EXISTS'
  | 'UNAVAILABLE'
  | 'UNIMPLEMENTED'
  | 'INTERNAL';

/** Typed error thrown by every Api port; the only error type UI code should handle. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly reason?: string;

  constructor(code: ApiErrorCode, message: string, reason?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.reason = reason;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

/** Actionable, user-safe message for any thrown value. */
export function describeError(e: unknown): string {
  if (isApiError(e)) return e.message;
  return 'Đã xảy ra lỗi. Vui lòng thử lại.';
}

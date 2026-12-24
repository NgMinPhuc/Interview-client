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
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
  PERMISSION_DENIED: 'Bạn không có quyền thực hiện thao tác này.',
  NOT_FOUND: 'Không tìm thấy dữ liệu yêu cầu.',
  INVALID_ARGUMENT: 'Thông tin không hợp lệ. Vui lòng kiểm tra lại.',
  FAILED_PRECONDITION: 'Không thể thực hiện thao tác này lúc này vì bước trước chưa sẵn sàng.',
  ABORTED: 'Một yêu cầu khác đang được xử lý. Vui lòng chờ và thử lại.',
  ALREADY_EXISTS: 'Dữ liệu này đã tồn tại.',
  UNAVAILABLE: 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.',
  UNIMPLEMENTED: 'Tính năng chưa được kết nối tới máy chủ.',
  INTERNAL: 'Lỗi máy chủ. Vui lòng thử lại sau giây lát.',
};

const DAILY_CAP_PATTERN = /\b(daily|today|tomorrow|cap|quota|24\s*h(?:ours?)?)\b/i;

export function hasErrorReason(err: ConnectError, reason: string): boolean {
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

/** True when UNAUTHENTICATED means wrong email/password rather than an expired/invalid token. */
export function isCredentialRejection(err: ConnectError): boolean {
  if (err.code !== Code.Unauthenticated) return false;
  if (hasErrorReason(err, 'INVALID_CREDENTIALS')) return true;
  return /invalid email or password|wrong password|incorrect password/i.test(err.rawMessage);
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

/** Map any thrown value to ApiError. Internal or raw English server detail is never surfaced. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (isNetworkError(e)) {
    return new ApiError('UNAVAILABLE', FALLBACK_MESSAGES.UNAVAILABLE);
  }
  const err = ConnectError.from(e);
  const detail = err.rawMessage.trim();
  if (hasErrorReason(err, 'ACCOUNT_CREATED_LOGIN_FAILED')) {
    return new ApiError(
      CODE_MAP[err.code] ?? 'INTERNAL',
      'Tài khoản đã được tạo, nhưng đăng nhập tự động thất bại. Vui lòng đăng nhập ở trang đăng nhập.',
      'ACCOUNT_CREATED_LOGIN_FAILED',
    );
  }
  if (/account has been deleted/i.test(detail)) {
    return new ApiError(CODE_MAP[err.code] ?? 'INTERNAL', 'Tài khoản này đã bị xóa.');
  }
  if (err.code === Code.ResourceExhausted) {
    if (DAILY_CAP_PATTERN.test(detail)) {
      return new ApiError('UNAVAILABLE', 'Bạn đã đạt giới hạn sử dụng trong ngày. Vui lòng thử lại vào ngày mai.');
    }
    return new ApiError('UNAVAILABLE', 'Bạn thao tác quá nhanh. Vui lòng chờ một phút rồi thử lại.');
  }
  if (err.code === Code.Aborted) {
    if (/suggest/i.test(detail)) {
      return new ApiError(
        'ABORTED',
        'Hệ thống đang tạo gợi ý. Vui lòng chờ lượt hiện tại hoàn tất.',
      );
    }
    if (/version|concurrent|state|stale|conflict/i.test(detail)) {
      return new ApiError('ABORTED', 'Trạng thái phiên đã thay đổi ở cửa sổ khác. Vui lòng tải lại.');
    }
    return new ApiError('ABORTED', FALLBACK_MESSAGES.ABORTED);
  }
  if (err.code === Code.Unauthenticated) {
    if (isCredentialRejection(err)) {
      return new ApiError('UNAUTHENTICATED', 'Email hoặc mật khẩu không đúng.');
    }
    if (/superseded/i.test(detail) || hasErrorReason(err, 'TOKEN_SUPERSEDED')) {
      return new ApiError('UNAUTHENTICATED', 'Phiên đăng nhập đã bị thay thế. Vui lòng đăng nhập lại.');
    }
    if (/missing or invalid credentials/i.test(detail)) {
      return new ApiError('UNAUTHENTICATED', 'Thông tin xác thực thiếu hoặc không hợp lệ. Vui lòng đăng nhập lại.');
    }
    return new ApiError('UNAUTHENTICATED', FALLBACK_MESSAGES.UNAUTHENTICATED);
  }
  if (err.code === Code.AlreadyExists) {
    if (/email/i.test(detail) || hasErrorReason(err, 'EMAIL_ALREADY_EXISTS')) {
      return new ApiError('ALREADY_EXISTS', 'Email này đã được đăng ký.');
    }
    return new ApiError('ALREADY_EXISTS', FALLBACK_MESSAGES.ALREADY_EXISTS);
  }
  if (err.code === Code.PermissionDenied) {
    if (/locked|suspended|disabled|inactive/i.test(detail) || hasErrorReason(err, 'ACCOUNT_SUSPENDED')) {
      return new ApiError('PERMISSION_DENIED', 'Tài khoản của bạn đã bị khóa.');
    }
    if (/last (?:active )?admin/i.test(detail) || hasErrorReason(err, 'LAST_ACTIVE_ADMIN')) {
      return new ApiError('PERMISSION_DENIED', 'Không thể thay đổi vì đây là quản trị viên cuối cùng.');
    }
    if (
      /own role|own status|own account|yourself/i.test(detail) ||
      hasErrorReason(err, 'CANNOT_CHANGE_OWN_ROLE') ||
      hasErrorReason(err, 'CANNOT_DISABLE_OWN_ACCOUNT')
    ) {
      return new ApiError('PERMISSION_DENIED', 'Bạn không thể tự thay đổi quyền hoặc trạng thái của chính mình.');
    }
    return new ApiError('PERMISSION_DENIED', FALLBACK_MESSAGES.PERMISSION_DENIED);
  }
  if (err.code === Code.FailedPrecondition) {
    if (/completed|already ended|not active|closed/i.test(detail)) {
      return new ApiError('FAILED_PRECONDITION', 'Phiên phỏng vấn này đã kết thúc.');
    }
    if (/no.*skill|known skill|matching skill|kb/i.test(detail)) {
      return new ApiError('FAILED_PRECONDITION', 'Không tìm thấy kỹ năng nào khớp với ngân hàng câu hỏi.');
    }
    if (/version|concurrent|state|stale|another window/i.test(detail)) {
      return new ApiError('FAILED_PRECONDITION', 'Trạng thái phiên đã thay đổi ở cửa sổ khác. Vui lòng tải lại.');
    }
    if (/last (?:active )?admin/i.test(detail) || hasErrorReason(err, 'LAST_ACTIVE_ADMIN')) {
      return new ApiError('FAILED_PRECONDITION', 'Không thể thay đổi vì đây là quản trị viên cuối cùng.');
    }
    return new ApiError('FAILED_PRECONDITION', FALLBACK_MESSAGES.FAILED_PRECONDITION);
  }
  if (err.code === Code.NotFound) {
    if (/\bcv\b/i.test(detail)) {
      return new ApiError('NOT_FOUND', 'Không tìm thấy CV.');
    }
    if (/\bjd\b|job description/i.test(detail)) {
      return new ApiError('NOT_FOUND', 'Không tìm thấy mô tả công việc (JD).');
    }
    if (/session/i.test(detail)) {
      return new ApiError('NOT_FOUND', 'Không tìm thấy phiên phỏng vấn.');
    }
    return new ApiError('NOT_FOUND', FALLBACK_MESSAGES.NOT_FOUND);
  }
  if (err.code === Code.InvalidArgument) {
    if (/email.*(?:long|length|max|exceed|255|100)|(?:long|length|max|exceed).*email/i.test(detail)) {
      return new ApiError('INVALID_ARGUMENT', 'Email quá dài. Vui lòng dùng địa chỉ email ngắn hơn.');
    }
    if (/(?:display.?name|full.?name|\bname\b).*(?:long|length|max|exceed|100|255)|(?:long|length|max|exceed).*(?:display.?name|full.?name|\bname\b)/i.test(detail)) {
      return new ApiError('INVALID_ARGUMENT', 'Họ tên quá dài. Vui lòng rút gọn họ tên.');
    }
    if (/email.*format|invalid.*email|malformed.*email/i.test(detail) || hasErrorReason(err, 'INVALID_EMAIL')) {
      return new ApiError('INVALID_ARGUMENT', 'Định dạng email không hợp lệ.');
    }
    if (/password/i.test(detail) || hasErrorReason(err, 'WEAK_PASSWORD')) {
      return new ApiError(
        'INVALID_ARGUMENT',
        'Mật khẩu chưa đạt yêu cầu (tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số).',
      );
    }
    if (/cv.*(?:empty|no text|extract)|(?:empty|no text|extract).*cv/i.test(detail)) {
      return new ApiError('INVALID_ARGUMENT', 'CV không có nội dung văn bản hoặc không thể đọc được.');
    }
    if (/answer.*(?:long|length|max|exceed)|(?:long|length|max|exceed).*answer/i.test(detail)) {
      return new ApiError('INVALID_ARGUMENT', 'Câu trả lời quá dài. Vui lòng rút gọn rồi gửi lại.');
    }
    if (/no.*skill|known skill|matching skill/i.test(detail)) {
      return new ApiError('INVALID_ARGUMENT', 'Không tìm thấy kỹ năng nào khớp với ngân hàng câu hỏi.');
    }
    return new ApiError('INVALID_ARGUMENT', FALLBACK_MESSAGES.INVALID_ARGUMENT);
  }
  const code = CODE_MAP[err.code] ?? 'INTERNAL';
  return new ApiError(code, FALLBACK_MESSAGES[code]);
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

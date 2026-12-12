import { API_ERROR_CODES, type ApiErrorCode } from '../../../lib/contracts';

/** 可预期的业务错误：带 HTTP 状态与稳定错误码 */
export class AppError extends Error {
  readonly code: ApiErrorCode | string;
  readonly status: number;

  constructor(code: ApiErrorCode | string, message: string, status = 500) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** 把未知异常收敛成 AppError，避免每个 handler 各自判断 */
export function toAppError(error: unknown, fallbackCode: string = API_ERROR_CODES.internal): AppError {
  if (isAppError(error)) return error;
  // 未知异常不把内部 message 暴露给客户端，只记录到日志
  return new AppError(fallbackCode, '服务暂时不可用，请稍后重试。', 500);
}

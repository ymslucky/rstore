/**
 * 客户端与服务端共享的契约：文件模型、错误信封、限额。
 * 只放「事实」，不放实现；这是 limits / 错误码的唯一事实源。
 */

export type FileMeta = {
  name: string;
  size: number;
  type: string;
  uploadedAt: number;
  etag?: string;
};

export type FileItem = FileMeta & { key: string };

export type ApiFailure = { error: { code: string; message: string } };

/** 服务端下发、客户端展示与预校验共用的限额 */
export type FileLimits = {
  /** 直传允许的单文件上限 */
  maxFileBytes: number;
  /** 服务端中转允许的单文件上限 */
  maxProxyBytes: number;
  /** 单次列表最多返回的文件数 */
  maxList: number;
  /** 预签名地址有效期（秒） */
  uploadUrlTtlSeconds: number;
};

export const DEFAULT_FILE_LIMITS: FileLimits = {
  maxFileBytes: 24 * 1024 * 1024,
  maxProxyBytes: 4 * 1024 * 1024,
  maxList: 200,
  uploadUrlTtlSeconds: 600,
};

/** 错误码：客户端按码做行为判断，界面只展示 message */
export const API_ERROR_CODES = {
  invalidBody: 'INVALID_BODY',
  invalidKey: 'INVALID_KEY',
  invalidSize: 'INVALID_SIZE',
  fileTooLarge: 'FILE_TOO_LARGE',
  proxyTooLarge: 'FALLBACK_TOO_LARGE',
  emptyFile: 'EMPTY_FILE',
  uploadNotFound: 'UPLOAD_NOT_FOUND',
  fileNotFound: 'FILE_NOT_FOUND',
  presignFailed: 'PRESIGN_FAILED',
  presignUnsupported: 'PRESIGN_UNSUPPORTED',
  listFailed: 'LIST_FAILED',
  deleteFailed: 'DELETE_FAILED',
  completeFailed: 'COMPLETE_FAILED',
  downloadFailed: 'DOWNLOAD_FAILED',
  serverUploadFailed: 'SERVER_UPLOAD_FAILED',
  quotaExceeded: 'BLOB_QUOTA_EXCEEDED',
  rateLimited: 'BLOB_RATE_LIMITED',
  internal: 'INTERNAL_ERROR',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

/** 列表响应：文件 + 生效限额（客户端不再硬编码 24 MB / 4 MB） */
export type ListFilesResponse = {
  files: FileItem[];
  limits: FileLimits;
};

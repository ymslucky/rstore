/**
 * 客户端与服务端共享的契约：文件模型、错误信封、设置项与默认值。
 * 只放「事实」，不放实现；应用内设置以这里为默认值与校验边界。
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

/**
 * 应用内可配置项（保存在存储中，由界面修改）。
 * maxProxyBytes 为 0 表示关闭服务端中转兜底。
 */
export type AppSettings = {
  /** 直传允许的单文件上限 */
  maxFileBytes: number;
  /** 服务端中转允许的单文件上限；0 表示禁用中转 */
  maxProxyBytes: number;
  /** 单次列表最多返回的文件数 */
  maxList: number;
  /** 预签名地址有效期（秒） */
  uploadUrlTtlSeconds: number;
};

export type FileLimits = AppSettings;

export type SettingsResponse = { settings: AppSettings };

export const DEFAULT_SETTINGS: AppSettings = {
  maxFileBytes: 24 * 1024 * 1024,
  maxProxyBytes: 4 * 1024 * 1024,
  maxList: 200,
  uploadUrlTtlSeconds: 600,
};

/** 设置项的合法区间；前后端共用，避免各自写一套 */
export const SETTINGS_BOUNDS = {
  maxFileBytes: { min: 1024 * 1024, max: 25 * 1024 * 1024 },
  maxProxyBytes: { min: 0, max: 5 * 1024 * 1024 },
  maxList: { min: 1, max: 500 },
  uploadUrlTtlSeconds: { min: 60, max: 3600 },
} as const;

/** 错误码：客户端按码做行为判断，界面只展示 message */
export const API_ERROR_CODES = {
  invalidBody: 'INVALID_BODY',
  invalidKey: 'INVALID_KEY',
  invalidSize: 'INVALID_SIZE',
  invalidSettings: 'INVALID_SETTINGS',
  fileTooLarge: 'FILE_TOO_LARGE',
  proxyTooLarge: 'FALLBACK_TOO_LARGE',
  proxyDisabled: 'PROXY_DISABLED',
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
  settingsReadFailed: 'SETTINGS_READ_FAILED',
  settingsWriteFailed: 'SETTINGS_WRITE_FAILED',
  quotaExceeded: 'BLOB_QUOTA_EXCEEDED',
  rateLimited: 'BLOB_RATE_LIMITED',
  internal: 'INTERNAL_ERROR',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

/** 列表响应：文件 + 生效设置（客户端不再硬编码上限） */
export type ListFilesResponse = {
  files: FileItem[];
  limits: FileLimits;
};

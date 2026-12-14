/**
 * 客户端与服务端共享的契约：文件模型、错误信封、设置项、分页与预览上限。
 * 只放「事实」，不放实现。
 */

export type FileMeta = {
  name: string;
  size: number;
  type: string;
  uploadedAt: number;
  etag?: string;
};

export type FileItem = FileMeta & {
  key: string;
  /** 短时签名下载地址（列表接口返回，用于图片预览与下载，避免依赖 Cookie） */
  downloadUrl?: string;
};

export type ApiFailure = { error: { code: string; message: string } };

export type AppSettings = {
  maxFileBytes: number;
  maxProxyBytes: number;
  maxList: number;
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

export const SETTINGS_BOUNDS = {
  maxFileBytes: { min: 1024 * 1024, max: 25 * 1024 * 1024 },
  maxProxyBytes: { min: 0, max: 5 * 1024 * 1024 },
  maxList: { min: 1, max: 500 },
  uploadUrlTtlSeconds: { min: 60, max: 3600 },
} as const;

/** 列表一页最多返回条数（也是服务端装配上限） */
export const LIST_PAGE_SIZE = 50;

/** 批量删除单次上限 */
export const BATCH_DELETE_MAX = 50;

/** 文本预览最多读取字节数 */
export const PREVIEW_MAX_BYTES = 256 * 1024;

/** 前端打包 ZIP 的总量上限（超过则禁止打包） */
export const ZIP_MAX_BYTES = 100 * 1024 * 1024;

/** S3 存储未单独配置时的默认单文件上限（500 MB） */
export const DEFAULT_S3_MAX_FILE_BYTES = 500 * 1024 * 1024;

/** 单文件上限允许的最大值（5 GB，约等于 S3 单次 PUT 上限） */
export const MAX_FILE_BYTES_LIMIT = 5 * 1024 * 1024 * 1024;

export const API_ERROR_CODES = {
  invalidBody: 'INVALID_BODY',
  invalidKey: 'INVALID_KEY',
  invalidSize: 'INVALID_SIZE',
  invalidName: 'INVALID_NAME',
  invalidSettings: 'INVALID_SETTINGS',
  storageNotFound: 'STORAGE_NOT_FOUND',
  invalidStorage: 'INVALID_STORAGE',
  storageTestFailed: 'STORAGE_TEST_FAILED',
  storageError: 'STORAGE_ERROR',
  setupRequired: 'SETUP_REQUIRED',
  setupDone: 'SETUP_DONE',
  legacyPasswordRequired: 'LEGACY_PASSWORD_REQUIRED',
  weakPassword: 'WEAK_PASSWORD',
  invalidPassword: 'INVALID_PASSWORD',
  tooManyAttempts: 'TOO_MANY_ATTEMPTS',
  fileTooLarge: 'FILE_TOO_LARGE',
  proxyTooLarge: 'FALLBACK_TOO_LARGE',
  proxyDisabled: 'PROXY_DISABLED',
  emptyFile: 'EMPTY_FILE',
  uploadNotFound: 'UPLOAD_NOT_FOUND',
  fileNotFound: 'FILE_NOT_FOUND',
  presignFailed: 'PRESIGN_FAILED',
  presignUnsupported: 'PRESIGN_UNSUPPORTED',
  previewUnsupported: 'PREVIEW_UNSUPPORTED',
  batchTooLarge: 'BATCH_TOO_LARGE',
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

/** 列表响应：文件 + 生效设置 + 下一页游标 */
export type ListFilesResponse = {
  files: FileItem[];
  limits: FileLimits;
  nextCursor?: string;
};

export type RenameFileRequest = { key: string; name: string };

export type BatchDeleteResponse = {
  deleted: string[];
  failed: { key: string; code: string; message: string }[];
};

export type PreviewResponse = { text: string; truncated: boolean };

export type SortKey = 'recent' | 'oldest' | 'name' | 'size';

export type FileKind = 'image' | 'code' | 'archive' | 'doc' | 'file';

/* ------------------------------------------------------------------ *
 * 多存储：Blob 内置存储 + 若干 S3 兼容存储
 * ------------------------------------------------------------------ */

export type StorageKind = "blob" | "s3";

export type S3StorageSummary = {
  endpoint: string;
  region: string;
  bucket: string;
  forcePathStyle: boolean;
  hasSecret: boolean;
  accessKeyHint: string;
};

export type StorageSummary = {
  id: string;
  name: string;
  kind: StorageKind;
  builtin: boolean;
  /** 该存储配置的单文件上限；未配置时按类型默认值 */
  maxFileBytes?: number;
  s3?: S3StorageSummary;
};

export type StoragesResponse = { storages: StorageSummary[] };

export type StorageSaveRequest = {
  id?: string;
  name: string;
  kind: StorageKind;
  /** 单文件上限（字节）；null 表示清除并回落到类型默认值 */
  maxFileBytes?: number | null;
  s3?: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey?: string;
    forcePathStyle?: boolean;
  };
};

export type StorageTestResult = { ok: boolean; message: string; objects?: number };
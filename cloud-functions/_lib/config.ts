import { DEFAULT_FILE_LIMITS, type FileLimits } from '../../lib/contracts';

/** 服务端运行期配置：env 可覆盖，默认值与客户端共享同一份事实源 */
export type RuntimeConfig = FileLimits & {
  /** Blob 命名空间 */
  storeName: string;
  /** 业务文件前缀 */
  filePrefix: string;
  /** 元信息旁路文件后缀 */
  metaSuffix: string;
};

const FILE_PREFIX = 'files/';
const META_SUFFIX = '.meta.json';

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.trunc(parsed);
}

/** 从 Functions 的 `context.env` 读出配置（测试可直接传对象） */
export function readConfig(env: Record<string, string | undefined> = {}): RuntimeConfig {
  return {
    storeName: env.RSTORE_STORE_NAME?.trim() || 'rstore-files',
    filePrefix: FILE_PREFIX,
    metaSuffix: META_SUFFIX,
    maxFileBytes: positiveInt(env.RSTORE_MAX_FILE_BYTES, DEFAULT_FILE_LIMITS.maxFileBytes),
    maxProxyBytes: positiveInt(env.RSTORE_MAX_PROXY_BYTES, DEFAULT_FILE_LIMITS.maxProxyBytes),
    maxList: positiveInt(env.RSTORE_MAX_LIST, DEFAULT_FILE_LIMITS.maxList),
    uploadUrlTtlSeconds: positiveInt(
      env.RSTORE_UPLOAD_URL_TTL,
      DEFAULT_FILE_LIMITS.uploadUrlTtlSeconds,
    ),
  };
}

/** 只把对外可见的限额暴露给客户端 */
export function publicLimits(config: RuntimeConfig): FileLimits {
  return {
    maxFileBytes: config.maxFileBytes,
    maxProxyBytes: config.maxProxyBytes,
    maxList: config.maxList,
    uploadUrlTtlSeconds: config.uploadUrlTtlSeconds,
  };
}

/** 人类可读的 MB 文本，用于错误提示 */
export function megabytes(bytes: number): number {
  return Math.round(bytes / 1024 / 1024);
}

import {
  DEFAULT_S3_MAX_FILE_BYTES,
  type AppSettings,
} from '../../../lib/contracts';
import type { StoredStorage } from '../repositories/storages-repository';

/**
 * 生效的上传限制：单文件上限按当前存储覆盖。
 * - 存储显式配置了 maxFileBytes → 用它
 * - S3 未配置 → 默认 500 MB
 * - Blob 未配置 → 沿用全局设置
 */
export function effectiveLimits(settings: AppSettings, storage: StoredStorage): AppSettings {
  const maxFileBytes =
    storage.maxFileBytes ??
    (storage.kind === 's3' ? DEFAULT_S3_MAX_FILE_BYTES : settings.maxFileBytes);
  return { ...settings, maxFileBytes };
}

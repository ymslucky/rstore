/** 部署期常量：命名空间与展示辅助。应用配置（限额等）在应用内设置里管理。 */

/** Blob 命名空间：首次调用时由平台自动创建 */
export const STORE_NAME = 'rstore-files';

/** 人类可读的 MB 文本，用于错误提示 */
export function megabytes(bytes: number): number {
  return Math.round(bytes / 1024 / 1024);
}

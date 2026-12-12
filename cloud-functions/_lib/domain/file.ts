/**
 * 文件领域规则：key 生成与校验、文件名净化。
 * 纯函数，不依赖存储实现，便于单测。
 */

import { randomUUID } from 'node:crypto';

import type { RuntimeConfig } from '../config';

/** 去掉路径分隔符与控制字符，保留中文，限制长度 */
export function sanitizeFileName(input: unknown): string {
  const raw = typeof input === 'string' ? input : '';
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return cleaned || '未命名文件';
}

export function extensionOf(name: string): string {
  const match = /\.[a-zA-Z0-9]{1,12}$/.exec(name);
  return match ? match[0].toLowerCase() : '';
}

/** 规范化 MIME：不合法时退回 octet-stream */
export function normalizeContentType(input: unknown): string {
  const raw = typeof input === 'string' ? input.trim().toLowerCase() : '';
  return raw.includes('/') ? raw : 'application/octet-stream';
}

/** 只允许操作业务前缀下、且不是元信息文件的 key */
export function isManagedKey(key: unknown, config: RuntimeConfig): key is string {
  if (typeof key !== 'string') return false;
  if (key.length === 0 || key.length > 480) return false;
  if (!key.startsWith(config.filePrefix)) return false;
  if (key.endsWith(config.metaSuffix)) return false;
  if (key.includes('..') || key.includes('\\')) return false;
  return true;
}

export function metaKeyOf(key: string, config: RuntimeConfig): string {
  return `${key}${config.metaSuffix}`;
}

/** files/2026/12/<uuid><ext>；依赖可注入，便于测试确定性 */
export function createFileKey(
  name: string,
  config: RuntimeConfig,
  deps: { id?: () => string; now?: () => Date } = {},
): string {
  const now = (deps.now ?? (() => new Date()))();
  const id = (deps.id ?? randomUUID)();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${config.filePrefix}${year}/${month}/${id}${extensionOf(name)}`;
}

/** 从 key 里取出兜底展示名（元信息缺失时使用） */
export function fallbackNameOf(key: string): string {
  const segment = key.split('/').pop() ?? '';
  return segment || '未命名文件';
}

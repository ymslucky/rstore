/**
 * 文件领域规则：key 生成与校验、文件名净化。
 * 纯函数，不依赖存储实现，便于单测。
 */

import { randomUUID } from 'node:crypto';

import { API_ERROR_CODES } from '../../../lib/contracts';
import { AppError } from './errors';

/** 业务文件统一前缀，便于和元信息、设置文件区分 */
export const FILE_PREFIX = 'files/';

/** 元信息文件后缀（与业务文件同目录，1:1 对应） */
export const META_SUFFIX = '.meta.json';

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
export function isManagedKey(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  if (key.length === 0 || key.length > 480) return false;
  if (!key.startsWith(FILE_PREFIX)) return false;
  if (key.endsWith(META_SUFFIX)) return false;
  if (key.includes('..') || key.includes('\\')) return false;
  return true;
}

export function metaKeyOf(key: string): string {
  return `${key}${META_SUFFIX}`;
}

/** files/2026/12/<uuid><ext>；依赖可注入，便于测试确定性 */
export function createFileKey(
  name: string,
  deps: { id?: () => string; now?: () => Date } = {},
): string {
  const now = (deps.now ?? (() => new Date()))();
  const id = (deps.id ?? randomUUID)();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${FILE_PREFIX}${year}/${month}/${id}${extensionOf(name)}`;
}

/** 从 key 里取出兜底展示名（元信息缺失时使用） */
export function fallbackNameOf(key: string): string {
  const segment = key.split('/').pop() ?? '';
  return segment || '未命名文件';
}

/* ------------------------------------------------------------------ *
 * 预览与重命名规则
 * ------------------------------------------------------------------ */

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonl', 'csv', 'tsv', 'log',
  'yml', 'yaml', 'toml', 'xml', 'html', 'css', 'scss', 'js', 'mjs',
  'cjs', 'ts', 'tsx', 'jsx', 'py', 'go', 'rs', 'java', 'kt', 'sql',
  'sh', 'bat', 'ps1', 'ini', 'conf', 'env',
]);

/** 是否是可在浏览器里直接展示为文本的类型 */
export function isTextType(name: string, type: string): boolean {
  if (type.startsWith('text/')) return true;
  if (type === 'application/json' || type === 'application/xml') return true;
  return TEXT_EXTENSIONS.has(extensionOf(name).replace('.', ''));
}

/** 是否允许内联展示（预览）；其余一律强制附件下载 */
export function isInlinePreviewType(name: string, type: string): boolean {
  return type.startsWith('image/') || type === 'application/pdf' || isTextType(name, type);
}

/**
 * 只改主名、保留扩展名。
 * @throws AppError invalidName 当主名为空或只剩符号
 */
export function withBaseName(currentName: string, input: unknown): string {
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw new AppError(API_ERROR_CODES.invalidName, '文件名不能为空。', 400);
  }
  const extension = extensionOf(currentName);
  let base = sanitizeFileName(input).trim();
  if (extension && base.toLowerCase().endsWith(extension)) {
    base = base.slice(0, -extension.length);
  }
  base = base.replace(/\.+$/, '').trim();
  if (!base || /^\.+$/.test(base)) {
    throw new AppError(API_ERROR_CODES.invalidName, '文件名不能为空。', 400);
  }
  if (base.length > 120) {
    throw new AppError(API_ERROR_CODES.invalidName, '文件名不能超过 120 个字符。', 400);
  }
  return `${base}${extension}`;
}
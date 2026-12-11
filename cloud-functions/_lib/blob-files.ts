import { randomUUID } from 'node:crypto';

import {
  getStore,
  QuotaExceededError,
  RateLimitedError,
  type Store,
} from '@edgeone/pages-blob';

/** Blob 命名空间：首次调用时由平台自动创建 */
export const STORE_NAME = 'rstore-files';

/** 业务文件统一前缀，便于和元信息文件区分 */
export const FILE_PREFIX = 'files/';

/** 元信息文件后缀（与业务文件同目录，1:1 对应） */
export const META_SUFFIX = '.meta.json';

/** Blob 单值上限约 25 MB，留一点余量 */
export const MAX_FILE_BYTES = 24 * 1024 * 1024;

/** 单次列表最多返回的文件数 */
export const MAX_LIST = 200;

/** 服务端中转上传的体量上限（Cloud Functions 请求体上限 6 MB，留出安全余量） */
export const MAX_SERVER_UPLOAD_BYTES = 4 * 1024 * 1024;

export type FileMeta = {
  name: string;
  size: number;
  type: string;
  uploadedAt: number;
  etag?: string;
};

export type FileItem = FileMeta & { key: string };

export type ApiFailure = { error: { code: string; message: string } };

export function getFilesStore(): Store {
  return getStore(STORE_NAME);
}

export function metaKeyOf(key: string): string {
  return `${key}${META_SUFFIX}`;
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

/** files/2026/12/<uuid><ext> */
export function buildKey(name: string): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const id = randomUUID();
  return `${FILE_PREFIX}${year}/${month}/${id}${extensionOf(name)}`;
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function fail(code: string, message: string, status: number): Response {
  return json({ error: { code, message } } satisfies ApiFailure, status);
}

/** 把 SDK / 未知异常翻译成可读的 HTTP 响应 */
export function failFromError(error: unknown, fallbackCode = 'INTERNAL_ERROR'): Response {
  if (error instanceof QuotaExceededError) {
    const detail = error.overMetrics?.length
      ? `已超出：${error.overMetrics.join('、')}`
      : '免费版 Blob 配额已用尽';
    return fail('BLOB_QUOTA_EXCEEDED', `存储配额不足，暂时无法写入。${detail}`, 507);
  }
  if (error instanceof RateLimitedError) {
    return fail('BLOB_RATE_LIMITED', '操作太频繁了，请稍后重试。', 429);
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error('[blob-files] unexpected error:', message);
  return fail(fallbackCode, '服务暂时不可用，请稍后重试。', 500);
}

/** 读取业务文件的元信息；不存在或读取失败都返回 null（列表不能因为元信息坏了而整体失败） */
export async function readMeta(store: Store, key: string): Promise<FileMeta | null> {
  let meta: unknown = null;
  try {
    meta = await store.get(metaKeyOf(key), { type: 'json', consistency: 'strong' });
  } catch (error) {
    console.warn('[blob-files] 元信息强一致读取失败，退回默认一致性', key, error);
    try {
      meta = await store.get(metaKeyOf(key), { type: 'json' });
    } catch (fallbackError) {
      console.warn('[blob-files] 元信息读取失败，按缺失处理', key, fallbackError);
      return null;
    }
  }
  if (!meta || typeof meta !== 'object') return null;
  const value = meta as Partial<FileMeta>;
  if (typeof value.name !== 'string') return null;
  return {
    name: sanitizeFileName(value.name),
    size: typeof value.size === 'number' && value.size >= 0 ? value.size : 0,
    type: typeof value.type === 'string' && value.type ? value.type : 'application/octet-stream',
    uploadedAt:
      typeof value.uploadedAt === 'number' && value.uploadedAt > 0 ? value.uploadedAt : 0,
    etag: typeof value.etag === 'string' ? value.etag : undefined,
  };
}

/**
 * 校验对象是否存在。返回值：
 * - 对象：存在（尽量带 etag）
 * - `null`：确定不存在
 * - `undefined`：SDK 不具备可用的校验能力，由调用方决定是否信任客户端
 */
export async function safeGetMetadata(
  store: Store,
  key: string,
): Promise<{ etag?: string } | null | undefined> {
  try {
    const metadata = await store.getMetadata(key, { consistency: 'strong' });
    return metadata ?? null;
  } catch (error) {
    console.warn('[blob-files] getMetadata(strong) 不可用', error);
  }
  try {
    const metadata = await store.getMetadata(key);
    return metadata ?? null;
  } catch (error) {
    console.warn('[blob-files] getMetadata 不可用', error);
  }
  try {
    const result = await store.getWithHeaders(key);
    if (!result) return null;
    const headers = result.headers ?? {};
    const etag = headers.etag ?? headers.ETag;
    return { etag: typeof etag === 'string' ? etag : undefined };
  } catch (error) {
    console.warn('[blob-files] 存在性校验不可用，交由调用方决定', error);
    return undefined;
  }
}

/** 读取对象流；强一致不可用时退回默认一致性 */
export async function safeGetStream(store: Store, key: string): Promise<ReadableStream | null> {
  try {
    return await store.get(key, { type: 'stream', consistency: 'strong' });
  } catch (error) {
    console.warn('[blob-files] 强一致读取失败，退回默认一致性', key, error);
    return await store.get(key, { type: 'stream' });
  }
}

export async function writeMeta(store: Store, key: string, meta: FileMeta): Promise<void> {
  await store.setJSON(metaKeyOf(key), meta);
}

/** 列出文件（含元信息）；元信息缺失时用 key 兜底，保证列表不空窗 */
export async function listFiles(store: Store, limit = MAX_LIST): Promise<FileItem[]> {
  let blobs: { key: string; etag: string }[];
  try {
    const result = await store.list({ prefix: FILE_PREFIX, limit, consistency: 'strong' });
    blobs = result.blobs;
  } catch (error) {
    console.warn('[blob-files] 强一致列表失败，退回默认一致性', error);
    const result = await store.list({ prefix: FILE_PREFIX, limit });
    blobs = result.blobs;
  }

  const keys = blobs
    .map((blob) => blob.key)
    .filter((key) => !key.endsWith(META_SUFFIX));

  const items = await Promise.all(
    keys.map(async (key): Promise<FileItem> => {
      const meta = await readMeta(store, key);
      const fallbackName = key.split('/').pop() ?? '未命名文件';
      return {
        key,
        name: meta?.name ?? fallbackName,
        size: meta?.size ?? 0,
        type: meta?.type ?? 'application/octet-stream',
        uploadedAt: meta?.uploadedAt ?? 0,
        etag: meta?.etag,
      };
    }),
  );

  return items.sort((a, b) => b.uploadedAt - a.uploadedAt);
}

export async function deleteFile(store: Store, key: string): Promise<void> {
  await Promise.all([store.delete(key), store.delete(metaKeyOf(key))]);
}

/** 下载响应头：中文名用 RFC 5987 编码，并强制附件下载 */
export function downloadHeaders(name: string, type: string): Record<string, string> {
  const safe = sanitizeFileName(name);
  const ascii = safe.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    'Content-Type': type || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safe)}`,
    'Cache-Control': 'private, max-age=0, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  };
}

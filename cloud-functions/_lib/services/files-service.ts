import {
  API_ERROR_CODES,
  BATCH_DELETE_MAX,
  LIST_PAGE_SIZE,
  PREVIEW_MAX_BYTES,
  type BatchDeleteResponse,
  type FileItem,
  type FileMeta,
  type ListFilesResponse,
  type PreviewResponse,
  type AppSettings,
} from '../../../lib/contracts';
import { megabytes } from '../config';
import {
  fallbackNameOf,
  isManagedKey,
  isTextType,
  normalizeContentType,
  sanitizeFileName,
  withBaseName,
} from '../domain/file';
import { AppError } from '../domain/errors';
import { FileRepository } from '../repositories/file-repository';
import type { FileStore } from '../ports/file-store';
import { mapWithConcurrency } from '../utils/concurrency';
import { readStreamLimited } from '../utils/stream';

const BATCH_DELETE_CONCURRENCY = 4;

export type UploadTicket = {
  key: string;
  url: string;
  expiresAt: number;
  contentType: string;
  name: string;
  size: number;
};

export type DownloadTarget = {
  stream: ReadableStream;
  name: string;
  type: string;
};

export type FilesService = ReturnType<typeof createFilesService>;

function requireSize(value: unknown): number {
  const size = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(size) || size <= 0) {
    throw new AppError(API_ERROR_CODES.invalidSize, '读不到文件大小，请重新选择文件。', 400);
  }
  return Math.trunc(size);
}

function requireManagedKey(value: unknown): string {
  if (!isManagedKey(value)) {
    throw new AppError(API_ERROR_CODES.invalidKey, '文件标识不合法，请刷新页面后重试。', 400);
  }
  return value;
}

function resolvePageSize(input: unknown, maxList: number): number {
  if (input === undefined || input === null || input === '') return Math.max(1, maxList);
  const numeric = typeof input === 'number' ? input : Number(input);
  if (!Number.isFinite(numeric) || numeric <= 0) return Math.max(1, maxList);
  return Math.max(1, Math.min(maxList, Math.trunc(numeric)));
}

/**
 * 用例层：唯一知道「上传分几步、元信息怎么记、生效设置是什么」的地方。
 * handler 只负责解析请求与返回响应。
 */
export function createFilesService(store: FileStore, settings: AppSettings) {
  const repository = new FileRepository(store);

  async function persistMeta(item: FileItem): Promise<void> {
    try {
      await repository.writeMeta(item.key, {
        name: item.name,
        size: item.size,
        type: item.type,
        uploadedAt: item.uploadedAt,
        etag: item.etag,
      });
    } catch (error) {
      // 元信息写失败不影响「文件已保存」这一事实：列表会退回 key 兜底展示
      console.error('[files] 元信息写入失败', item.key, error);
    }
  }

  return {
    limits: settings,

    async list(input: { limit?: unknown; cursor?: unknown } = {}): Promise<ListFilesResponse> {
      const cursor = typeof input.cursor === 'string' && input.cursor ? input.cursor : undefined;
      const page = await repository.list({
        limit: resolvePageSize(input.limit, settings.maxList),
        cursor,
      });
      // 某些存储会在最后一页仍返回游标；同一游标再次出现即视为结束，避免前端死循环
      const nextCursor = page.nextCursor && page.nextCursor !== cursor ? page.nextCursor : undefined;
      return { files: page.items, limits: settings, nextCursor };
    },

    async requestUpload(input: {
      name?: unknown;
      size?: unknown;
      type?: unknown;
    }): Promise<UploadTicket> {
      const name = sanitizeFileName(input.name);
      const size = requireSize(input.size);
      if (size > settings.maxFileBytes) {
        throw new AppError(
          API_ERROR_CODES.fileTooLarge,
          `单个文件不能超过 ${megabytes(settings.maxFileBytes)} MB。`,
          413,
        );
      }
      const contentType = normalizeContentType(input.type);
      const key = repository.createKey(name);
      const ticket = await repository.presign(key, contentType, settings.uploadUrlTtlSeconds);
      return {
        key,
        url: ticket.url,
        expiresAt: ticket.expiresAt,
        contentType,
        name,
        size,
      };
    },

    async proxyUpload(input: {
      name?: unknown;
      type?: unknown;
      size?: unknown;
      body: ArrayBuffer;
    }): Promise<FileItem> {
      if (settings.maxProxyBytes === 0) {
        throw new AppError(
          API_ERROR_CODES.proxyDisabled,
          '当前已关闭服务端中转上传，请重试。',
          403,
        );
      }

      const name = sanitizeFileName(input.name);
      const type = normalizeContentType(input.type);
      const declaredSize = typeof input.size === 'number' ? input.size : -1;
      if (Number.isFinite(declaredSize) && declaredSize > settings.maxProxyBytes) {
        throw new AppError(
          API_ERROR_CODES.proxyTooLarge,
          `这个文件超过了中转上传上限（${megabytes(settings.maxProxyBytes)} MB）。`,
          413,
        );
      }
      if (input.body.byteLength === 0) {
        throw new AppError(API_ERROR_CODES.emptyFile, '文件内容为空。', 400);
      }
      if (input.body.byteLength > settings.maxProxyBytes) {
        throw new AppError(
          API_ERROR_CODES.proxyTooLarge,
          `这个文件超过了中转上传上限（${megabytes(settings.maxProxyBytes)} MB）。`,
          413,
        );
      }

      const key = repository.createKey(name);
      await repository.put(key, input.body);
      const item: FileItem = {
        key,
        name,
        size: input.body.byteLength,
        type,
        uploadedAt: Date.now(),
      };
      await persistMeta(item);
      return item;
    },

    async complete(input: {
      key?: unknown;
      name?: unknown;
      size?: unknown;
      type?: unknown;
    }): Promise<FileItem> {
      const key = requireManagedKey(input.key);
      const name = sanitizeFileName(input.name);
      const size = typeof input.size === 'number' && input.size >= 0 ? input.size : 0;
      const type = normalizeContentType(input.type);

      let existence: 'present' | 'absent' | 'unknown' = 'unknown';
      try {
        existence = await repository.head(key);
      } catch (error) {
        // 某些 S3 实现会拒绝 HEAD（如密钥缺少读权限）；不应因此让已完成的上传失败
        console.warn('[files] HEAD 校验失败，按未知处理', key, error);
      }
      if (existence === 'absent') {
        throw new AppError(
          API_ERROR_CODES.uploadNotFound,
          '没有找到刚上传的文件，请重试上传。',
          404,
        );
      }

      let existing: FileMeta | null = null;
      try {
        existing = await repository.readMeta(key);
      } catch (error) {
        // 元信息读不到不影响登记；列表会用 key 兜底展示
        console.warn('[files] 读取元信息失败', key, error);
      }
      const item: FileItem = {
        key,
        name,
        size,
        type,
        uploadedAt: existing?.uploadedAt ?? Date.now(),
        etag: existing?.etag,
      };
      await persistMeta(item);
      return item;
    },

    async rename(input: { key?: unknown; name?: unknown }): Promise<FileItem> {
      const key = requireManagedKey(input.key);
      const existing = await repository.readMeta(key);
      const currentName = existing?.name ?? fallbackNameOf(key);
      const item: FileItem = {
        key,
        name: withBaseName(currentName, input.name),
        size: existing?.size ?? 0,
        type: existing?.type ?? 'application/octet-stream',
        uploadedAt: existing?.uploadedAt ?? Date.now(),
        etag: existing?.etag,
      };
      await repository.writeMeta(key, {
        name: item.name,
        size: item.size,
        type: item.type,
        uploadedAt: item.uploadedAt,
        etag: item.etag,
      });
      return item;
    },

    async delete(key: unknown): Promise<{ key: string }> {
      const managedKey = requireManagedKey(key);
      await repository.remove(managedKey);
      return { key: managedKey };
    },

    async batchDelete(input: { keys?: unknown }): Promise<BatchDeleteResponse> {
      const keys = input.keys;
      if (!Array.isArray(keys)) {
        throw new AppError(API_ERROR_CODES.invalidBody, '缺少要删除的文件列表。', 400);
      }
      if (keys.length === 0) {
        throw new AppError(API_ERROR_CODES.invalidBody, '请选择要删除的文件。', 400);
      }
      if (keys.length > BATCH_DELETE_MAX) {
        throw new AppError(
          API_ERROR_CODES.batchTooLarge,
          `一次最多删除 ${BATCH_DELETE_MAX} 个文件。`,
          400,
        );
      }

      const deleted: string[] = [];
      const failed: BatchDeleteResponse['failed'] = [];
      await mapWithConcurrency(keys, BATCH_DELETE_CONCURRENCY, async (rawKey) => {
        if (!isManagedKey(rawKey)) {
          failed.push({ key: String(rawKey), code: API_ERROR_CODES.invalidKey, message: '文件标识不合法。' });
          return;
        }
        try {
          await repository.remove(rawKey);
          deleted.push(rawKey);
        } catch (error) {
          const appError =
            error instanceof AppError
              ? error
              : new AppError(API_ERROR_CODES.deleteFailed, '删除失败，请稍后重试。', 500);
          failed.push({ key: rawKey, code: appError.code, message: appError.message });
        }
      });

      return { deleted, failed };
    },

    async preview(input: { key?: unknown }): Promise<PreviewResponse> {
      const key = requireManagedKey(input.key);
      const meta = await repository.readMeta(key);
      const name = meta?.name ?? fallbackNameOf(key);
      const type = meta?.type ?? 'application/octet-stream';
      if (!isTextType(name, type)) {
        throw new AppError(API_ERROR_CODES.previewUnsupported, '该类型暂不支持预览。', 415);
      }
      const stream = await repository.open(key);
      if (!stream) {
        throw new AppError(API_ERROR_CODES.fileNotFound, '文件不存在或已被删除。', 404);
      }
      const { bytes, truncated } = await readStreamLimited(stream, PREVIEW_MAX_BYTES);
      return { text: new TextDecoder('utf-8', { fatal: false }).decode(bytes), truncated };
    },

    async download(key: unknown): Promise<DownloadTarget> {
      const managedKey = requireManagedKey(key);
      const stream = await repository.open(managedKey);
      if (!stream) {
        throw new AppError(API_ERROR_CODES.fileNotFound, '文件不存在或已被删除。', 404);
      }
      const meta = await repository.readMeta(managedKey);
      return {
        stream,
        name: meta?.name ?? managedKey.split('/').pop() ?? 'download',
        type: meta?.type ?? 'application/octet-stream',
      };
    },
  };
}

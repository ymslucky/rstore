import {
  API_ERROR_CODES,
  type FileItem,
  type FileMeta,
  type ListFilesResponse,
  type AppSettings,
} from '../../../lib/contracts';
import { megabytes } from '../config';
import {
  isManagedKey,
  normalizeContentType,
  sanitizeFileName,
} from '../domain/file';
import { AppError } from '../domain/errors';
import { FileRepository } from '../repositories/file-repository';
import type { FileStore } from '../ports/file-store';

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

    async list(): Promise<ListFilesResponse> {
      return {
        files: await repository.list(settings.maxList),
        limits: settings,
      };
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

      const existence = await repository.head(key);
      if (existence === 'absent') {
        throw new AppError(
          API_ERROR_CODES.uploadNotFound,
          '没有找到刚上传的文件，请重试上传。',
          404,
        );
      }

      const existing: FileMeta | null = await repository.readMeta(key);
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

    async delete(key: unknown): Promise<{ key: string }> {
      const managedKey = requireManagedKey(key);
      await repository.remove(managedKey);
      return { key: managedKey };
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

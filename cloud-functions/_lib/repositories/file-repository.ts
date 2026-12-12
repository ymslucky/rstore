import type { FileItem, FileMeta } from '../../../lib/contracts';
import type { RuntimeConfig } from '../config';
import {
  createFileKey,
  fallbackNameOf,
  metaKeyOf,
  sanitizeFileName,
} from '../domain/file';
import { AppError } from '../domain/errors';
import { API_ERROR_CODES } from '../../../lib/contracts';
import type { FileStore } from '../ports/file-store';
import { mapWithConcurrency } from '../utils/concurrency';

/** 列表读取元信息时的并发上限，避免一次打出几百个存储请求 */
const META_READ_CONCURRENCY = 8;

export class FileRepository {
  constructor(
    private readonly store: FileStore,
    private readonly config: RuntimeConfig,
  ) {}

  createKey(name: string): string {
    return createFileKey(name, this.config);
  }

  async list(limit = this.config.maxList): Promise<FileItem[]> {
    const objects = await this.store.list(this.config.filePrefix, limit);
    const keys = objects
      .map((object) => object.key)
      .filter((key) => !key.endsWith(this.config.metaSuffix));

    const items = await mapWithConcurrency(keys, META_READ_CONCURRENCY, async (key) => {
      const meta = await this.readMeta(key);
      return {
        key,
        name: meta?.name ?? fallbackNameOf(key),
        size: meta?.size ?? 0,
        type: meta?.type ?? 'application/octet-stream',
        uploadedAt: meta?.uploadedAt ?? 0,
        etag: meta?.etag,
      } satisfies FileItem;
    });

    return items.sort((left, right) => right.uploadedAt - left.uploadedAt);
  }

  /** 元信息缺失或损坏都返回 null：列表不能因为元信息坏了而整体失败 */
  async readMeta(key: string): Promise<FileMeta | null> {
    const raw = await this.store.readJson(metaKeyOf(key, this.config));
    if (!raw || typeof raw !== 'object') return null;
    const value = raw as Partial<FileMeta>;
    if (typeof value.name !== 'string') return null;
    return {
      name: sanitizeFileName(value.name),
      size: typeof value.size === 'number' && value.size >= 0 ? value.size : 0,
      type:
        typeof value.type === 'string' && value.type
          ? value.type
          : 'application/octet-stream',
      uploadedAt:
        typeof value.uploadedAt === 'number' && value.uploadedAt > 0 ? value.uploadedAt : 0,
      etag: typeof value.etag === 'string' ? value.etag : undefined,
    };
  }

  async writeMeta(key: string, meta: FileMeta): Promise<void> {
    await this.store.writeJson(metaKeyOf(key, this.config), meta);
  }

  async head(key: string) {
    return this.store.head(key);
  }

  async put(key: string, body: ArrayBuffer | ReadableStream): Promise<void> {
    await this.store.put(key, body);
  }

  async open(key: string): Promise<ReadableStream | null> {
    return this.store.open(key);
  }

  async remove(key: string): Promise<void> {
    await this.store.remove([key, metaKeyOf(key, this.config)]);
  }

  async presign(key: string, contentType: string): Promise<{ url: string; expiresAt: number }> {
    if (!this.store.presignPut) {
      throw new AppError(
        API_ERROR_CODES.presignUnsupported,
        '当前存储不支持直传，请重试。',
        501,
      );
    }
    return this.store.presignPut(key, {
      contentType,
      expireSeconds: this.config.uploadUrlTtlSeconds,
    });
  }
}

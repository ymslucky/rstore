import {
  getStore,
  QuotaExceededError,
  RateLimitedError,
  type Store,
} from '@edgeone/pages-blob';

import { API_ERROR_CODES } from '../../../lib/contracts';
import { AppError } from '../domain/errors';
import type {
  Existence,
  FileStore,
  ListOptions,
  ListResult,
  PresignOptions,
  PresignResult,
} from '../ports/file-store';

/** SDK 错误 → 业务错误；非预期错误原样抛出，由 HTTP 中间件兜底 */
function translateSdkError(error: unknown): AppError | null {
  if (error instanceof QuotaExceededError) {
    const detail = error.overMetrics?.length
      ? `已超出：${error.overMetrics.join('、')}`
      : '免费版存储配额已用尽';
    return new AppError(API_ERROR_CODES.quotaExceeded, `存储配额不足，暂时无法写入。${detail}`, 507);
  }
  if (error instanceof RateLimitedError) {
    return new AppError(API_ERROR_CODES.rateLimited, '操作太频繁了，请稍后重试。', 429);
  }
  return null;
}

async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const mapped = translateSdkError(error);
    if (mapped) throw mapped;
    throw error;
  }
}

/**
 * EdgeOne Makers Blob 适配器。
 * 这里集中处理：命名空间、强一致读取的降级、SDK 异常翻译。
 */
export class EdgeOneBlobStore implements FileStore {
  private readonly store: Store;

  constructor(storeName: string) {
    this.store = getStore(storeName);
  }

  async list(prefix: string, options: ListOptions): Promise<ListResult> {
    const run = (withStrongConsistency: boolean) =>
      this.store.list({
        prefix,
        limit: options.limit,
        cursor: options.cursor,
        paginate: false,
        ...(withStrongConsistency ? { consistency: 'strong' as const } : {}),
      });

    return guard(async () => {
      try {
        const result = await run(true);
        const objects = result.blobs.map((blob) => ({ key: blob.key }));
        return {
          objects,
          nextCursor: objects.length >= options.limit ? result.cursor : undefined,
        };
      } catch (error) {
        console.warn('[blob] 强一致列表失败，退回默认一致性', error);
        const result = await run(false);
        const objects = result.blobs.map((blob) => ({ key: blob.key }));
        return {
          objects,
          nextCursor: objects.length >= options.limit ? result.cursor : undefined,
        };
      }
    });
  }
  async head(key: string): Promise<Existence> {
    return guard(async () => {
      try {
        const metadata = await this.store.getMetadata(key, { consistency: 'strong' });
        return metadata ? 'present' : 'absent';
      } catch (error) {
        console.warn('[blob] getMetadata(strong) 不可用', error);
      }
      try {
        const metadata = await this.store.getMetadata(key);
        return metadata ? 'present' : 'absent';
      } catch (error) {
        console.warn('[blob] getMetadata 不可用', error);
      }
      try {
        const result = await this.store.getWithHeaders(key);
        return result ? 'present' : 'absent';
      } catch (error) {
        console.warn('[blob] 存在性校验不可用，返回 unknown', error);
        return 'unknown';
      }
    });
  }

  async put(key: string, body: ArrayBuffer | ReadableStream): Promise<void> {
    return guard(async () => {
      await this.store.set(key, body as Parameters<Store['set']>[1]);
    });
  }

  async open(key: string): Promise<ReadableStream | null> {
    return guard(async () => {
      try {
        return await this.store.get(key, { type: 'stream', consistency: 'strong' });
      } catch (error) {
        console.warn('[blob] 强一致读取失败，退回默认一致性', key, error);
        return await this.store.get(key, { type: 'stream' });
      }
    });
  }

  async readJson(key: string): Promise<unknown | null> {
    return guard(async () => {
      try {
        return await this.store.get(key, { type: 'json', consistency: 'strong' });
      } catch (error) {
        console.warn('[blob] 元信息强一致读取失败，退回默认一致性', key, error);
        try {
          return await this.store.get(key, { type: 'json' });
        } catch (fallbackError) {
          console.warn('[blob] 元信息读取失败，按缺失处理', key, fallbackError);
          return null;
        }
      }
    });
  }

  async writeJson(key: string, value: unknown): Promise<void> {
    return guard(async () => {
      await this.store.setJSON(key, value);
    });
  }

  async remove(keys: string[]): Promise<void> {
    return guard(async () => {
      await Promise.all(keys.map((key) => this.store.delete(key)));
    });
  }

  async presignPut(key: string, options: PresignOptions = {}): Promise<PresignResult> {
    return guard(async () => {
      const result = await this.store.createUploadUrl(key, {
        expireSeconds: options.expireSeconds,
        contentType: options.contentType,
      });
      return { url: result.url, expiresAt: result.expiresAt };
    });
  }
}

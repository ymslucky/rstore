import crypto from 'node:crypto';

import {
  type StorageSaveRequest,
  type StorageSummary,
  type StoragesResponse,
} from '../../../lib/contracts';
import { AppError } from '../domain/errors';
import { fileStoreFor } from './storage-factory';
import {
  BUILTIN_STORAGE,
  type StoredStorage,
  StoragesRepository,
} from '../repositories/storages-repository';

export function toSummary(storage: StoredStorage): StorageSummary {
  if (storage.kind === 's3' && storage.s3) {
    return {
      id: storage.id,
      name: storage.name,
      kind: 's3',
      builtin: false,
      s3: {
        endpoint: storage.s3.endpoint,
        region: storage.s3.region,
        bucket: storage.s3.bucket,
        forcePathStyle: storage.s3.forcePathStyle,
        hasSecret: storage.s3.secretAccessKey.length > 0,
        accessKeyHint: storage.s3.accessKeyId.slice(-4),
      },
    };
  }
  return { id: storage.id, name: storage.name, kind: 'blob', builtin: true };
}

function slug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'storage'}-${suffix}`;
}

function requireText(value: unknown, label: string, max = 120): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError('INVALID_STORAGE', `请填写${label}。`, 400);
  }
  if (value.trim().length > max) {
    throw new AppError('INVALID_STORAGE', `${label}过长。`, 400);
  }
  return value.trim();
}

export type StorageService = ReturnType<typeof createStorageService>;

export function createStorageService(repository: StoragesRepository) {
  async function read(): Promise<StoredStorage[]> {
    return repository.read();
  }

  return {
    async list(): Promise<StoragesResponse> {
      return { storages: (await read()).map(toSummary) };
    },

    async resolve(id?: string): Promise<StoredStorage> {
      const storages = await read();
      const target = id ? storages.find((storage) => storage.id === id) : storages[0];
      if (!target) {
        throw new AppError('STORAGE_NOT_FOUND', '存储不存在，请刷新后重试。', 404);
      }
      return target;
    },

    async save(input: StorageSaveRequest): Promise<StoragesResponse> {
      const name = requireText(input.name, '存储名称', 40);
      if (input.kind !== 'blob' && input.kind !== 's3') {
        throw new AppError('INVALID_STORAGE', '存储类型不合法。', 400);
      }

      const storages = await read();
      const existing = input.id ? storages.find((storage) => storage.id === input.id) : undefined;
      if (input.id && !existing) {
        throw new AppError('STORAGE_NOT_FOUND', '要修改的存储不存在。', 404);
      }
      if (existing?.id === BUILTIN_STORAGE.id) {
        if (!existing.name) throw new AppError('INVALID_STORAGE', '内置存储名称不合法。', 400);
        existing.name = name;
        await repository.write(storages);
        return { storages: storages.map(toSummary) };
      }

      let record: StoredStorage;
      if (input.kind === 's3') {
        const s3 = input.s3;
        if (!s3) throw new AppError('INVALID_STORAGE', '缺少 S3 配置。', 400);
        const endpoint = requireText(s3.endpoint, 'Endpoint', 300);
        if (!/^https:\/\//.test(endpoint)) {
          throw new AppError('INVALID_STORAGE', 'Endpoint 必须以 https:// 开头。', 400);
        }
        const accessKeyId =
          (typeof s3.accessKeyId === 'string' ? s3.accessKeyId.trim() : '') ||
          existing?.s3?.accessKeyId;
        if (!accessKeyId) {
          throw new AppError('INVALID_STORAGE', '请填写 Access Key ID。', 400);
        }
        const secretInput =
          typeof s3.secretAccessKey === 'string' ? s3.secretAccessKey.trim() : '';
        const existingSecret = existing?.s3?.secretAccessKey ?? '';
        const secretAccessKey = secretInput || existingSecret;
        if (!secretAccessKey) {
          throw new AppError('INVALID_STORAGE', '请填写 Secret Access Key。', 400);
        }
        record = {
          id: existing?.id ?? slug(name),
          name,
          kind: 's3',
          s3: {
            endpoint,
            region: requireText(s3.region, 'Region', 60),
            bucket: requireText(s3.bucket, 'Bucket', 120),
            accessKeyId,
            secretAccessKey,
            forcePathStyle: s3.forcePathStyle !== false,
          },
        };
      } else {
        record = { id: existing?.id ?? slug(name), name, kind: 'blob' };
      }

      const next = existing
        ? storages.map((storage) => (storage.id === existing.id ? record : storage))
        : [...storages, record];
      if (new Set(next.map((storage) => storage.id)).size !== next.length) {
        throw new AppError('INVALID_STORAGE', '存储标识重复，请重试。', 409);
      }
      await repository.write(next);
      return { storages: next.map(toSummary) };
    },

    /** 测试连通性：列出 1 个对象即可 */
    async test(id: unknown): Promise<{ ok: boolean; message: string; objects?: number }> {
      const storage = await this.resolve(typeof id === 'string' ? id : undefined);
      try {
        const result = await fileStoreFor(storage).list('files/', { limit: 1 });
        return { ok: true, message: '连接正常', objects: result.objects.length };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : '连接失败' };
      }
    },

    async remove(id: unknown): Promise<StoragesResponse> {
      const storageId = requireText(id, '存储标识', 80);
      if (storageId === BUILTIN_STORAGE.id) {
        throw new AppError('INVALID_STORAGE', '内置存储不能删除。', 400);
      }
      const storages = await read();
      if (!storages.some((storage) => storage.id === storageId)) {
        throw new AppError('STORAGE_NOT_FOUND', '存储不存在。', 404);
      }
      const next = storages.filter((storage) => storage.id !== storageId);
      await repository.write(next);
      return { storages: next.map(toSummary) };
    },
  };
}

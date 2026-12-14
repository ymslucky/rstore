import type { FileStore } from '../ports/file-store';

const STORAGES_KEY = 'settings/storages.json';
const CACHE_TTL_MS = 5_000;

export type StoredS3 = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
};

export type StoredStorage = {
  id: string;
  name: string;
  kind: 'blob' | 's3';
  /** 单文件上限（字节）；未配置时按类型默认 */
  maxFileBytes?: number;
  s3?: StoredS3;
};

export const BUILTIN_STORAGE: StoredStorage = {
  id: 'blob',
  name: '本地存储',
  kind: 'blob',
};

type CacheEntry = { value: StoredStorage[]; expiresAt: number };
const cache = new Map<string, CacheEntry>();

export function resetStoragesCache(): void {
  cache.clear();
}

function normalize(raw: unknown): StoredStorage[] {
  const list: StoredStorage[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const value = item as Partial<StoredStorage>;
      if (typeof value.id !== 'string' || typeof value.name !== 'string') continue;
      if (value.kind !== 'blob' && value.kind !== 's3') continue;
      const maxFileBytes =
        typeof value.maxFileBytes === 'number' &&
        Number.isFinite(value.maxFileBytes) &&
        value.maxFileBytes > 0
          ? Math.trunc(value.maxFileBytes)
          : undefined;
      if (value.kind === 's3') {
        const s3 = value.s3;
        if (
          !s3 ||
          typeof s3.endpoint !== 'string' ||
          typeof s3.region !== 'string' ||
          typeof s3.bucket !== 'string' ||
          typeof s3.accessKeyId !== 'string' ||
          typeof s3.secretAccessKey !== 'string'
        ) {
          continue;
        }
        list.push({
          id: value.id,
          name: value.name,
          kind: 's3',
          ...(maxFileBytes ? { maxFileBytes } : {}),
          s3: {
            endpoint: s3.endpoint,
            region: s3.region,
            bucket: s3.bucket,
            accessKeyId: s3.accessKeyId,
            secretAccessKey: s3.secretAccessKey,
            forcePathStyle: s3.forcePathStyle !== false,
          },
        });
      } else if (value.id !== BUILTIN_STORAGE.id) {
        list.push({ id: value.id, name: value.name, kind: 'blob', ...(maxFileBytes ? { maxFileBytes } : {}) });
      }
    }
  }
  const storedBuiltin = list.find((entry) => entry.id === BUILTIN_STORAGE.id);
  const builtin = storedBuiltin ? { ...BUILTIN_STORAGE, ...storedBuiltin } : BUILTIN_STORAGE;
  return [builtin, ...list.filter((entry) => entry.id !== BUILTIN_STORAGE.id)];
}

export class StoragesRepository {
  constructor(private readonly store: FileStore, private readonly storeName: string) {}

  async read(): Promise<StoredStorage[]> {
    const cached = cache.get(this.storeName);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    let raw: unknown = null;
    try {
      raw = await this.store.readJson(STORAGES_KEY);
    } catch (error) {
      console.warn('[storages] 读取存储配置失败，回退内置存储', error);
    }
    const value = normalize(raw);
    cache.set(this.storeName, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  }

  async write(list: StoredStorage[]): Promise<void> {
    await this.store.writeJson(STORAGES_KEY, list);
    cache.set(this.storeName, { value: list, expiresAt: Date.now() + CACHE_TTL_MS });
  }
}

import { DEFAULT_SETTINGS, type AppSettings } from '../../../lib/contracts';
import { normalizeSettings, SETTINGS_KEY } from '../domain/settings';
import type { FileStore } from '../ports/file-store';

const CACHE_TTL_MS = 5_000;

type CacheEntry = { value: AppSettings; expiresAt: number };

/** 进程内缓存：避免每个请求都读一次设置文件；写入后立即失效 */
const cache = new Map<string, CacheEntry>();

export function resetSettingsCache(): void {
  cache.clear();
}

/**
 * 应用设置的持久化：与业务对象放在同一个存储里（`settings/config.json`），
 * 因此不需要任何环境变量，也不依赖控制台配置。
 */
export class SettingsRepository {
  constructor(
    private readonly store: FileStore,
    private readonly storeName: string,
    private readonly now: () => number = Date.now,
  ) {}

  async read(): Promise<AppSettings> {
    const cached = cache.get(this.storeName);
    if (cached && cached.expiresAt > this.now()) return cached.value;

    let raw: unknown = null;
    try {
      raw = await this.store.readJson(SETTINGS_KEY);
    } catch (error) {
      console.warn('[settings] 读取设置失败，使用默认值', error);
    }

    const value = raw === null ? DEFAULT_SETTINGS : normalizeSettings(raw);
    cache.set(this.storeName, { value, expiresAt: this.now() + CACHE_TTL_MS });
    return value;
  }

  async write(settings: AppSettings): Promise<void> {
    await this.store.writeJson(SETTINGS_KEY, settings);
    cache.set(this.storeName, { value: settings, expiresAt: this.now() + CACHE_TTL_MS });
  }
}

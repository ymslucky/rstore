import {
  API_ERROR_CODES,
  DEFAULT_SETTINGS,
  SETTINGS_BOUNDS,
  type AppSettings,
} from '../../../lib/contracts';
import { AppError } from './errors';

export const SETTINGS_KEY = 'settings/config.json';

function readInteger(
  value: unknown,
  bounds: { min: number; max: number },
  fallback: number,
): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(bounds.max, Math.max(bounds.min, Math.trunc(numeric)));
}

/**
 * 宽松归一化：读取存储里的设置时使用。
 * 缺失/非法项回退默认值，越界项裁剪到合法区间，保证服务永远有一份可用配置。
 */
export function normalizeSettings(input: unknown): AppSettings {
  const source = (typeof input === 'object' && input !== null ? input : {}) as Record<
    string,
    unknown
  >;
  return {
    maxFileBytes: readInteger(
      source.maxFileBytes,
      SETTINGS_BOUNDS.maxFileBytes,
      DEFAULT_SETTINGS.maxFileBytes,
    ),
    maxProxyBytes: readInteger(
      source.maxProxyBytes,
      SETTINGS_BOUNDS.maxProxyBytes,
      DEFAULT_SETTINGS.maxProxyBytes,
    ),
    maxList: readInteger(source.maxList, SETTINGS_BOUNDS.maxList, DEFAULT_SETTINGS.maxList),
    uploadUrlTtlSeconds: readInteger(
      source.uploadUrlTtlSeconds,
      SETTINGS_BOUNDS.uploadUrlTtlSeconds,
      DEFAULT_SETTINGS.uploadUrlTtlSeconds,
    ),
  };
}

function requireInteger(name: string, value: unknown, bounds: { min: number; max: number }): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric) || !Number.isInteger(numeric)) {
    throw new AppError(API_ERROR_CODES.invalidSettings, `${name} 必须是整数。`, 400);
  }
  if (numeric < bounds.min || numeric > bounds.max) {
    throw new AppError(
      API_ERROR_CODES.invalidSettings,
      `${name} 需要在 ${bounds.min} 到 ${bounds.max} 之间。`,
      400,
    );
  }
  return numeric;
}

/** 严格校验：来自界面的写入必须合法，不做静默裁剪 */
export function validateSettings(input: unknown): AppSettings {
  if (typeof input !== 'object' || input === null) {
    throw new AppError(API_ERROR_CODES.invalidSettings, '设置格式不合法。', 400);
  }
  const source = input as Record<string, unknown>;

  const settings: AppSettings = {
    maxFileBytes: requireInteger('直传上限', source.maxFileBytes, SETTINGS_BOUNDS.maxFileBytes),
    maxProxyBytes: requireInteger('中转上限', source.maxProxyBytes, SETTINGS_BOUNDS.maxProxyBytes),
    maxList: requireInteger('列表上限', source.maxList, SETTINGS_BOUNDS.maxList),
    uploadUrlTtlSeconds: requireInteger(
      '链接有效期',
      source.uploadUrlTtlSeconds,
      SETTINGS_BOUNDS.uploadUrlTtlSeconds,
    ),
  };

  if (settings.maxProxyBytes === 0) {
    // 0 表示关闭中转，合法
    return settings;
  }
  if (settings.maxProxyBytes > settings.maxFileBytes) {
    throw new AppError(
      API_ERROR_CODES.invalidSettings,
      '中转上限不能大于直传上限。',
      400,
    );
  }
  return settings;
}

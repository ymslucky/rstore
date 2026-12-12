import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryFileStore } from '../cloud-functions/_lib/adapters/memory';
import { AppError } from '../cloud-functions/_lib/domain/errors';
import {
  normalizeSettings,
  validateSettings,
} from '../cloud-functions/_lib/domain/settings';
import {
  resetSettingsCache,
  SettingsRepository,
} from '../cloud-functions/_lib/repositories/settings-repository';
import { createSettingsService } from '../cloud-functions/_lib/services/settings-service';
import {
  API_ERROR_CODES,
  DEFAULT_SETTINGS,
  SETTINGS_BOUNDS,
} from '../lib/contracts';

describe('normalizeSettings（读取时的宽松归一化）', () => {
  it('缺失时用默认值', () => {
    assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
    assert.deepEqual(normalizeSettings({}), DEFAULT_SETTINGS);
  });

  it('越界值裁剪到合法区间', () => {
    const settings = normalizeSettings({
      maxFileBytes: SETTINGS_BOUNDS.maxFileBytes.max + 1,
      maxProxyBytes: -1,
      maxList: 0,
      uploadUrlTtlSeconds: Number.NaN,
    });
    assert.equal(settings.maxFileBytes, SETTINGS_BOUNDS.maxFileBytes.max);
    assert.equal(settings.maxProxyBytes, SETTINGS_BOUNDS.maxProxyBytes.min);
    assert.equal(settings.maxList, SETTINGS_BOUNDS.maxList.min);
    assert.equal(settings.uploadUrlTtlSeconds, DEFAULT_SETTINGS.uploadUrlTtlSeconds);
  });

  it('合法值原样保留', () => {
    const settings = normalizeSettings({
      maxFileBytes: 10 * 1024 * 1024,
      maxProxyBytes: 2 * 1024 * 1024,
      maxList: 50,
      uploadUrlTtlSeconds: 300,
    });
    assert.deepEqual(settings, {
      maxFileBytes: 10 * 1024 * 1024,
      maxProxyBytes: 2 * 1024 * 1024,
      maxList: 50,
      uploadUrlTtlSeconds: 300,
    });
  });
});

describe('validateSettings（写入时的严格校验）', () => {
  it('合法设置直接通过', () => {
    const settings = validateSettings(DEFAULT_SETTINGS);
    assert.deepEqual(settings, DEFAULT_SETTINGS);
  });

  it('非整数/缺字段/越界都报 INVALID_SETTINGS', () => {
    for (const input of [
      {},
      { ...DEFAULT_SETTINGS, maxFileBytes: 1.5 },
      { ...DEFAULT_SETTINGS, maxFileBytes: 'abc' },
      { ...DEFAULT_SETTINGS, maxList: 0 },
      { ...DEFAULT_SETTINGS, uploadUrlTtlSeconds: 10 },
    ]) {
      assert.throws(
        () => validateSettings(input),
        (error: unknown) => {
          assert.ok(error instanceof AppError);
          assert.equal(error.code, API_ERROR_CODES.invalidSettings);
          return true;
        },
      );
    }
  });

  it('中转上限大于直传上限时报错，0 表示关闭中转且合法', () => {
    assert.throws(
      () =>
        validateSettings({
          ...DEFAULT_SETTINGS,
          maxFileBytes: 2 * 1024 * 1024,
          maxProxyBytes: 3 * 1024 * 1024,
        }),
      (error: unknown) => error instanceof AppError && error.code === API_ERROR_CODES.invalidSettings,
    );

    const disabled = validateSettings({ ...DEFAULT_SETTINGS, maxProxyBytes: 0 });
    assert.equal(disabled.maxProxyBytes, 0);
  });
});

describe('SettingsRepository', () => {
  it('没有存储值时返回默认值', async () => {
    resetSettingsCache();
    const store = new MemoryFileStore();
    const repository = new SettingsRepository(store, 'test-store');

    assert.deepEqual(await repository.read(), DEFAULT_SETTINGS);
  });

  it('写入后可读回，并同步缓存', async () => {
    resetSettingsCache();
    const store = new MemoryFileStore();
    const repository = new SettingsRepository(store, 'test-store');
    const custom = { ...DEFAULT_SETTINGS, maxFileBytes: 8 * 1024 * 1024, maxProxyBytes: 0 };

    await repository.write(custom);
    assert.deepEqual(await repository.read(), custom);
    assert.deepEqual(await store.readJson('settings/config.json'), custom);
  });

  it('缓存过期后会重新读存储（模拟其他实例改了设置）', async () => {
    resetSettingsCache();
    const store = new MemoryFileStore();
    let now = 0;
    const repository = new SettingsRepository(store, 'test-store', () => now);

    await repository.read();
    const updated = { ...DEFAULT_SETTINGS, maxList: 42 };
    await store.writeJson('settings/config.json', updated);

    // 仍在缓存期内：读到旧值
    assert.equal((await repository.read()).maxList, DEFAULT_SETTINGS.maxList);
    // 超过 TTL：重新读取
    now += 10_000;
    assert.equal((await repository.read()).maxList, 42);
  });
});

describe('SettingsService', () => {
  it('update 校验并持久化，get 返回最新值', async () => {
    resetSettingsCache();
    const store = new MemoryFileStore();
    const service = createSettingsService(new SettingsRepository(store, 'test-store'));

    const updated = await service.update({ ...DEFAULT_SETTINGS, maxList: 99 });
    assert.equal(updated.maxList, 99);
    assert.equal((await service.get()).maxList, 99);
  });

  it('update 非法设置时抛错且不写存储', async () => {
    resetSettingsCache();
    const store = new MemoryFileStore();
    const service = createSettingsService(new SettingsRepository(store, 'test-store'));

    await assert.rejects(service.update({ ...DEFAULT_SETTINGS, maxList: -1 }));
    assert.equal(await store.readJson('settings/config.json'), null);
  });
});

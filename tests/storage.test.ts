import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryFileStore } from '../cloud-functions/_lib/adapters/memory';
import {
  BUILTIN_STORAGE,
  resetStoragesCache,
  StoragesRepository,
} from '../cloud-functions/_lib/repositories/storages-repository';
import { createStorageService } from '../cloud-functions/_lib/services/storage-service';
import { effectiveLimits } from '../cloud-functions/_lib/domain/limits';

function makeService() {
  resetStoragesCache();
  const store = new MemoryFileStore();
  return { store, service: createStorageService(new StoragesRepository(store, 'test-store')) };
}

describe('存储注册表', () => {
  it('默认只有内置 Blob 存储', async () => {
    const { service } = makeService();
    const { storages } = await service.list();
    assert.equal(storages.length, 1);
    assert.equal(storages[0].id, BUILTIN_STORAGE.id);
    assert.equal(storages[0].builtin, true);
  });

  it('新增 S3 存储后密钥不回显', async () => {
    const { service } = makeService();
    const { storages } = await service.save({
      name: '素材库',
      kind: 's3',
      s3: {
        endpoint: 'https://example.r2.cloudflarestorage.com',
        region: 'auto',
        bucket: 'rstore',
        accessKeyId: 'AKIAEXAMPLE',
        secretAccessKey: 'top-secret',
      },
    });
    const added = storages.find((storage) => storage.name === '素材库');
    assert.ok(added?.s3);
    assert.equal(added.s3?.hasSecret, true);
    assert.equal(JSON.stringify(storages).includes('top-secret'), false);
    assert.equal(added.s3?.accessKeyHint, 'MPLE');
  });

  it('编辑时留空密钥会保留原密钥', async () => {
    const { store, service } = makeService();
    const created = await service.save({
      name: 'S3',
      kind: 's3',
      s3: {
        endpoint: 'https://s3.example.com',
        region: 'auto',
        bucket: 'b',
        accessKeyId: 'AK',
        secretAccessKey: 'keep-me',
      },
    });
    const id = created.storages.find((storage) => storage.name === 'S3')!.id;
    await service.save({
      id,
      name: 'S3 改名',
      kind: 's3',
      s3: { endpoint: 'https://s3.example.com', region: 'auto', bucket: 'b', accessKeyId: '' },
    });
    const raw = (await store.readJson('settings/storages.json')) as Array<{
      id: string;
      name: string;
      s3?: { secretAccessKey: string };
    }>;
    const saved = raw.find((storage) => storage.id === id)!;
    assert.equal(saved.name, 'S3 改名');
    assert.equal(saved.s3?.secretAccessKey, 'keep-me');
  });

  it('Endpoint 必须是 https 且内置存储不可删除', async () => {
    const { service } = makeService();
    await assert.rejects(
      service.save({
        name: 'bad',
        kind: 's3',
        s3: { endpoint: 'http://insecure', region: 'auto', bucket: 'b', accessKeyId: 'a', secretAccessKey: 's' },
      }),
    );
    await assert.rejects(service.remove(BUILTIN_STORAGE.id));
  });

  it('删除自定义存储', async () => {
    const { service } = makeService();
    const created = await service.save({
      name: '临时',
      kind: 's3',
      s3: {
        endpoint: 'https://s3.example.com',
        region: 'auto',
        bucket: 'b',
        accessKeyId: 'AK',
        secretAccessKey: 's',
      },
    });
    const id = created.storages.find((storage) => storage.name === '临时')!.id;
    const { storages } = await service.remove(id);
    assert.equal(storages.some((storage) => storage.id === id), false);
  });
});

describe('存储级单文件上限', () => {
  it('保存并回显存储级上限，留空回落默认', async () => {
    const { service } = makeService();
    const created = await service.save({
      name: '大文件库',
      kind: 's3',
      maxFileBytes: 1024 * 1024 * 1024,
      s3: {
        endpoint: 'https://s3.example.com',
        region: 'auto',
        bucket: 'b',
        accessKeyId: 'AK',
        secretAccessKey: 's',
      },
    });
    const added = created.storages.find((storage) => storage.name === '大文件库')!;
    assert.equal(added.maxFileBytes, 1024 * 1024 * 1024);

    const cleared = await service.save({
      id: added.id,
      name: '大文件库',
      kind: 's3',
      maxFileBytes: null,
      s3: { endpoint: 'https://s3.example.com', region: 'auto', bucket: 'b', accessKeyId: '' },
    });
    assert.equal(cleared.storages.find((storage) => storage.id === added.id)?.maxFileBytes, undefined);
  });

  it('内置存储可以覆盖全局上限', async () => {
    const { service } = makeService();
    const updated = await service.save({ id: 'blob', name: '本地存储', kind: 'blob', maxFileBytes: 50 * 1024 * 1024 });
    assert.equal(updated.storages[0].maxFileBytes, 50 * 1024 * 1024);
  });

  it('生效限制：S3 默认 500MB，Blob 跟随全局', () => {
    const settings = { maxFileBytes: 24 * 1024 * 1024, maxProxyBytes: 4 * 1024 * 1024, maxList: 200, uploadUrlTtlSeconds: 600 };
    const blob = { id: 'blob', name: '本地', kind: 'blob' as const };
    const s3 = { id: 's3', name: 'S3', kind: 's3' as const };
    assert.equal(effectiveLimits(settings, blob).maxFileBytes, settings.maxFileBytes);
    assert.equal(effectiveLimits(settings, s3).maxFileBytes, 500 * 1024 * 1024);
    assert.equal(
      effectiveLimits(settings, { ...s3, maxFileBytes: 1024 }).maxFileBytes,
      1024,
    );
  });
});
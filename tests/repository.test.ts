import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryFileStore } from '../cloud-functions/_lib/adapters/memory';
import { readConfig } from '../cloud-functions/_lib/config';
import { metaKeyOf } from '../cloud-functions/_lib/domain/file';
import { FileRepository } from '../cloud-functions/_lib/repositories/file-repository';
import { mapWithConcurrency } from '../cloud-functions/_lib/utils/concurrency';

const config = readConfig();

function makeRepo(store = new MemoryFileStore()) {
  return { store, repo: new FileRepository(store, config) };
}

describe('FileRepository', () => {
  it('列表过滤元信息文件，并按上传时间倒序', async () => {
    const { store, repo } = makeRepo();
    store.seedBinary('files/2026/12/a.png', 'a');
    store.seedBinary('files/2026/12/b.png', 'b');
    await repo.writeMeta('files/2026/12/a.png', {
      name: 'A.png',
      size: 1,
      type: 'image/png',
      uploadedAt: 100,
    });
    await repo.writeMeta('files/2026/12/b.png', {
      name: 'B.png',
      size: 2,
      type: 'image/png',
      uploadedAt: 200,
    });

    const items = await repo.list();
    assert.deepEqual(
      items.map((item) => item.name),
      ['B.png', 'A.png'],
    );
    assert.equal(
      items.some((item) => item.key.endsWith('.meta.json')),
      false,
    );
  });

  it('元信息缺失时用 key 兜底，不抛错', async () => {
    const { store, repo } = makeRepo();
    store.seedBinary('files/2026/12/orphan.png', 'x');

    const items = await repo.list();
    assert.equal(items.length, 1);
    assert.equal(items[0].name, 'orphan.png');
    assert.equal(items[0].size, 0);
    assert.equal(items[0].uploadedAt, 0);
  });

  it('元信息结构非法时按缺失处理', async () => {
    const { store, repo } = makeRepo();
    store.seedBinary('files/2026/12/bad.png', 'x');
    await store.writeJson(metaKeyOf('files/2026/12/bad.png', config), { size: 3 });

    assert.equal(await repo.readMeta('files/2026/12/bad.png'), null);
  });

  it('删除同时移除对象与元信息', async () => {
    const { store, repo } = makeRepo();
    store.seedBinary('files/2026/12/c.png', 'c');
    await repo.writeMeta('files/2026/12/c.png', {
      name: 'c.png',
      size: 1,
      type: 'image/png',
      uploadedAt: 1,
    });

    await repo.remove('files/2026/12/c.png');
    assert.equal(store.has('files/2026/12/c.png'), false);
    assert.equal(store.has(metaKeyOf('files/2026/12/c.png', config)), false);
  });

  it('列表读取元信息的并发不超过上限', async () => {
    class CountingStore extends MemoryFileStore {
      active = 0;
      maxActive = 0;

      override async readJson(key: string): Promise<unknown | null> {
        this.active += 1;
        this.maxActive = Math.max(this.maxActive, this.active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        const value = await super.readJson(key);
        this.active -= 1;
        return value;
      }
    }

    const store = new CountingStore();
    for (let index = 0; index < 20; index += 1) {
      store.seedBinary(`files/2026/12/${index}.png`, 'x');
    }

    const repo = new FileRepository(store, config);
    await repo.list();
    assert.ok(store.maxActive <= 8, `并发 ${store.maxActive} 超过上限`);
  });
});

describe('mapWithConcurrency', () => {
  it('保持顺序并限制并发', async () => {
    let active = 0;
    let maxActive = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return value * 2;
    });

    assert.deepEqual(result, [2, 4, 6, 8, 10]);
    assert.ok(maxActive <= 2);
  });
});

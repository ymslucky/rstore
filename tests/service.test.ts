import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryFileStore } from '../cloud-functions/_lib/adapters/memory';
import { AppError } from '../cloud-functions/_lib/domain/errors';
import type { FileStore } from '../cloud-functions/_lib/ports/file-store';
import { createFilesService } from '../cloud-functions/_lib/services/files-service';
import { API_ERROR_CODES, DEFAULT_SETTINGS } from '../lib/contracts';

function makeService(store = new MemoryFileStore()) {
  return { store, service: createFilesService(store, DEFAULT_SETTINGS) };
}

async function rejectsWith(
  promise: Promise<unknown>,
  code: string,
  status?: number,
): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AppError, `期望 AppError，实际 ${String(error)}`);
    assert.equal(error.code, code);
    if (status !== undefined) assert.equal(error.status, status);
    return true;
  });
}

describe('requestUpload', () => {
  it('大小非法时报 INVALID_SIZE', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.requestUpload({ name: 'a.png', size: -1, type: 'image/png' }),
      API_ERROR_CODES.invalidSize,
      400,
    );
  });

  it('超过直传上限时报 FILE_TOO_LARGE', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.requestUpload({ name: 'a.png', size: DEFAULT_SETTINGS.maxFileBytes + 1, type: 'image/png' }),
      API_ERROR_CODES.fileTooLarge,
      413,
    );
  });

  it('成功返回票据，MIME 归一化', async () => {
    const { service } = makeService();
    const ticket = await service.requestUpload({ name: '图.PNG', size: 10, type: 'IMAGE/PNG' });

    assert.equal(ticket.name, '图.PNG');
    assert.equal(ticket.size, 10);
    assert.equal(ticket.contentType, 'image/png');
    assert.ok(ticket.key.startsWith('files/'));
    assert.ok(ticket.url.includes('memory://presign/'));
  });
});

describe('proxyUpload', () => {
  it('写入对象与元信息', async () => {
    const { store, service } = makeService();
    const body = new TextEncoder().encode('hello').buffer;
    const item = await service.proxyUpload({ name: 'a.txt', type: 'text/plain', size: 5, body });

    assert.equal(item.name, 'a.txt');
    assert.equal(item.size, 5);
    assert.equal(item.type, 'text/plain');
    assert.equal(store.has(item.key), true);
    assert.equal((await store.readJson(`${item.key}.meta.json`))! !== null, true);
  });

  it('声明大小或实际大小超限时报 FALLBACK_TOO_LARGE', async () => {
    const { service } = makeService();

    await rejectsWith(
      service.proxyUpload({
        name: 'big.bin',
        type: 'application/octet-stream',
        size: DEFAULT_SETTINGS.maxProxyBytes + 1,
        body: new ArrayBuffer(1),
      }),
      API_ERROR_CODES.proxyTooLarge,
      413,
    );

    await rejectsWith(
      service.proxyUpload({
        name: 'big2.bin',
        type: 'application/octet-stream',
        size: 1,
        body: new ArrayBuffer(DEFAULT_SETTINGS.maxProxyBytes + 1),
      }),
      API_ERROR_CODES.proxyTooLarge,
    );
  });

  it('空文件报 EMPTY_FILE', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.proxyUpload({ name: 'e.txt', type: 'text/plain', size: 0, body: new ArrayBuffer(0) }),
      API_ERROR_CODES.emptyFile,
      400,
    );
  });

  it('设置里关闭中转时拒绝中转上传', async () => {
    const service = createFilesService(new MemoryFileStore(), {
      ...DEFAULT_SETTINGS,
      maxProxyBytes: 0,
    });
    await rejectsWith(
      service.proxyUpload({
        name: 'a.txt',
        type: 'text/plain',
        size: 1,
        body: new TextEncoder().encode('x').buffer,
      }),
      API_ERROR_CODES.proxyDisabled,
      403,
    );
  });
});

describe('complete', () => {
  it('对象不存在时报 UPLOAD_NOT_FOUND', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.complete({
        key: 'files/2026/12/none.png',
        name: 'n.png',
        size: 1,
        type: 'image/png',
      }),
      API_ERROR_CODES.uploadNotFound,
      404,
    );
  });

  it('对象存在时写入元信息并返回 item', async () => {
    const { store, service } = makeService();
    store.seedBinary('files/2026/12/ok.png', 'x');
    const item = await service.complete({
      key: 'files/2026/12/ok.png',
      name: 'ok.png',
      size: 1,
      type: 'image/png',
    });

    assert.ok(item.uploadedAt > 0);
    assert.notEqual(await store.readJson('files/2026/12/ok.png.meta.json'), null);
  });

  it('存在性未知时仍按成功处理（存储不支持校验）', async () => {
    const memory = new MemoryFileStore();
    const unknownStore: FileStore = Object.assign(memory, {
      head: async () => 'unknown' as const,
    });
    const service = createFilesService(unknownStore, DEFAULT_SETTINGS);

    const item = await service.complete({
      key: 'files/2026/12/maybe.png',
      name: 'maybe.png',
      size: 2,
      type: 'image/png',
    });
    assert.equal(item.key, 'files/2026/12/maybe.png');
  });

  it('非法 key 报 INVALID_KEY', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.complete({ key: '../etc/passwd', name: 'x', size: 1, type: 'text/plain' }),
      API_ERROR_CODES.invalidKey,
      400,
    );
  });
});

describe('delete / download', () => {
  it('删除移除对象', async () => {
    const { store, service } = makeService();
    store.seedBinary('files/2026/12/d.png', 'x');
    await service.delete('files/2026/12/d.png');
    assert.equal(store.has('files/2026/12/d.png'), false);
  });

  it('下载不存在的文件报 FILE_NOT_FOUND', async () => {
    const { service } = makeService();
    await rejectsWith(
      service.download('files/2026/12/none.png'),
      API_ERROR_CODES.fileNotFound,
      404,
    );
  });

  it('下载使用元信息里的文件名与 MIME', async () => {
    const { store, service } = makeService();
    store.seedBinary('files/2026/12/d.png', 'x');
    await store.writeJson('files/2026/12/d.png.meta.json', {
      name: '下载.png',
      size: 1,
      type: 'image/png',
      uploadedAt: 1,
    });

    const target = await service.download('files/2026/12/d.png');
    assert.equal(target.name, '下载.png');
    assert.equal(target.type, 'image/png');
  });
});

describe('rename / batchDelete / list 分页', () => {
  it('重命名只改主名并保留扩展名', async () => {
    const { store, service } = makeService();
    store.seedBinary('files/2026/12/a.png', 'x');
    await store.writeJson('files/2026/12/a.png.meta.json', {
      name: 'a.png', size: 1, type: 'image/png', uploadedAt: 1,
    });

    const item = await service.rename({ key: 'files/2026/12/a.png', name: '新名字.png' });
    assert.equal(item.name, '新名字.png');
    assert.equal(((await store.readJson('files/2026/12/a.png.meta.json')) as { name: string }).name, '新名字.png');
  });

  it('非法主名报 INVALID_NAME', async () => {
    const { store, service } = makeService();
    store.seedBinary('files/2026/12/a.png', 'x');
    await rejectsWith(service.rename({ key: 'files/2026/12/a.png', name: '   ' }), 'INVALID_NAME', 400);
  });

  it('批量删除返回成功与失败明细', async () => {
    const { store, service } = makeService();
    store.seedBinary('files/2026/12/a.png', 'x');
    store.seedBinary('files/2026/12/b.png', 'x');

    const result = await service.batchDelete({ keys: ['files/2026/12/a.png', 'files/2026/12/b.png', 'bad-key'] });
    assert.equal(result.deleted.length, 2);
    assert.equal(result.failed.length, 1);
    assert.equal(store.has('files/2026/12/a.png'), false);
  });

  it('批量删除超过上限报 BATCH_TOO_LARGE', async () => {
    const { service } = makeService();
    const keys = Array.from({ length: 51 }, (_, index) => `files/2026/12/${index}.png`);
    await rejectsWith(service.batchDelete({ keys }), 'BATCH_TOO_LARGE', 400);
  });

  it('分页返回 nextCursor', async () => {
    const { store, service } = makeService();
    for (let index = 0; index < 3; index += 1) store.seedBinary(`files/2026/12/${index}.png`, 'x');

    const first = await service.list({ limit: 2 });
    assert.equal(first.files.length, 2);
    assert.ok(first.nextCursor);
    const second = await service.list({ limit: 2, cursor: first.nextCursor });
    assert.equal(second.files.length, 1);
    assert.equal(second.nextCursor, undefined);
  });

  it('文本预览截断并拒绝非文本类型', async () => {
    const { store, service } = makeService();
    store.seedBinary('files/2026/12/a.txt', 'hello');
    await store.writeJson('files/2026/12/a.txt.meta.json', {
      name: 'a.txt', size: 5, type: 'text/plain', uploadedAt: 1,
    });
    assert.equal((await service.preview({ key: 'files/2026/12/a.txt' })).text, 'hello');

    store.seedBinary('files/2026/12/a.png', 'x');
    await rejectsWith(service.preview({ key: 'files/2026/12/a.png' }), 'PREVIEW_UNSUPPORTED', 415);
  });
});
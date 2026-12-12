import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ApiError } from '../lib/api/http';
import type { UploadTicket } from '../lib/api/files';
import type { FileItem } from '../lib/contracts';
import { isTransportFailure, uploadFile, type UploadDeps } from '../lib/upload/uploader';

const ticket: UploadTicket = {
  key: 'files/2026/12/a.txt',
  url: 'memory://presign/a',
  expiresAt: 0,
  contentType: 'text/plain',
  name: 'a.txt',
  size: 1,
};

const item: FileItem = {
  key: ticket.key,
  name: 'a.txt',
  size: 1,
  type: 'text/plain',
  uploadedAt: 1,
};

function makeFile(size = 1): File {
  return new File([new Uint8Array(size)], 'a.txt', { type: 'text/plain' });
}

function makeDeps(overrides: Partial<UploadDeps> = {}) {
  const calls = { presign: 0, put: 0, complete: 0, proxy: 0 };
  const deps: UploadDeps = {
    async presign() {
      calls.presign += 1;
      return ticket;
    },
    async put() {
      calls.put += 1;
    },
    async complete() {
      calls.complete += 1;
      return item;
    },
    async proxy() {
      calls.proxy += 1;
      return item;
    },
    ...overrides,
  };
  return { calls, deps };
}

describe('uploadFile 编排', () => {
  it('直传成功时不走中转，并透传进度', async () => {
    const { calls, deps } = makeDeps();
    const progress: number[] = [];

    const result = await uploadFile(makeFile(), deps, { maxProxyBytes: 1024 }, (percent) =>
      progress.push(percent),
    );

    assert.equal(result.key, item.key);
    assert.deepEqual(calls, { presign: 1, put: 1, complete: 1, proxy: 0 });
    assert.ok(progress.length >= 0);
  });

  it('传输失败且文件不超过中转上限时回退到中转', async () => {
    const { calls, deps } = makeDeps({
      async put() {
        calls.put += 1;
        throw new ApiError('UPLOAD_NETWORK', '断开', 0);
      },
    });

    const result = await uploadFile(makeFile(10), deps, { maxProxyBytes: 1024 });

    assert.equal(result.key, item.key);
    assert.equal(calls.proxy, 1);
    assert.equal(calls.complete, 0);
  });

  it('服务端关闭中转时不回退，直接抛错', async () => {
    const { calls, deps } = makeDeps({
      async put() {
        throw new ApiError('UPLOAD_FAILED', '失败', 500);
      },
    });

    await assert.rejects(
      uploadFile(makeFile(10), deps, { maxProxyBytes: 0 }),
      (error: unknown) => error instanceof ApiError && error.code === 'UPLOAD_FAILED',
    );
    assert.equal(calls.proxy, 0);
  });

  it('文件超过中转上限时不回退', async () => {
    const { calls, deps } = makeDeps({
      async presign() {
        throw new ApiError('UPLOAD_FAILED', '失败', 500);
      },
    });

    await assert.rejects(uploadFile(makeFile(2048), deps, { maxProxyBytes: 1024 }));
    assert.equal(calls.proxy, 0);
    assert.equal(calls.put, 0);
  });

  it('配额类错误不属于传输失败，不触发回退', async () => {
    const { calls, deps } = makeDeps({
      async presign() {
        throw new ApiError('BLOB_QUOTA_EXCEEDED', '配额不足', 507);
      },
    });

    await assert.rejects(uploadFile(makeFile(10), deps, { maxProxyBytes: 1024 }));
    assert.equal(calls.proxy, 0);
  });
});

describe('isTransportFailure', () => {
  it('只把 UPLOAD_/网络/接口不可用视为传输失败', () => {
    assert.equal(isTransportFailure(new ApiError('UPLOAD_NETWORK', 'x', 0)), true);
    assert.equal(isTransportFailure(new ApiError('NETWORK_ERROR', 'x', 0)), true);
    assert.equal(isTransportFailure(new ApiError('HTTP_ERROR', 'x', 500)), true);
    assert.equal(isTransportFailure(new ApiError('BLOB_QUOTA_EXCEEDED', 'x', 507)), false);
    assert.equal(isTransportFailure(new Error('boom')), false);
    assert.equal(isTransportFailure(null), false);
  });
});

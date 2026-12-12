process.env.RSTORE_AUTH_DISABLED = '1';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { API_ERROR_CODES } from '../lib/contracts';
import { AppError } from '../cloud-functions/_lib/domain/errors';
import {
  attachmentHeaders,
  createHandler,
  readJsonBody,
} from '../cloud-functions/_lib/http/handler';

const context = (request: Request) => ({ request });

describe('createHandler', () => {
  it('成功响应带 request id', async () => {
    const handler = createHandler(async () => new Response('ok', { status: 200 }));
    const response = await handler(context(new Request('http://localhost/api/files')));

    assert.equal(response.status, 200);
    assert.ok(response.headers.get('X-Request-Id'));
  });

  it('AppError 映射为错误信封', async () => {
    const handler = createHandler(async () => {
      throw new AppError(API_ERROR_CODES.invalidKey, '文件标识不合法。', 400);
    });
    const response = await handler(context(new Request('http://localhost/api/files')));

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: { code: API_ERROR_CODES.invalidKey, message: '文件标识不合法。' },
    });
  });

  it('未知异常收敛为 500，且不泄露内部 message', async () => {
    const handler = createHandler(async () => {
      throw new Error('数据库密码是 xxx');
    });
    const response = await handler(context(new Request('http://localhost/api/files')));

    assert.equal(response.status, 500);
    const body = (await response.json()) as { error: { code: string; message: string } };
    assert.equal(body.error.code, API_ERROR_CODES.internal);
    assert.equal(body.error.message.includes('xxx'), false);
  });
});

describe('readJsonBody', () => {
  it('非法 JSON 报 INVALID_BODY', async () => {
    const request = new Request('http://localhost/api/files', {
      method: 'POST',
      body: 'not-json',
      headers: { 'Content-Type': 'application/json' },
    });

    await assert.rejects(readJsonBody({ request }), (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.code, API_ERROR_CODES.invalidBody);
      assert.equal(error.status, 400);
      return true;
    });
  });
});

describe('attachmentHeaders', () => {
  it('中文文件名使用 RFC 5987 编码，并强制附件', () => {
    const headers = attachmentHeaders('报价 2026.pdf', 'application/pdf');
    assert.ok(headers['Content-Disposition'].includes('attachment;'));
    assert.ok(headers['Content-Disposition'].includes("filename*=UTF-8''"));
    assert.ok(headers['Content-Disposition'].includes(encodeURIComponent('报价 2026.pdf')));
    assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  });
});

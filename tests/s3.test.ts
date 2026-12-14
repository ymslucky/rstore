import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { describe, it } from 'node:test';

import { S3FileStore, S3RequestError, type S3Config } from '../cloud-functions/_lib/adapters/s3';

const config: S3Config = {
  endpoint: 'https://s3.us-east-1.amazonaws.com',
  region: 'us-east-1',
  bucket: 'rstore',
  accessKeyId: 'AKIAEXAMPLE',
  secretAccessKey: 'test-secret-key',
};

type CapturedRequest = {
  url: string;
  method: string;
  headers: Headers;
  body: BodyInit | null;
};

/** 注入式 fetch：记录请求并交给 handler 造响应 */
function makeFetch(handler: (request: CapturedRequest) => Response | Promise<Response>) {
  const calls: CapturedRequest[] = [];
  const fetchImpl: typeof fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const request: CapturedRequest = {
      url,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: init.body ?? null,
    };
    calls.push(request);
    return handler(request);
  };
  return { calls, fetchImpl };
}

function xmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/xml' },
  });
}

function rfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

/** 独立实现 SigV4 预签名校验，避免测试只是在复读被测代码的中间结果 */
function expectedPresignSignature(method: string, urlString: string, cfg: S3Config): string {
  const url = new URL(urlString);
  const pairs = [...url.searchParams.entries()]
    .filter(([name]) => name !== 'X-Amz-Signature')
    .map(([name, value]) => [rfc3986(name), rfc3986(value)] as const)
    .sort((left, right) => {
      if (left[0] !== right[0]) return left[0] < right[0] ? -1 : 1;
      if (left[1] !== right[1]) return left[1] < right[1] ? -1 : 1;
      return 0;
    });
  const query = pairs.map(([name, value]) => `${name}=${value}`).join('&');
  const canonicalRequest = [
    method,
    url.pathname,
    query,
    `host:${url.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const amzDate = url.searchParams.get('X-Amz-Date') ?? '';
  const scope = url.searchParams.get('X-Amz-Credential')?.split('/').slice(1).join('/') ?? '';
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
  ].join('\n');
  const dateKey = hmac(`AWS4${cfg.secretAccessKey}`, amzDate.slice(0, 8));
  const key = hmac(hmac(hmac(dateKey, cfg.region), 's3'), 'aws4_request');
  return createHmac('sha256', key).update(stringToSign, 'utf8').digest('hex');
}

describe('S3FileStore', () => {
  it('PUT 使用 SigV4 头签名与真实 payload 的 SHA256', async () => {
    const { calls, fetchImpl } = makeFetch(() => new Response(null, { status: 200 }));
    const store = new S3FileStore(config, fetchImpl);
    const payload = new TextEncoder().encode('hello s3');

    await store.put('files/2026/12/a.txt', payload.buffer as ArrayBuffer, {
      contentType: 'text/plain',
    });

    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.method, 'PUT');
    assert.match(
      call.headers.get('authorization') ?? '',
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/\d{8}\/us-east-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
    const expectedHash = createHash('sha256').update(payload).digest('hex');
    assert.match(expectedHash, /^[0-9a-f]{64}$/);
    assert.equal(call.headers.get('x-amz-content-sha256'), expectedHash);
    assert.equal(call.headers.get('content-type'), 'text/plain');
    assert.equal(new URL(call.url).pathname, '/rstore/files/2026/12/a.txt');
  });

  it('presignPut 返回带 X-Amz-Signature 的可直接 PUT 的 URL', async () => {
    const { calls, fetchImpl } = makeFetch(() => new Response(null, { status: 200 }));
    const store = new S3FileStore(config, fetchImpl);
    const before = Date.now();

    const ticket = await store.presignPut('files/2026/12/a b.txt', {
      contentType: 'text/plain',
      expireSeconds: 600,
    });

    assert.equal(calls.length, 0, '预签名不应发出网络请求');
    const url = new URL(ticket.url);
    const amzDate = url.searchParams.get('X-Amz-Date');
    assert.ok(amzDate);
    assert.match(amzDate, /^\d{8}T\d{6}Z$/);
    assert.equal(url.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
    assert.equal(
      url.searchParams.get('X-Amz-Credential'),
      `AKIAEXAMPLE/${amzDate.slice(0, 8)}/us-east-1/s3/aws4_request`,
    );
    assert.equal(url.searchParams.get('X-Amz-Expires'), '600');
    assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'content-type;host');
    assert.match(url.searchParams.get('X-Amz-Signature') ?? '', /^[0-9a-f]{64}$/);
    assert.equal(url.pathname, '/rstore/files/2026/12/a%20b.txt');
    assert.ok(ticket.expiresAt >= before + 600_000 && ticket.expiresAt <= Date.now() + 600_000);
  });

  it('presignPut 的签名对应 PUT，可被独立校验', async () => {
    const { fetchImpl } = makeFetch(() => new Response(null, { status: 200 }));
    const store = new S3FileStore(config, fetchImpl);

    const { url } = await store.presignPut('files/2026/12/b.txt');
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('X-Amz-SignedHeaders'), 'host');
    assert.equal(
      parsed.searchParams.get('X-Amz-Signature'),
      expectedPresignSignature('PUT', url, config),
    );
    assert.notEqual(
      parsed.searchParams.get('X-Amz-Signature'),
      expectedPresignSignature('GET', url, config),
    );
  });

  it('list 解析 Key / NextContinuationToken，并正确传递 continuation-token', async () => {
    const firstPage = `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
      <IsTruncated>true</IsTruncated>
      <Contents><Key>files/2026/12/a.txt</Key></Contents>
      <Contents><Key>files/2026/12/b&amp;c&apos;d.txt</Key></Contents>
      <NextContinuationToken>1/abc+def=</NextContinuationToken>
    </ListBucketResult>`;
    const secondPage = `<ListBucketResult>
      <IsTruncated>false</IsTruncated>
      <Contents><Key>files/2026/12/c.txt</Key></Contents>
    </ListBucketResult>`;
    const { calls, fetchImpl } = makeFetch((request) => {
      const cursor = new URL(request.url).searchParams.get('continuation-token');
      return xmlResponse(cursor ? secondPage : firstPage);
    });
    const store = new S3FileStore(config, fetchImpl);

    const first = await store.list('files/', { limit: 2 });
    assert.deepEqual(first.objects, [
      { key: 'files/2026/12/a.txt' },
      { key: "files/2026/12/b&c'd.txt" },
    ]);
    assert.equal(first.nextCursor, '1/abc+def=');

    const firstUrl = new URL(calls[0].url);
    assert.equal(firstUrl.searchParams.get('list-type'), '2');
    assert.equal(firstUrl.searchParams.get('prefix'), 'files/');
    assert.equal(firstUrl.searchParams.get('max-keys'), '2');
    assert.equal(firstUrl.pathname, '/rstore');

    const second = await store.list('files/', { limit: 2, cursor: first.nextCursor });
    assert.deepEqual(second.objects, [{ key: 'files/2026/12/c.txt' }]);
    assert.equal(second.nextCursor, undefined);

    const secondUrl = new URL(calls[1].url);
    assert.equal(secondUrl.searchParams.get('continuation-token'), '1/abc+def=');
  });

  it('head 404 → absent，200 → present，网络错误 → unknown', async () => {
    const statuses = [404, 200];
    const normal = makeFetch(() => new Response(null, { status: statuses.shift() ?? 200 }));
    const store = new S3FileStore(config, normal.fetchImpl);

    assert.equal(await store.head('files/missing.txt'), 'absent');
    assert.equal(await store.head('files/present.txt'), 'present');

    const offline = makeFetch(() => {
      throw new TypeError('fetch failed');
    });
    const offlineStore = new S3FileStore(config, offline.fetchImpl);
    assert.equal(await offlineStore.head('files/missing.txt'), 'unknown');
  });

  it('head 非 404 的失败状态抛错并带 status', async () => {
    const { fetchImpl } = makeFetch(() => xmlResponse('<Error><Code>AccessDenied</Code></Error>', 403));
    const store = new S3FileStore(config, fetchImpl);

    await assert.rejects(store.head('files/x.txt'), (error: unknown) => {
      assert.ok(error instanceof S3RequestError);
      assert.equal(error.status, 403);
      assert.equal(error.code, 'AccessDenied');
      return true;
    });
  });

  it('readJson 正常解析，404 返回 null，401 抛带 status 的错误', async () => {
    const { fetchImpl } = makeFetch((request) => {
      if (request.url.includes('missing')) return new Response(null, { status: 404 });
      if (request.url.includes('forbidden')) {
        return xmlResponse('<Error><Code>InvalidAccessKeyId</Code></Error>', 401);
      }
      return new Response(JSON.stringify({ name: 'a.txt' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    const store = new S3FileStore(config, fetchImpl);

    assert.deepEqual(await store.readJson('files/a.meta.json'), { name: 'a.txt' });
    assert.equal(await store.readJson('files/missing.meta.json'), null);
    await assert.rejects(store.readJson('files/forbidden.meta.json'), (error: unknown) => {
      assert.ok(error instanceof S3RequestError);
      assert.equal(error.status, 401);
      return true;
    });
  });

  it('put 接受 ReadableStream，读完再签名', async () => {
    const { calls, fetchImpl } = makeFetch(() => new Response(null, { status: 200 }));
    const store = new S3FileStore(config, fetchImpl);

    await store.put('files/stream.txt', new Blob(['stream-body']).stream());

    const [call] = calls;
    assert.equal(
      call.headers.get('x-amz-content-sha256'),
      createHash('sha256').update('stream-body').digest('hex'),
    );
    assert.equal(call.headers.get('content-type'), 'application/octet-stream');
  });

  it('remove 逐个 DELETE，404 视为成功', async () => {
    const { calls, fetchImpl } = makeFetch(() => new Response(null, { status: 404 }));
    const store = new S3FileStore(config, fetchImpl);

    await store.remove(['files/a.txt', 'files/b.txt']);

    assert.deepEqual(
      calls.map((call) => call.method),
      ['DELETE', 'DELETE'],
    );
    const paths = calls.map((call) => new URL(call.url).pathname).sort();
    assert.deepEqual(paths, ['/rstore/files/a.txt', '/rstore/files/b.txt']);
  });
});

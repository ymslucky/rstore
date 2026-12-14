import { createHash, createHmac } from 'node:crypto';

import type {
  Existence,
  FileStore,
  ListOptions,
  ListResult,
  PresignOptions,
  PresignResult,
  PutOptions,
} from '../ports/file-store';
import { mapWithConcurrency } from '../utils/concurrency';

/** S3 兼容存储配置：AWS S3 / Cloudflare R2 / MinIO 等共用 */
export type S3Config = {
  /** 服务地址，例如 https://s3.us-east-1.amazonaws.com 或 https://<account>.r2.cloudflarestorage.com */
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** 默认 true：${endpoint}/${bucket}/${key}；false 时用 ${bucket}.${host}/${key} */
  forcePathStyle?: boolean;
  sessionToken?: string;
};

const ALGORITHM = 'AWS4-HMAC-SHA256';
const SERVICE = 's3';
const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';
const EMPTY_PAYLOAD_SHA = sha256Hex(new Uint8Array(0));
const DEFAULT_PRESIGN_SECONDS = 600;
/** SigV4 预签名 URL 最长有效期 */
const MAX_PRESIGN_SECONDS = 604_800;
/** S3 ListObjectsV2 单页上限 */
const MAX_KEYS = 1000;
const REMOVE_CONCURRENCY = 4;

type QueryPair = readonly [string, string];

/** 非 2xx 响应：带 HTTP 状态码，便于上层区分「不存在」与「失败」 */
export class S3RequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, options: { status: number; code?: string }) {
    super(message);
    this.name = 'S3RequestError';
    this.status = options.status;
    this.code = options.code;
  }
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** SigV4 要求 RFC3986 编码：encodeURIComponent 之外再编码 !'()* */
function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** 对象 key 按路径段编码，保留分隔用的 '/' */
function encodeKeyPath(key: string): string {
  return key.split('/').map(encodeRfc3986).join('/');
}

function canonicalQueryString(pairs: readonly QueryPair[]): string {
  return pairs
    .map(([name, value]) => [encodeRfc3986(name), encodeRfc3986(value)] as const)
    .sort((left, right) =>
      left[0] === right[0] ? compare(left[1], right[1]) : compare(left[0], right[0]),
    )
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
}

function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function signingKey(secretAccessKey: string, dateStamp: string, region: string): Buffer {
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, SERVICE);
  return hmac(serviceKey, 'aws4_request');
}

/** UTC yyyyMMdd'T'HHmmss'Z' */
function formatAmzDate(date: Date): string {
  const iso = date.toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(
    14,
    16,
  )}${iso.slice(17, 19)}Z`;
}

/** XML 文本反转义：先解实体再解 &amp;，避免二次解码 */
function decodeXmlText(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, decimal: string) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/&amp;/g, '&');
}

/**
 * S3 兼容存储适配器：手写 SigV4，不引入任何 SDK 依赖。
 *
 * - 普通请求（PUT/GET/HEAD/DELETE）用 Authorization 头签名；
 * - presignPut 用查询串签名，返回的 URL 可直接 PUT（默认 path-style）；
 * - PUT 使用真实内容 SHA256，GET/HEAD/DELETE 使用 UNSIGNED-PAYLOAD（HTTPS 下 S3 接受）；
 * - 测试可注入 fetchImpl，便于校验签名与解析逻辑。
 */
export class S3FileStore implements FileStore {
  private readonly config: S3Config;
  private readonly fetchImpl: typeof fetch;
  private readonly base: URL;

  constructor(config: S3Config, fetchImpl: typeof fetch = fetch) {
    if (!config.bucket) throw new Error('S3 适配器缺少 bucket 配置');
    this.config = config;
    this.fetchImpl = fetchImpl;
    this.base = new URL(config.endpoint);
  }

  async list(prefix: string, options: ListOptions): Promise<ListResult> {
    const requested = Math.trunc(options.limit);
    const maxKeys = Math.min(
      MAX_KEYS,
      Math.max(1, Number.isFinite(requested) && requested > 0 ? requested : MAX_KEYS),
    );
    const query: QueryPair[] = [
      ['list-type', '2'],
      ['prefix', prefix],
      ['max-keys', String(maxKeys)],
    ];
    if (options.cursor) query.push(['continuation-token', options.cursor]);

    const response = await this.send('GET', undefined, { query });
    if (!response.ok) await this.fail(response, 'GET', prefix);
    const xml = await response.text();

    const objects = [...xml.matchAll(/<Key>([\s\S]*?)<\/Key>/g)].map((match) => ({
      key: decodeXmlText(match[1] ?? ''),
    }));
    // IsTruncated 用来识别「截断但没给 token」的异常响应；正常以 token 为准
    const truncated = /<IsTruncated>\s*(true|false)\s*<\/IsTruncated>/.exec(xml)?.[1];
    const token = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1];
    const nextCursor =
      truncated === 'false' || token === undefined ? undefined : decodeXmlText(token);
    return { objects, ...(nextCursor === undefined ? {} : { nextCursor }) };
  }

  async head(key: string): Promise<Existence> {
    let response: Response;
    try {
      response = await this.send('HEAD', key);
    } catch (error) {
      // 网络层失败（DNS/连接/超时）无法判断存在性，降级为 unknown
      console.warn('[s3] HEAD 失败，存在性按未知处理', error instanceof Error ? error.message : error);
      return 'unknown';
    }
    if (response.status === 404) return 'absent';
    if (response.ok) return 'present';
    throw await this.fail(response, 'HEAD', key);
  }

  async put(key: string, body: ArrayBuffer | ReadableStream, options: PutOptions = {}): Promise<void> {
    // 端口允许流式入参，但 SigV4 需要先算出 payload 的 SHA256，只能整体读入
    const bytes =
      body instanceof ArrayBuffer
        ? new Uint8Array(body)
        : new Uint8Array(await new Response(body).arrayBuffer());
    await this.putBytes(key, bytes, options.contentType ?? 'application/octet-stream');
  }

  async open(key: string): Promise<ReadableStream | null> {
    const response = await this.send('GET', key);
    if (response.status === 404) return null;
    if (!response.ok) await this.fail(response, 'GET', key);
    return response.body;
  }

  async readJson(key: string): Promise<unknown | null> {
    const response = await this.send('GET', key);
    if (response.status === 404) return null;
    if (!response.ok) await this.fail(response, 'GET', key);
    try {
      return (await response.json()) as unknown;
    } catch {
      // 内容损坏按缺失处理：仓库层已有「元信息坏了不能拖垮列表」的约定
      return null;
    }
  }

  async writeJson(key: string, value: unknown): Promise<void> {
    const text = JSON.stringify(value) ?? 'null';
    await this.putBytes(key, new TextEncoder().encode(text), 'application/json');
  }

  async remove(keys: string[]): Promise<void> {
    await mapWithConcurrency(keys, REMOVE_CONCURRENCY, async (key) => {
      const response = await this.send('DELETE', key);
      if (!response.ok && response.status !== 404) await this.fail(response, 'DELETE', key);
    });
  }

  async presignPut(key: string, options: PresignOptions = {}): Promise<PresignResult> {
    const requested = Math.trunc(options.expireSeconds ?? DEFAULT_PRESIGN_SECONDS);
    const expireSeconds = Math.min(
      MAX_PRESIGN_SECONDS,
      Math.max(1, Number.isFinite(requested) && requested > 0 ? requested : DEFAULT_PRESIGN_SECONDS),
    );
    const date = new Date();
    const amzDate = formatAmzDate(date);
    const dateStamp = amzDate.slice(0, 8);
    const { origin, pathname, host } = this.buildTarget(key);

    // 给了 contentType 就一起签进去（与 AWS SDK 行为一致），客户端 PUT 时头必须完全一致
    const signedHeaders = options.contentType ? 'content-type;host' : 'host';
    const canonicalHeaders = options.contentType
      ? `content-type:${options.contentType.trim()}\nhost:${host}\n`
      : `host:${host}\n`;

    const query: QueryPair[] = [
      ['X-Amz-Algorithm', ALGORITHM],
      [
        'X-Amz-Credential',
        `${this.config.accessKeyId}/${dateStamp}/${this.config.region}/${SERVICE}/aws4_request`,
      ],
      ['X-Amz-Date', amzDate],
      ['X-Amz-Expires', String(expireSeconds)],
      ['X-Amz-SignedHeaders', signedHeaders],
    ];
    if (this.config.sessionToken) {
      query.push(['X-Amz-Security-Token', this.config.sessionToken]);
    }
    const queryString = canonicalQueryString(query);
    const scope = `${dateStamp}/${this.config.region}/${SERVICE}/aws4_request`;
    const canonicalRequest = [
      'PUT',
      pathname,
      queryString,
      canonicalHeaders,
      signedHeaders,
      UNSIGNED_PAYLOAD,
    ].join('\n');
    const stringToSign = [ALGORITHM, amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
    const signature = createHmac(
      'sha256',
      signingKey(this.config.secretAccessKey, dateStamp, this.config.region),
    )
      .update(stringToSign, 'utf8')
      .digest('hex');

    return {
      url: `${origin}${pathname}?${queryString}&X-Amz-Signature=${signature}`,
      expiresAt: date.getTime() + expireSeconds * 1000,
    };
  }

  /** 计算请求 URL：path-style 默认，可切换 virtual-hosted-style */
  private buildTarget(key?: string): { origin: string; pathname: string; host: string } {
    const pathStyle = this.config.forcePathStyle ?? true;
    const basePath = this.base.pathname.replace(/\/+$/, '');
    const suffix = key === undefined ? '' : `/${encodeKeyPath(key)}`;

    if (pathStyle) {
      return {
        origin: this.base.origin,
        pathname: `${basePath}/${this.config.bucket}${suffix}`,
        host: this.base.host,
      };
    }
    const host = `${this.config.bucket}.${this.base.host}`;
    return {
      origin: `${this.base.protocol}//${host}`,
      pathname: `${basePath}${suffix}` || '/',
      host,
    };
  }

  private async putBytes(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    const response = await this.send('PUT', key, {
      body: bytes,
      payloadHash: sha256Hex(bytes),
      headers: { 'content-type': contentType },
    });
    if (!response.ok) await this.fail(response, 'PUT', key);
  }

  /** 发一个 SigV4 头签名请求，返回原始 Response（状态码由调用方解释） */
  private async send(
    method: string,
    key: string | undefined,
    options: {
      query?: readonly QueryPair[];
      body?: Uint8Array;
      headers?: Record<string, string>;
      payloadHash?: string;
    } = {},
  ): Promise<Response> {
    const date = new Date();
    const amzDate = formatAmzDate(date);
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = options.payloadHash ?? EMPTY_PAYLOAD_SHA;
    const { origin, pathname, host } = this.buildTarget(key);

    const headers: Record<string, string> = {
      host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    for (const [name, value] of Object.entries(options.headers ?? {})) {
      headers[name.toLowerCase()] = value;
    }
    if (this.config.sessionToken) {
      headers['x-amz-security-token'] = this.config.sessionToken;
    }

    const signedHeaderEntries = Object.entries(headers)
      .map(([name, value]) => [name.toLowerCase(), value.trim()] as const)
      .sort((left, right) => compare(left[0], right[0]));
    const canonicalHeaders = signedHeaderEntries
      .map(([name, value]) => `${name}:${value}\n`)
      .join('');
    const signedHeaders = signedHeaderEntries.map(([name]) => name).join(';');

    const queryString = canonicalQueryString(options.query ?? []);
    const scope = `${dateStamp}/${this.config.region}/${SERVICE}/aws4_request`;
    const canonicalRequest = [
      method,
      pathname,
      queryString,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');
    const stringToSign = [ALGORITHM, amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
    const signature = createHmac(
      'sha256',
      signingKey(this.config.secretAccessKey, dateStamp, this.config.region),
    )
      .update(stringToSign, 'utf8')
      .digest('hex');
    const authorization = `${ALGORITHM} Credential=${this.config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const url = `${origin}${pathname}${queryString ? `?${queryString}` : ''}`;

    const init: RequestInit = {
      method,
      headers: { ...headers, authorization },
    };
    if (options.body) {
      // 当前 TS lib 的 BodyInit 未直接接受 Uint8Array<ArrayBufferLike>，运行期完全兼容
      init.body = options.body as BodyInit;
    }
    return this.fetchImpl(url, init);
  }

  /** 把非 2xx 响应转成带状态码的错误；只带状态与 S3 错误码，不含任何凭证 */
  private async fail(response: Response, method: string, key: string): Promise<never> {
    const body = await response.text().catch(() => '');
    const code = /<Code>([^<]*)<\/Code>/.exec(body)?.[1];
    throw new S3RequestError(
      `${method} ${key} 失败：HTTP ${response.status}${code ? `（${code}）` : ''}`,
      { status: response.status, code },
    );
  }
}

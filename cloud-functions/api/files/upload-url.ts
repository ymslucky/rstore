import {
  fail,
  failFromError,
  getFilesStore,
  json,
  MAX_FILE_BYTES,
  sanitizeFileName,
  buildKey,
} from '../../_lib/blob-files';

type FunctionContext = {
  request: Request;
  env?: Record<string, string | undefined>;
};

type UploadUrlBody = {
  name?: unknown;
  size?: unknown;
  type?: unknown;
};

/** POST /api/files/upload-url —— 签发预签名直传地址 */
export async function onRequestPost(context: FunctionContext): Promise<Response> {
  let body: UploadUrlBody;
  try {
    body = (await context.request.json()) as UploadUrlBody;
  } catch {
    return fail('INVALID_BODY', '请求体不是合法的 JSON。', 400);
  }

  const name = sanitizeFileName(body.name);
  const size = typeof body.size === 'number' ? body.size : -1;
  const rawType = typeof body.type === 'string' ? body.type.trim().toLowerCase() : '';
  const contentType = rawType && rawType.includes('/') ? rawType : 'application/octet-stream';

  if (!Number.isFinite(size) || size <= 0) {
    return fail('INVALID_SIZE', '读不到文件大小，请重新选择文件。', 400);
  }
  if (size > MAX_FILE_BYTES) {
    return fail(
      'FILE_TOO_LARGE',
      `单个文件不能超过 ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB。`,
      413,
    );
  }

  const key = buildKey(name);

  try {
    const { url, expiresAt } = await getFilesStore().createUploadUrl(key, {
      expireSeconds: 600,
      contentType,
    });
    return json({ key, url, expiresAt, contentType, name, size }, 201);
  } catch (error) {
    return failFromError(error, 'PRESIGN_FAILED');
  }
}

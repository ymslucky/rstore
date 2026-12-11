import {
  fail,
  failFromError,
  getFilesStore,
  isManagedKey,
  json,
  readMeta,
  sanitizeFileName,
  writeMeta,
  type FileItem,
} from '../../_lib/blob-files';

type FunctionContext = {
  request: Request;
  env?: Record<string, string | undefined>;
};

type CompleteBody = {
  key?: unknown;
  name?: unknown;
  size?: unknown;
  type?: unknown;
};

/** POST /api/files/complete —— 直传成功后写入元信息 */
export async function onRequestPost(context: FunctionContext): Promise<Response> {
  let body: CompleteBody;
  try {
    body = (await context.request.json()) as CompleteBody;
  } catch {
    return fail('INVALID_BODY', '请求体不是合法的 JSON。', 400);
  }

  const key = body.key;
  if (!isManagedKey(key)) {
    return fail('INVALID_KEY', '文件标识不合法。', 400);
  }

  const name = sanitizeFileName(body.name);
  const size = typeof body.size === 'number' && body.size >= 0 ? body.size : 0;
  const type =
    typeof body.type === 'string' && body.type.includes('/')
      ? body.type.toLowerCase()
      : 'application/octet-stream';

  try {
    const store = getFilesStore();

    // 强一致校验：确认对象真的写进去了，避免"列表里有个空壳"
    const metadata = await store.getMetadata(key, { consistency: 'strong' });
    if (!metadata) {
      return fail('UPLOAD_NOT_FOUND', '没有找到刚上传的文件，请重试上传。', 404);
    }

    const existing = await readMeta(store, key);
    const item: FileItem = {
      key,
      name,
      size,
      type,
      uploadedAt: existing?.uploadedAt ?? Date.now(),
      etag: metadata.etag,
    };

    await writeMeta(store, key, {
      name: item.name,
      size: item.size,
      type: item.type,
      uploadedAt: item.uploadedAt,
      etag: item.etag,
    });

    return json({ file: item }, 201);
  } catch (error) {
    return failFromError(error, 'COMPLETE_FAILED');
  }
}

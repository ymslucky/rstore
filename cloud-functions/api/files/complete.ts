import {
  fail,
  failFromError,
  getFilesStore,
  isManagedKey,
  json,
  readMeta,
  safeGetMetadata,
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

/**
 * POST /api/files/complete —— 直传成功后写入元信息。
 *
 * 设计原则：客户端只有在 PUT 返回 2xx 之后才会调用本接口，因此「校验对象是否存在」
 * 是尽力而为的加固，不能因为它失败就把一次已经成功的上传判为失败；否则用户看到的
 * 是「上传失败」，而文件其实已经躺在存储里了。
 */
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

    // 尽力而为：确认对象真的写进去了，避免"列表里有个空壳"。
    // null = 确定不存在；undefined = SDK 无可用校验能力，按已上传处理。
    const metadata = await safeGetMetadata(store, key);
    if (metadata === null) {
      return fail('UPLOAD_NOT_FOUND', '没有找到刚上传的文件，请重试上传。', 404);
    }

    let existing: Awaited<ReturnType<typeof readMeta>> = null;
    try {
      existing = await readMeta(store, key);
    } catch (error) {
      console.warn('[complete] 读取已有元信息失败，按新增处理', key, error);
    }

    const item: FileItem = {
      key,
      name,
      size,
      type,
      uploadedAt: existing?.uploadedAt ?? Date.now(),
      etag: metadata?.etag ?? existing?.etag,
    };

    try {
      await writeMeta(store, key, {
        name: item.name,
        size: item.size,
        type: item.type,
        uploadedAt: item.uploadedAt,
        etag: item.etag,
      });
    } catch (error) {
      // 元信息写入失败不影响「文件已经上传成功」这个事实：
      // 列表会用 key 兜底展示，用户仍可下载/删除。
      console.error('[complete] 元信息写入失败', key, error);
    }

    return json({ file: item }, 201);
  } catch (error) {
    return failFromError(error, 'COMPLETE_FAILED');
  }
}

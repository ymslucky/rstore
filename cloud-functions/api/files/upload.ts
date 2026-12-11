import {
  buildKey,
  fail,
  failFromError,
  getFilesStore,
  json,
  MAX_SERVER_UPLOAD_BYTES,
  sanitizeFileName,
  writeMeta,
  type FileItem,
} from '../../_lib/blob-files';

type FunctionContext = {
  request: Request;
  env?: Record<string, string | undefined>;
};

/**
 * POST /api/files/upload?name=...&type=...&size=... —— 服务端中转上传（兜底通道）。
 *
 * 正常情况下浏览器用预签名 URL 直传；当直传被网络策略/跨域限制拦截时，
 * 前端会自动回退到这条通道。为避免撞上 Cloud Functions 的请求体上限，
 * 只接受不超过 MAX_SERVER_UPLOAD_BYTES 的文件。
 */
export async function onRequestPost(context: FunctionContext): Promise<Response> {
  const url = new URL(context.request.url);
  const name = sanitizeFileName(url.searchParams.get('name'));
  const rawType = (url.searchParams.get('type') ?? '').trim().toLowerCase();
  const type = rawType.includes('/') ? rawType : 'application/octet-stream';
  const limitText = `${Math.round(MAX_SERVER_UPLOAD_BYTES / 1024 / 1024)} MB`;

  const declaredSize = Number(url.searchParams.get('size') ?? '');
  if (Number.isFinite(declaredSize) && declaredSize > MAX_SERVER_UPLOAD_BYTES) {
    return fail(
      'FALLBACK_TOO_LARGE',
      `这个文件超过了服务端中转上限（${limitText}），请重试或换用更小的文件。`,
      413,
    );
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await context.request.arrayBuffer();
  } catch (error) {
    console.error('[upload] 读取请求体失败', error);
    return fail('INVALID_BODY', '读取上传内容失败，请重试。', 400);
  }

  if (buffer.byteLength === 0) {
    return fail('EMPTY_FILE', '文件内容为空。', 400);
  }
  if (buffer.byteLength > MAX_SERVER_UPLOAD_BYTES) {
    return fail(
      'FALLBACK_TOO_LARGE',
      `这个文件超过了服务端中转上限（${limitText}）。`,
      413,
    );
  }

  const key = buildKey(name);

  try {
    const store = getFilesStore();
    await store.set(key, buffer);

    const item: FileItem = {
      key,
      name,
      size: buffer.byteLength,
      type,
      uploadedAt: Date.now(),
    };

    try {
      await writeMeta(store, key, {
        name: item.name,
        size: item.size,
        type: item.type,
        uploadedAt: item.uploadedAt,
      });
    } catch (error) {
      console.error('[upload] 元信息写入失败', key, error);
    }

    return json({ file: item }, 201);
  } catch (error) {
    return failFromError(error, 'SERVER_UPLOAD_FAILED');
  }
}

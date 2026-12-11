import {
  downloadHeaders,
  fail,
  failFromError,
  getFilesStore,
  isManagedKey,
  readMeta,
} from '../../_lib/blob-files';

type FunctionContext = {
  request: Request;
  env?: Record<string, string | undefined>;
};

/**
 * GET /api/files/download?key=...
 * Blob 只提供预签名 PUT，没有预签名 GET，所以下载由函数流式代理。
 */
export async function onRequestGet(context: FunctionContext): Promise<Response> {
  const key = new URL(context.request.url).searchParams.get('key');
  if (!isManagedKey(key)) {
    return fail('INVALID_KEY', '文件标识不合法。', 400);
  }

  try {
    const store = getFilesStore();
    const stream = await store.get(key, { type: 'stream', consistency: 'strong' });
    if (!stream) {
      return fail('FILE_NOT_FOUND', '文件不存在或已被删除。', 404);
    }

    const meta = await readMeta(store, key);
    const name = meta?.name ?? key.split('/').pop() ?? 'download';
    const type = meta?.type ?? 'application/octet-stream';

    return new Response(stream, {
      status: 200,
      headers: downloadHeaders(name, type),
    });
  } catch (error) {
    return failFromError(error, 'DOWNLOAD_FAILED');
  }
}

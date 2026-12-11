import {
  deleteFile,
  fail,
  failFromError,
  getFilesStore,
  isManagedKey,
  json,
  listFiles,
} from '../../_lib/blob-files';

type FunctionContext = {
  request: Request;
  env?: Record<string, string | undefined>;
};

/** GET /api/files —— 列出全部文件 */
export async function onRequestGet(): Promise<Response> {
  try {
    const files = await listFiles(getFilesStore());
    return json({ files });
  } catch (error) {
    return failFromError(error, 'LIST_FAILED');
  }
}

/** DELETE /api/files?key=... —— 删除单个文件 */
export async function onRequestDelete(context: FunctionContext): Promise<Response> {
  const key = new URL(context.request.url).searchParams.get('key');
  if (!isManagedKey(key)) {
    return fail('INVALID_KEY', '文件标识不合法，请刷新页面后重试。', 400);
  }

  try {
    await deleteFile(getFilesStore(), key);
    return json({ ok: true, key });
  } catch (error) {
    return failFromError(error, 'DELETE_FAILED');
  }
}

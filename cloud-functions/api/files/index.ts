import {
  createHandler,
  filesService,
  json,
  queryParam,
  readJsonBody,
  securityService,
} from '../../_lib/http/handler';

/** GET /api/files?limit=&cursor= —— 分页列出文件（附带短时签名下载地址） */
export const onRequestGet = createHandler(async (context) => {
  const service = await filesService(context);
  const page = await service.list({
    limit: queryParam(context, 'limit') ?? undefined,
    cursor: queryParam(context, 'cursor') ?? undefined,
  });
  const files = await securityService(context).signFiles(page.files);
  return json({ ...page, files });
});

/** DELETE /api/files?key=... —— 删除单个文件 */
export const onRequestDelete = createHandler(async (context) => {
  const service = await filesService(context);
  const result = await service.delete(queryParam(context, 'key'));
  return json({ ok: true, ...result });
});

/** PATCH /api/files —— 重命名（只改主名，扩展名保留） */
export const onRequestPatch = createHandler(async (context) => {
  const body = await readJsonBody<{ key?: unknown; name?: unknown }>(context);
  const service = await filesService(context);
  const item = await service.rename(body);
  const [file] = await securityService(context).signFiles([item]);
  return json({ file });
});
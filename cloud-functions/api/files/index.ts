import {
  createHandler,
  filesService,
  json,
  queryParam,
  readJsonBody,
} from '../../_lib/http/handler';

/** GET /api/files?limit=&cursor= —— 分页列出文件与生效设置 */
export const onRequestGet = createHandler(async (context) => {
  const service = await filesService(context);
  const page = await service.list({
    limit: queryParam(context, "limit") ?? undefined,
    cursor: queryParam(context, "cursor") ?? undefined,
  });
  return json(page);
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
  return json({ file: item });
});

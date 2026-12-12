import { createHandler, filesService, json, queryParam } from '../../_lib/http/handler';

/** GET /api/files —— 列出文件与生效设置 */
export const onRequestGet = createHandler(async (context) => {
  const service = await filesService(context);
  return json(await service.list());
});

/** DELETE /api/files?key=... —— 删除单个文件 */
export const onRequestDelete = createHandler(async (context) => {
  const service = await filesService(context);
  const result = await service.delete(queryParam(context, 'key'));
  return json({ ok: true, ...result });
});

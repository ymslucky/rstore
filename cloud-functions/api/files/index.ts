import { createHandler, filesService, json, queryParam } from '../../_lib/http/handler';

/** GET /api/files —— 列出文件与生效限额 */
export const onRequestGet = createHandler(async (context) => {
  const payload = await filesService(context).list();
  return json(payload);
});

/** DELETE /api/files?key=... —— 删除单个文件 */
export const onRequestDelete = createHandler(async (context) => {
  const result = await filesService(context).delete(queryParam(context, 'key'));
  return json({ ok: true, ...result });
});

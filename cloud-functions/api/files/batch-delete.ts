import { createHandler, filesService, json, readJsonBody } from '../../_lib/http/handler';

/** POST /api/files/batch-delete —— 批量删除（最多 50 个） */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ keys?: unknown }>(context);
  const service = await filesService(context);
  const result = await service.batchDelete(body);
  return json(result);
});

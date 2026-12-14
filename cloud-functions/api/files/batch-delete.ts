import { createHandler, filesService, json, readJsonBody, storageService } from '../../_lib/http/handler';

/** POST /api/files/batch-delete —— 批量删除（最多 50 个） */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ keys?: unknown; storage?: unknown }>(context);
  const storage = await storageService(context).resolve(
    typeof body.storage === 'string' ? body.storage : undefined,
  );
  const service = await filesService(context, storage.id);
  const result = await service.batchDelete(body);
  return json(result);
});
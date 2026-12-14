import { createHandler, filesService, json, queryParam, storageService } from '../../_lib/http/handler';

/** GET /api/files/preview?storage=&key=... —— 文本预览（最大 256 KB） */
export const onRequestGet = createHandler(async (context) => {
  const storage = await storageService(context).resolve(queryParam(context, 'storage') ?? undefined);
  const service = await filesService(context, storage.id);
  const preview = await service.preview({ key: queryParam(context, 'key') });
  return json(preview);
});
import { createHandler, filesService, json, queryParam } from '../../_lib/http/handler';

/** GET /api/files/preview?key=... —— 文本预览（最大 256 KB） */
export const onRequestGet = createHandler(async (context) => {
  const service = await filesService(context);
  const preview = await service.preview({ key: queryParam(context, 'key') });
  return json(preview);
});

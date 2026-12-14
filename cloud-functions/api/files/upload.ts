import { createHandler, filesService, json, queryParam, securityService, storageService } from '../../_lib/http/handler';

/** POST /api/files/upload?storage=&name=&type=&size= —— 服务端中转上传 */
export const onRequestPost = createHandler(async (context) => {
  const storage = await storageService(context).resolve(queryParam(context, 'storage') ?? undefined);
  const body = await context.request.arrayBuffer();
  const service = await filesService(context, storage.id);
  const item = await service.proxyUpload({
    name: queryParam(context, 'name'),
    type: queryParam(context, 'type'),
    size: Number(queryParam(context, 'size') ?? -1),
    body,
  });
  const [file] = await securityService(context).signFiles([item], storage.id);
  return json({ file });
});
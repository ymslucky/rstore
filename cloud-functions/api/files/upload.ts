import {
  createHandler,
  filesService,
  json,
  queryParam,
  securityService,
} from '../../_lib/http/handler';

/** POST /api/files/upload?name=&type=&size= —— 服务端中转上传 */
export const onRequestPost = createHandler(async (context) => {
  const body = await context.request.arrayBuffer();
  const service = await filesService(context);
  const item = await service.proxyUpload({
    name: queryParam(context, 'name'),
    type: queryParam(context, 'type'),
    size: Number(queryParam(context, 'size') ?? -1),
    body,
  });
  const [file] = await securityService(context).signFiles([item]);
  return json({ file });
});
import {
  attachmentHeaders,
  createHandler,
  filesService,
  queryParam,
} from '../../_lib/http/handler';

/** GET /api/files/download?key=... —— 流式代理下载 */
export const onRequestGet = createHandler(async (context) => {
  const target = await filesService(context).download(queryParam(context, 'key'));
  return new Response(target.stream, {
    status: 200,
    headers: attachmentHeaders(target.name, target.type),
  });
});

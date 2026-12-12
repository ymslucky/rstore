import {
  attachmentHeaders,
  createHandler,
  filesService,
  queryParam,
} from '../../_lib/http/handler';
import { isInlinePreviewType } from '../../_lib/domain/file';

/** GET /api/files/download?key=...&disposition=inline|attachment */
export const onRequestGet = createHandler(async (context) => {
  const service = await filesService(context);
  const target = await service.download(queryParam(context, 'key'));
  const wantsInline = queryParam(context, 'disposition') === 'inline';
  const inline = wantsInline && isInlinePreviewType(target.name, target.type);
  return new Response(target.stream, {
    status: 200,
    headers: attachmentHeaders(target.name, target.type, inline),
  });
});

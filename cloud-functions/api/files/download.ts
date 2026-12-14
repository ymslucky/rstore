import {
  attachmentHeaders,
  createHandler,
  filesService,
  queryParam,
  securityService,
  storageService,
} from '../../_lib/http/handler';
import { isInlinePreviewType } from '../../_lib/domain/file';

/** GET /api/files/download?storage=&key=&exp=&sig= 或 Authorization: Bearer ... */
export const onRequestGet = createHandler(async (context) => {
  const storage = await storageService(context).resolve(queryParam(context, 'storage') ?? undefined);
  const key = queryParam(context, 'key') ?? '';
  const security = securityService(context);
  const allowed = key !== '' && (await security.verifyDownload(context.request, storage.id, key));
  if (!allowed) await security.requireSession(context.request);

  const service = await filesService(context, storage.id);
  const target = await service.download(key);
  const inline =
    queryParam(context, 'disposition') === 'inline' &&
    isInlinePreviewType(target.name, target.type);
  return new Response(target.stream, {
    status: 200,
    headers: attachmentHeaders(target.name, target.type, inline),
  });
}, { public: true });
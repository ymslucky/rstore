import { createHandler, filesService, json, readJsonBody, storageService } from '../../_lib/http/handler';

/** POST /api/files/upload-url —— 为当前存储签发直传地址 */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ name?: unknown; size?: unknown; type?: unknown; storage?: unknown }>(context);
  const storage = await storageService(context).resolve(
    typeof body.storage === 'string' ? body.storage : undefined,
  );
  const service = await filesService(context, storage.id);
  const ticket = await service.requestUpload(body);
  return json({ ...ticket, storage: storage.id });
});
import { createHandler, filesService, json, queryParam, securityService, storageService } from '../../_lib/http/handler';

/** POST /api/files/complete —— 直传完成后登记元信息 */
export const onRequestPost = createHandler(async (context) => {
  const body = await context.request.clone().json().catch(() => ({}));
  const { key, name, size, type, storage: storageId } = body as Record<string, unknown>;
  const storage = await storageService(context).resolve(
    typeof storageId === 'string' ? storageId : undefined,
  );
  const service = await filesService(context, storage.id);
  const item = await service.complete({ key, name, size, type });
  const [file] = await securityService(context).signFiles([item], storage.id);
  return json({ file });
});
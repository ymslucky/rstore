import {
  createHandler,
  filesService,
  json,
  queryParam,
  readJsonBody,
  securityService,
  storageService,
} from '../../_lib/http/handler';

async function currentStorage(context: Parameters<typeof storageService>[0], value: string | null) {
  return storageService(context).resolve(value ?? undefined);
}

/** GET /api/files?storage=&limit=&cursor= —— 分页列出文件（附带签名下载地址） */
export const onRequestGet = createHandler(async (context) => {
  const storage = await currentStorage(context, queryParam(context, 'storage'));
  const service = await filesService(context, storage.id);
  const page = await service.list({
    limit: queryParam(context, 'limit') ?? undefined,
    cursor: queryParam(context, 'cursor') ?? undefined,
  });
  const files = await securityService(context).signFiles(page.files, storage.id);
  return json({ ...page, storage: storage.id, files });
});

/** DELETE /api/files?storage=&key=... */
export const onRequestDelete = createHandler(async (context) => {
  const storage = await currentStorage(context, queryParam(context, 'storage'));
  const service = await filesService(context, storage.id);
  const result = await service.delete(queryParam(context, 'key'));
  return json({ ok: true, ...result });
});

/** PATCH /api/files —— 重命名（只改主名） */
export const onRequestPatch = createHandler(async (context) => {
  const body = await readJsonBody<{ key?: unknown; name?: unknown; storage?: unknown }>(context);
  const storage = await currentStorage(
    context,
    typeof body.storage === 'string' ? body.storage : null,
  );
  const service = await filesService(context, storage.id);
  const item = await service.rename(body);
  const [file] = await securityService(context).signFiles([item], storage.id);
  return json({ file });
});
import { createHandler, filesService, json, readJsonBody, securityService } from '../../_lib/http/handler';

/** POST /api/files/complete —— 直传完成后登记元信息 */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{
    key?: unknown;
    name?: unknown;
    size?: unknown;
    type?: unknown;
  }>(context);
  const service = await filesService(context);
  const item = await service.complete(body);
  const [file] = await securityService(context).signFiles([item]);
  return json({ file });
});
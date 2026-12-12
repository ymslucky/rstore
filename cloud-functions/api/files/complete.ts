import {
  createHandler,
  filesService,
  json,
  readJsonBody,
} from '../../_lib/http/handler';

type CompleteBody = { key?: unknown; name?: unknown; size?: unknown; type?: unknown };

/** POST /api/files/complete —— 直传成功后记录元信息 */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<CompleteBody>(context);
  const service = await filesService(context);
  const item = await service.complete(body);
  return json({ file: item }, 201);
});

import {
  createHandler,
  json,
  readJsonBody,
  settingsService,
} from '../../_lib/http/handler';

/** GET /api/settings —— 当前生效设置 */
export const onRequestGet = createHandler(async (context) => {
  const service = await settingsService(context);
  return json({ settings: await service.get() });
});

/** PUT /api/settings —— 保存设置（严格校验，立即生效） */
export const onRequestPut = createHandler(async (context) => {
  const body = await readJsonBody<unknown>(context);
  const service = await settingsService(context);
  const settings = await service.update(body);
  return json({ settings });
});

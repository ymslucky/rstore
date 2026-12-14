import { createHandler, json, readJsonBody, securityService } from '../../_lib/http/handler';

/** POST /api/auth/setup —— 首次设置访问密码（密码保存在应用存储中） */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ password?: unknown; legacyPassword?: unknown }>(context);
  const session = await securityService(context).setup(body);
  return json(session);
}, { public: true });

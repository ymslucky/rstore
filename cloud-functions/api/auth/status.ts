import { createHandler, json, securityService } from '../../_lib/http/handler';

/** GET /api/auth/status —— 是否已设置密码、当前令牌是否有效 */
export const onRequestGet = createHandler(async (context) => {
  const status = await securityService(context).status(context.request);
  return json(status);
}, { public: true });

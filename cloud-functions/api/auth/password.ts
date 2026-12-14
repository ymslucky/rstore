import { createHandler, json, readJsonBody, securityService } from '../../_lib/http/handler';

/** POST /api/auth/password —— 修改访问密码（需登录，成功后轮换会话） */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ currentPassword?: unknown; newPassword?: unknown }>(context);
  const session = await securityService(context).changePassword(body);
  return json(session);
});

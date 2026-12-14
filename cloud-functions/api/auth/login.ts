import { createHandler, json, readJsonBody, securityService } from '../../_lib/http/handler';

/** POST /api/auth/login —— 校验应用内密码，返回 Bearer 令牌 */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ password?: unknown }>(context);
  const ip =
    context.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    context.request.headers.get('cf-connecting-ip') ??
    'unknown';
  const session = await securityService(context).login(body, ip);
  return json(session);
}, { public: true });

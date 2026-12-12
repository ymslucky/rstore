import {
  accessSecret,
  createSessionToken,
  loginRateLimited,
  passwordMatches,
  sessionCookie,
} from '../../_lib/auth/session';
import { createHandler, json, readJsonBody } from '../../_lib/http/handler';

/** POST /api/auth/login —— 校验访问密码，签发会话 Cookie */
export const onRequestPost = createHandler(async (context) => {
  const ip =
    context.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    context.request.headers.get('cf-connecting-ip') ??
    'unknown';
  if (loginRateLimited(ip)) {
    return json({ error: { code: 'TOO_MANY_ATTEMPTS', message: '尝试次数过多，请稍后再试。' } }, 429);
  }
  const body = await readJsonBody<{ password?: unknown }>(context);
  const { password, secret } = accessSecret(context);
  if (!passwordMatches(body.password, password)) {
    return json({ error: { code: 'INVALID_PASSWORD', message: '密码不正确。' } }, 401);
  }
  const response = json({ ok: true });
  response.headers.set('Set-Cookie', sessionCookie(createSessionToken(secret)));
  return response;
}, { public: true });
import { clearSessionCookie } from '../../_lib/auth/session';
import { createHandler, json } from '../../_lib/http/handler';

/** POST /api/auth/logout —— 清除会话 */
export const onRequestPost = createHandler(async () => {
  const response = json({ ok: true });
  response.headers.set('Set-Cookie', clearSessionCookie());
  return response;
}, { public: true });
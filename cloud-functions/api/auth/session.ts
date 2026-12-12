import { requireSession } from '../../_lib/auth/session';
import { createHandler, json } from '../../_lib/http/handler';

/** GET /api/auth/session —— 是否已登录（未登录返回 401） */
export const onRequestGet = createHandler(async (context) => {
  requireSession(context);
  return json({ authenticated: true });
}, { public: true });
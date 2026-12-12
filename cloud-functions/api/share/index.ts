import { createShareToken, shareSecret } from '../../_lib/auth/share';
import { createHandler, json, readJsonBody } from '../../_lib/http/handler';

/** POST /api/share —— 生成只读、带有效期的分享链接（需登录） */
export const onRequestPost = createHandler(async (context) => {
  const body = await readJsonBody<{ key?: unknown; days?: unknown }>(context);
  if (typeof body.key !== 'string') {
    return json({ error: { code: 'INVALID_KEY', message: '文件标识不合法。' } }, 400);
  }
  const days = typeof body.days === 'number' ? body.days : 7;
  const token = createShareToken(body.key, days, shareSecret(context));
  const origin = new URL(context.request.url).origin;
  return json({
    url: `${origin}/api/share/file?token=${encodeURIComponent(token)}`,
    expiresInDays: Math.min(30, Math.max(1, Math.trunc(days))),
  });
});